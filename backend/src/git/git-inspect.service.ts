import { Injectable } from '@nestjs/common';
import { execCliCommand } from '../common/exec-cli';

/**
 * Historial de git de un fichero — SOLO LECTURA por construcción: aquí no hay ningún comando que escriba
 * (ni `fetch`, que tocaría refs locales). Todo pasa por `execCliCommand` con argumentos sueltos, así que funciona
 * igual con un `workdir` local o `ssh://` (sin sintaxis de shell, ver las notas de fish en `remote-target`).
 */

/** Un commit que tocó un fichero */
export interface FileCommit { hash: string; fullHash: string; author: string; date: string; subject: string }

export interface FileHistory {
  isRepo: boolean;
  /** Ruta del fichero relativa a la RAÍZ del repo (el workdir puede ser una subcarpeta): es la que espera `fileDiff()`. */
  repoPath: string;
  commits: FileCommit[];
}

export interface GitFileDiff {
  original: string;
  modified: string;
  binary?: boolean;
  truncated?: boolean;
}

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/** Una ruta que sale del repo, es absoluta o lleva un NUL no se acepta nunca */
function assertSafePath(p: string): void {
  if (!p || p.startsWith('/') || p.split('/').includes('..') || p.includes('\0')) throw new Error(`Ruta no válida: ${p}`);
}

@Injectable()
export class GitInspectService {
  private async git(workdir: string, args: string[], maxBuffer = 10 * 1024 * 1024): Promise<string> {
    const { stdout } = await execCliCommand('git', args, workdir, { timeout: 20_000, maxBuffer });
    return stdout;
  }

  async isGitRepo(workdir: string): Promise<boolean> {
    return this.git(workdir, ['rev-parse', '--is-inside-work-tree']).then(out => out.trim() === 'true', () => false);
  }

  /**
   * Commits que tocaron un fichero (más recientes primero, siguiendo renombrados). `path` es relativo al `workdir`.
   * Si el workdir no es un repositorio no es un error: devuelve `isRepo: false`.
   */
  async fileHistory(workdir: string, path: string, limit = DEFAULT_LIMIT): Promise<FileHistory> {
    assertSafePath(path);
    if (!(await this.isGitRepo(workdir))) return { isRepo: false, repoPath: path, commits: [] };

    const prefix = (await this.git(workdir, ['rev-parse', '--show-prefix'])).trim();
    const max = Math.min(Math.max(Math.trunc(limit) || DEFAULT_LIMIT, 1), MAX_LIMIT);
    const out = await this.git(workdir, ['log', '--follow', `--max-count=${max}`, '--format=%x1e%H%x1f%h%x1f%an%x1f%aI%x1f%s', '--', path]).catch(() => '');
    const commits: FileCommit[] = out.split('\x1e').filter(r => r.trim()).map(r => {
      const [fullHash, hash, author, date, subject] = r.trim().split('\x1f');
      return { hash, fullHash, author, date, subject };
    });
    return { isRepo: true, repoPath: prefix + path, commits };
  }

  /**
   * Contenido antes/después de un fichero para el diff. `ref` = hash de un commit (padre vs commit) o 'WORKTREE'
   * (HEAD vs disco). `path` es relativo a la RAÍZ del repo, tal como lo devuelve `fileHistory()`. Si el commit renombró
   * el fichero, la parte "antes" se lee de su nombre anterior (se averigua aquí, el cliente no tiene que saberlo).
   */
  async fileDiff(workdir: string, ref: string, path: string, oldPath?: string): Promise<GitFileDiff> {
    assertSafePath(path);
    if (oldPath !== undefined) assertSafePath(oldPath);
    if (ref !== 'WORKTREE' && !/^[0-9a-f]{4,40}$/i.test(ref)) throw new Error(`Commit no válido: ${ref}`);

    const show = (spec: string) => this.git(workdir, ['show', spec], MAX_FILE_BYTES).catch(() => '');
    let original: string;
    let modified: string;
    if (ref === 'WORKTREE') {
      const root = (await this.git(workdir, ['rev-parse', '--show-toplevel'])).trim();
      original = await show(`HEAD:${oldPath ?? path}`);
      modified = await execCliCommand('cat', ['--', `${root}/${path}`], workdir, { timeout: 20_000, maxBuffer: MAX_FILE_BYTES })
        .then(r => r.stdout, () => '');
    } else {
      const before = oldPath ?? (await this.renamedFrom(workdir, ref, path)) ?? path;
      original = await show(`${ref}^:${before}`);
      modified = await show(`${ref}:${path}`);
    }
    if (original.includes('\0') || modified.includes('\0')) return { original: '', modified: '', binary: true };
    return { original, modified };
  }

  /** Nombre que tenía `path` antes de `ref`, si ese commit lo renombró; si no, `null`. */
  private async renamedFrom(workdir: string, ref: string, path: string): Promise<string | null> {
    const out = await this.git(workdir, ['diff-tree', '-r', '-M', '--name-status', '--no-commit-id', '--root', ref]).catch(() => '');
    for (const line of out.split('\n')) {
      const [status, from, to] = line.split('\t');
      if (status?.startsWith('R') && to === path && from) return from;
    }
    return null;
  }
}
