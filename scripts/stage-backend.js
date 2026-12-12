#!/usr/bin/env node
// Prepara las dependencias de PRODUCCIÓN del backend para meterlas en el bundle de Tauri: copia package.json y package-lock.json a
// backend/.prod-deps/ y ahí hace `npm ci --omit=dev`. Así `bundle.resources` copia solo lo que el sidecar necesita (@nestjs/*, rxjs,
// reflect-metadata, serve-static…) y no el node_modules de desarrollo (jest, @nestjs/cli, typescript…).
// Node puro y multiplataforma: sin comandos de shell POSIX, para que también corra en Windows.
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const backendDir = path.join(__dirname, '..', 'backend');
const stageDir = path.join(backendDir, '.prod-deps');

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });

for (const file of ['package.json', 'package-lock.json']) {
  fs.copyFileSync(path.join(backendDir, file), path.join(stageDir, file));
}

const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
execFileSync(npmBin, ['ci', '--omit=dev'], {
  cwd: stageDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

console.log(`\n✅ Dependencias de producción en ${path.relative(process.cwd(), path.join(stageDir, 'node_modules'))}`);
