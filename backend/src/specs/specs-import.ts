import { copyFile, constants, mkdir, readdir, stat } from 'fs/promises';
import { basename, dirname, join } from 'path';
import { execCliCommand } from '../common/exec-cli';
import { formatSshUri, parseTarget } from '../common/remote-target';

/**
 * Importar cambios de OpenSpec desde otra carpeta (spec-manager, fase 3). Aquí solo está lo que toca el disco del ORIGEN y la copia:
 * explorar qué hay y copiar una carpeta de cambio tal cual. Solo ficheros normales (nunca se siguen enlaces simbólicos), con tope
 * de tamaño por fichero; no se borra nada ni se sobrescribe nada (eso lo decide quien llama antes de copiar).
 */

export const MAX_IMPORT_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_FILES_PER_CHANGE = 2000;
const SCAN_MAX_DEPTH = 6;
const SKIP_DIRS = new Set(['node_modules', '.git']);
export const CHANGE_MARKERS = ['proposal.md', 'tasks.md', 'design.md'];
export const CHANGE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export interface ScannedChange {
  id: string;
  /** Ficheros que se copiarán */
  files: number;
  bytes: number;
  /** Ficheros que se dejan fuera por pasarse del tope de tamaño */
  skippedFiles: number;
  hasProposal: boolean;
  hasTasks: boolean;
}

export interface ScanResult {
  /** `true`: la carpeta elegida ES un cambio; `false`: es una carpeta de cambios */
  single: boolean;
  changes: ScannedChange[];
  /** Subcarpetas que no parecen un cambio (sin proposal/tasks/design), para explicar por qué no salen */
  ignored: string[];
}

export interface FileEntry { path: string; size: number }

/** Reparte los ficheros (rutas relativas con `/`) en cambios. Pura: la comparten el escaneo local y el remoto. */
export function groupChanges(entries: FileEntry[], rootName: string): ScanResult {
  const clean = entries.filter(e => !e.path.split('/').some(seg => SKIP_DIRS.has(seg)));
  const summarize = (id: string, list: FileEntry[], rel: (p: string) => string): ScannedChange => {
    const ok = list.filter(e => e.size <= MAX_IMPORT_FILE_BYTES);
    const paths = new Set(list.map(e => rel(e.path)));
    return {
      id, files: ok.length, bytes: ok.reduce((n, e) => n + e.size, 0), skippedFiles: list.length - ok.length,
      hasProposal: paths.has('proposal.md'), hasTasks: paths.has('tasks.md'),
    };
  };

  if (clean.some(e => CHANGE_MARKERS.includes(e.path))) {
    return { single: true, changes: [summarize(rootName, clean, p => p)], ignored: [] };
  }
  const byDir = new Map<string, FileEntry[]>();
  for (const e of clean) {
    const i = e.path.indexOf('/');
    if (i < 0) continue; // ficheros sueltos de la carpeta (README…): no son cambios
    const dir = e.path.slice(0, i);
    (byDir.get(dir) ?? byDir.set(dir, []).get(dir)!).push(e);
  }
  const changes: ScannedChange[] = [];
  const ignored: string[] = [];
  for (const [dir, list] of [...byDir].sort((a, b) => a[0].localeCompare(b[0]))) {
    const isChange = list.some(e => CHANGE_MARKERS.some(m => e.path === `${dir}/${m}`));
    if (isChange) changes.push(summarize(dir, list, p => p.slice(dir.length + 1)));
    else ignored.push(dir);
  }
  return { single: false, changes, ignored };
}

async function walkLocal(dir: string, rel: string, depth: number, out: FileEntry[]): Promise<void> {
  if (depth > SCAN_MAX_DEPTH) return;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    if (e.isSymbolicLink()) continue; // nunca se siguen
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) await walkLocal(join(dir, e.name), r, depth + 1, out); }
    else if (e.isFile()) out.push({ path: r, size: (await stat(join(dir, e.name))).size });
  }
}

/** Qué hay en `sourceUri` (ruta local o `ssh://…`): una sola llamada en remoto. */
export async function scanSource(sourceUri: string): Promise<ScanResult> {
  const t = parseTarget(sourceUri);
  const entries: FileEntry[] = [];
  if (t.kind === 'local') {
    await walkLocal(t.path, '', 0, entries);
  } else {
    // `-printf '%P\t%s\n'`: ruta relativa y tamaño; `-type f` ya deja fuera los enlaces simbólicos. Cada argumento va entrecomillado por separado.
    const { stdout } = await execCliCommand('find', ['.', '-maxdepth', String(SCAN_MAX_DEPTH), '-type', 'f', '-printf', '%P\\t%s\\n'], sourceUri, {
      timeout: 60_000, maxBuffer: 64 * 1024 * 1024,
    });
    for (const line of stdout.split('\n')) {
      const tab = line.lastIndexOf('\t');
      if (tab <= 0) continue;
      entries.push({ path: line.slice(0, tab), size: Number(line.slice(tab + 1)) || 0 });
    }
  }
  const root = t.path.replace(/\/+$/, '');
  return groupChanges(entries, basename(root) || 'cambio');
}

/**
 * Copia el contenido de `srcDirUri` dentro de `destAbs` (ruta del MISMO destino que `workdirUri`: local o remoto), sin sobrescribir
 * nada. Solo ficheros normales de hasta `MAX_IMPORT_FILE_BYTES`. Devuelve cuántos ficheros se copiaron.
 */
export async function copyChange(srcDirUri: string, workdirUri: string, destAbs: string): Promise<number> {
  const s = parseTarget(srcDirUri);
  if (s.kind === 'local') {
    const entries: FileEntry[] = [];
    await walkLocal(s.path, '', 0, entries);
    let n = 0;
    await mkdir(destAbs, { recursive: true });
    for (const e of entries) {
      if (e.size > MAX_IMPORT_FILE_BYTES || n >= MAX_IMPORT_FILES_PER_CHANGE) continue;
      await mkdir(dirname(join(destAbs, e.path)), { recursive: true });
      await copyFile(join(s.path, e.path), join(destAbs, e.path), constants.COPYFILE_EXCL);
      n++;
    }
    return n;
  }
  // Remoto: todo ocurre en la máquina remota, sin pasar por aquí. `cp --parents` conserva la estructura; `find -exec` no pasa por el shell de login.
  await execCliCommand('mkdir', ['-p', destAbs], workdirUri, { timeout: 30_000 });
  await execCliCommand('find', [
    '.', '-type', 'f', '-size', `-${Math.floor(MAX_IMPORT_FILE_BYTES / 1024) + 1}k`,
    '-not', '-path', '*/.git/*', '-not', '-path', '*/node_modules/*',
    '-exec', 'cp', '--no-clobber', '--parents', '{}', destAbs, ';',
  ], srcDirUri, { timeout: 120_000 });
  const w = parseTarget(workdirUri);
  const { stdout } = await execCliCommand('find', ['.', '-type', 'f'], w.kind === 'ssh' ? formatSshUri(w, destAbs) : destAbs, { timeout: 30_000 });
  return stdout.split('\n').filter(Boolean).length;
}
