import { existsSync } from 'fs';
import { readdir, readFile, stat } from 'fs/promises';
import { join } from 'path';
import { execCliCommand } from '../common/exec-cli';
import { parseTarget, posixJoin } from '../common/remote-target';
import { OpenspecDirs, resolveDirs } from './openspec-parse';
import { SnapshotFile } from './openspec-overview';

export interface OpenspecSnapshot { dirs: OpenspecDirs; files: SnapshotFile[]; takenAt: number }

/** Tope por fichero (como `FilesService.readFile`): lo que pase se trunca, no se rechaza. */
export const MAX_FILE_BYTES = 512 * 1024;

const FILE_EXT = /\.(md|ya?ml|json)$/i;
const SKIP_DIRS = new Set(['node_modules', '.git']);
const REMOTE_TIMEOUT_MS = 60_000;
const REMOTE_MAX_BUFFER = 128 * 1024 * 1024;

const FILE_MARK = '@@OPENSPEC-FILE@@ ';

/** Carpetas raíz que hay que leer: el primer segmento de `specsDir` y `changesDir` (normalmente solo `openspec`). */
export function rootsOf(dirs: OpenspecDirs): string[] {
  return [...new Set([dirs.specsDir, dirs.changesDir].map(d => d.split('/')[0]))];
}

/**
 * Lee de una vez todo `openspec/` (specs, cambios y archivo) de un proyecto
 * local o `ssh://`: es lo que necesitan el resumen, el detalle y la búsqueda.
 * En remoto, UNA sola llamada ssh con independencia del nº de ficheros (ver
 * `readRemote`), que es lo que exige la spec para ~1000 ficheros.
 */
export async function loadOpenspecSnapshot(workdir: string): Promise<OpenspecSnapshot> {
  const target = parseTarget(workdir);
  return target.kind === 'local' ? readLocal(target.path) : readRemote(workdir, target.path);
}

async function readLocal(root: string): Promise<OpenspecSnapshot> {
  const cfgPath = join(root, 'openspec', 'config.json');
  const dirs = resolveDirs(existsSync(cfgPath) ? await readFile(cfgPath, 'utf8').catch(() => null) : null);
  const files: SnapshotFile[] = [];

  async function walk(abs: string, rel: string): Promise<void> {
    let entries;
    try { entries = await readdir(abs, { withFileTypes: true }); } catch { return; }
    await Promise.all(entries.map(async (e) => {
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name)) await walk(join(abs, e.name), `${rel}/${e.name}`);
      } else if (e.isFile() && FILE_EXT.test(e.name)) {
        try {
          const full = join(abs, e.name);
          const [buf, st] = await Promise.all([readFile(full), stat(full)]);
          const sliced = buf.length > MAX_FILE_BYTES ? buf.subarray(0, MAX_FILE_BYTES) : buf;
          files.push({ path: `${rel}/${e.name}`, content: sliced.toString('utf8'), mtimeMs: st.mtimeMs });
        } catch { /* un fichero ilegible no tumba el resumen */ }
      }
    }));
  }

  for (const r of rootsOf(dirs)) if (existsSync(join(root, r))) await walk(join(root, r), r);
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { dirs, files, takenAt: Date.now() };
}

/**
 * Remoto: `find` + un `sh -c` que, por cada fichero, escribe una línea
 * `@@OPENSPEC-FILE@@ <mtime> <ruta>` y su contenido (tope `MAX_FILE_BYTES`).
 * Reglas del proyecto para comandos remotos (el shell de login puede ser
 * fish): `env LC_ALL=C`, nada de ramas `&&`/`||` ni de control de flujo POSIX
 * FUERA del `sh -c` (dentro, el script va entre comillas simples y sin
 * barras invertidas ni comillas simples propias), `'{}'` citado.
 */
async function readRemote(workdir: string, root: string): Promise<OpenspecSnapshot> {
  const cfg = await execCliCommand('env', ['cat', '--', posixJoin(root, 'openspec/config.json')], workdir, { timeout: 15_000 })
    .then(r => r.stdout, () => null);
  const dirs = resolveDirs(cfg);

  const script = `for f; do echo "${FILE_MARK}$(stat -c %Y "$f") $f"; head -c ${MAX_FILE_BYTES} "$f"; echo; done`;
  const args = ['LC_ALL=C', 'find', ...rootsOf(dirs).map(r => posixJoin(root, r)),
    '-type', 'f', '(', '-name', '*.md', '-o', '-name', '*.yaml', '-o', '-name', '*.yml', '-o', '-name', '*.json', ')',
    '-exec', 'sh', '-c', script, '_', '{}', '+'];
  // Sin carpeta `openspec/`, `find` sale con código ≠ 0: es "no hay nada", no un error.
  const out = await execCliCommand('env', args, workdir, { timeout: REMOTE_TIMEOUT_MS, maxBuffer: REMOTE_MAX_BUFFER })
    .then(r => r.stdout, (err: any) => (typeof err?.stdout === 'string' ? err.stdout : ''));

  return { dirs, files: parseRemoteBulk(out, root), takenAt: Date.now() };
}

/** Parte la salida del `find` remoto en ficheros (pura; también la usan los tests). */
export function parseRemoteBulk(out: string, root: string): SnapshotFile[] {
  const files: SnapshotFile[] = [];
  const prefix = root.replace(/\/+$/, '') + '/';
  const lines = out.split('\n');
  // El `echo` tras el último `head` deja un "\n" final que el `split` convierte en un elemento vacío de más.
  if (lines[lines.length - 1] === '') lines.pop();
  let current: { path: string; mtimeMs: number; body: string[] } | null = null;
  const flush = () => {
    if (!current) return;
    // Entre dos cabeceras llega `contenido` + el "\n" del `echo`. Cada línea del cuerpo ya lleva su salto,
    // así que unir con "\n" devuelve el contenido exacto (con o sin salto final).
    files.push({ path: current.path, content: current.body.join('\n'), mtimeMs: current.mtimeMs });
    current = null;
  };
  for (const line of lines) {
    const m = line.startsWith(FILE_MARK) ? /^(\d+) (.+)$/.exec(line.slice(FILE_MARK.length)) : null;
    if (m) {
      flush();
      const abs = m[2];
      current = { path: abs.startsWith(prefix) ? abs.slice(prefix.length) : abs, mtimeMs: Number(m[1]) * 1000, body: [] };
    } else if (current) {
      current.body.push(line);
    }
  }
  flush();
  files.sort((a, b) => a.path.localeCompare(b.path));
  return files;
}
