#!/usr/bin/env node
// Descarga el binario de Node de nodejs.org para la plataforma ACTUAL (la tabla incluye las otras, pero esta rama solo empaqueta
// macOS Apple Silicon; `--all` las bajaría todas) y lo coloca en src-tauri/binaries/ con el nombre que espera el `externalBin` de
// tauri.conf.json. La versión es la del Node que ejecuta el script, y si el binario ya existe no se vuelve a bajar.
'use strict';

const fs      = require('fs');
const path    = require('path');
const https   = require('https');

const NODE_VERSION = process.version.replace('v', '');

const PLATFORMS = {
  'x86_64-pc-windows-msvc': {
    url:    `https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-win-x64.zip`,
    format: 'zip',
    exe:    `node-v${NODE_VERSION}-win-x64/node.exe`,
    output: 'node-x86_64-pc-windows-msvc.exe',
  },
  'x86_64-apple-darwin': {
    url:    `https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-darwin-x64.tar.gz`,
    format: 'tgz',
    exe:    `node-v${NODE_VERSION}-darwin-x64/bin/node`,
    output: 'node-x86_64-apple-darwin',
  },
  'aarch64-apple-darwin': {
    url:    `https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-darwin-arm64.tar.gz`,
    format: 'tgz',
    exe:    `node-v${NODE_VERSION}-darwin-arm64/bin/node`,
    output: 'node-aarch64-apple-darwin',
  },
  'x86_64-unknown-linux-gnu': {
    url:    `https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.gz`,
    format: 'tgz',
    exe:    `node-v${NODE_VERSION}-linux-x64/bin/node`,
    output: 'node-x86_64-unknown-linux-gnu',
  },
};

function currentTriple() {
  const { platform, arch } = process;
  if (platform === 'win32'  && arch === 'x64')   return 'x86_64-pc-windows-msvc';
  if (platform === 'darwin' && arch === 'x64')   return 'x86_64-apple-darwin';
  if (platform === 'darwin' && arch === 'arm64') return 'aarch64-apple-darwin';
  if (platform === 'linux'  && arch === 'x64')   return 'x86_64-unknown-linux-gnu';
  throw new Error(`Plataforma no soportada: ${platform}/${arch}`);
}

const binariesDir = path.join(__dirname, '..', 'src-tauri', 'binaries');
const tmpDir      = path.join(__dirname, '..', '.sidecar-tmp');

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    const get  = (u) => https.get(u, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) return get(res.headers.location);
      if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
      res.pipe(file);
      file.on('finish', () => file.close(resolve));
    }).on('error', reject);
    get(url);
  });
}

async function extractZip(zipPath, entryName, outputPath) {
  const { execFileSync } = require('child_process');
  const extractDir = path.join(tmpDir, 'zip-extract');
  fs.mkdirSync(extractDir, { recursive: true });
  // `tar.exe` de Windows (bsdtar, desde Windows 10) descomprime zip; con ruta completa para no coger el tar de Git (GNU, sin zip).
  // Expand-Archive de PowerShell 7 falla en los runners de GitHub («Cannot find an overload for ExtractToDirectory»).
  const systemRoot = process.env.SystemRoot || 'C:\\Windows';
  const bsdtar = path.join(systemRoot, 'System32', 'tar.exe');
  try {
    execFileSync(bsdtar, ['-xf', zipPath, '-C', extractDir]);
  } catch {
    execFileSync(path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), [
      '-NoProfile', '-Command',
      `Expand-Archive -Path '${zipPath}' -DestinationPath '${extractDir}' -Force`,
    ]);
  }
  fs.copyFileSync(path.join(extractDir, entryName), outputPath);
  fs.rmSync(extractDir, { recursive: true, force: true });
}

async function extractTgz(tgzPath, entryName, outputPath) {
  const { execFileSync } = require('child_process');
  const extractDir = path.join(tmpDir, 'tgz-extract');
  fs.mkdirSync(extractDir, { recursive: true });
  execFileSync('tar', ['-xzf', tgzPath, '-C', extractDir, '--strip-components=0', entryName]);
  fs.copyFileSync(path.join(extractDir, entryName), outputPath);
  fs.chmodSync(outputPath, 0o755);
  fs.rmSync(extractDir, { recursive: true, force: true });
}

async function fetchSidecar(triple) {
  const cfg = PLATFORMS[triple];
  const outputPath = path.join(binariesDir, cfg.output);
  if (fs.existsSync(outputPath)) { console.log(`✓ Ya existe: ${cfg.output}`); return; }
  console.log(`⬇ Descargando Node v${NODE_VERSION} para ${triple}...`);
  const archivePath = path.join(tmpDir, `node-${triple}${cfg.format === 'zip' ? '.zip' : '.tgz'}`);
  await download(cfg.url, archivePath);
  console.log(`📦 Extrayendo...`);
  if (cfg.format === 'zip') await extractZip(archivePath, cfg.exe, outputPath);
  else                      await extractTgz(archivePath, cfg.exe, outputPath);
  fs.rmSync(archivePath, { force: true });
  console.log(`✅ src-tauri/binaries/${cfg.output}`);
}

async function main() {
  fs.mkdirSync(binariesDir, { recursive: true });
  fs.mkdirSync(tmpDir,      { recursive: true });
  const triples = process.argv.includes('--all')
    ? Object.keys(PLATFORMS)
    : [currentTriple()];
  for (const triple of triples) await fetchSidecar(triple);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('\n✅ Sidecars listos.');
}

main().catch(err => { console.error('❌', err.message); process.exit(1); });
