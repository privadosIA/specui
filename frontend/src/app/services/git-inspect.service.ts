import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of } from 'rxjs';
import { FileHistory, GitFileDiff } from '../shared/models';

/** Historial git de un fichero (`GET /api/git/file-history|diff`) — solo lectura. */
@Injectable({ providedIn: 'root' })
export class GitInspectService {
  private readonly http = inject(HttpClient);

  /** ¿Es el workdir un repositorio git? Sin él no se ofrece el historial. */
  isRepo(workdir: string): Observable<boolean> {
    return this.fileHistory(workdir, 'openspec').pipe(map(h => h.isRepo), catchError(() => of(false)));
  }

  /** Commits que tocaron un fichero (`path` relativo al workdir); `repoPath` es la ruta para `diff()`. */
  fileHistory(workdir: string, path: string): Observable<FileHistory> {
    return this.http.get<FileHistory>('/api/git/file-history', { params: { workdir, path } });
  }

  /** `ref` = hash de commit, o 'WORKTREE' para comparar HEAD con el disco. `path` relativo a la raíz del repo. */
  diff(workdir: string, ref: string, path: string, oldPath?: string): Observable<GitFileDiff> {
    const params: Record<string, string> = { workdir, ref, path };
    if (oldPath) params['oldPath'] = oldPath;
    return this.http.get<GitFileDiff>('/api/git/diff', { params });
  }
}
