// Tipos de `GET /api/git/file-history|diff` (solo lectura).

export interface FileCommit { hash: string; fullHash: string; author: string; date: string; subject: string }

export interface FileHistory {
  isRepo: boolean;
  /** Ruta del fichero relativa a la RAÍZ del repo: la que espera `diff`. */
  repoPath: string;
  commits: FileCommit[];
}

export interface GitFileDiff {
  original: string;
  modified: string;
  binary?: boolean;
  truncated?: boolean;
}
