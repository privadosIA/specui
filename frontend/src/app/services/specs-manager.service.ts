import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ImportScan, SpecStatus, SpecsChangeDetail, SpecsNote, SpecsOverview, SpecsSearchMatch, SpecsSearchScope, TaskGroup } from '../shared/models';

/** Wrapper HTTP del gestor de specs (`api/specs/*` de SpecsModule) — local o `ssh://` */
@Injectable({ providedIn: 'root' })
export class SpecsManagerService {
  constructor(private readonly http: HttpClient) {}

  /** `fresh` salta la caché corta del backend (botón «Releer»). */
  overview(workdir: string, fresh = false): Observable<SpecsOverview> {
    let params = new HttpParams().set('workdir', workdir);
    if (fresh) params = params.set('fresh', '1');
    return this.http.get<SpecsOverview>('/api/specs/overview', { params });
  }

  change(workdir: string, id: string, archived: boolean): Observable<SpecsChangeDetail> {
    return this.http.get<SpecsChangeDetail>('/api/specs/change', { params: { workdir, id, archived: String(archived) } });
  }

  /** Una nota suelta de `changes/` (solo lectura). */
  note(workdir: string, path: string): Observable<SpecsNote> {
    return this.http.get<SpecsNote>('/api/specs/note', { params: { workdir, path } });
  }

  /** Texto de una spec. */
  spec(workdir: string, capability: string): Observable<{ capability: string; content: string | null }> {
    return this.http.get<{ capability: string; content: string | null }>('/api/specs/spec', { params: { workdir, capability } });
  }

  capabilityTasks(workdir: string, capability: string): Observable<{ capability: string; tasks: TaskGroup[] | null }> {
    return this.http.get<{ capability: string; tasks: TaskGroup[] | null }>('/api/specs/tasks', { params: { workdir, capability } });
  }

  /** Marca/desmarca una tarea (se guarda al momento); devuelve las tareas releídas. 409 si cambió en disco. */
  setTask(workdir: string, target: { capability?: string; change?: string }, item: { line: number; text: string }, checked: boolean): Observable<{ tasks: TaskGroup[] }> {
    return this.http.put<{ tasks: TaskGroup[] }>('/api/specs/tasks', { workdir, ...target, line: item.line, text: item.text, checked });
  }

  // ── Edición ────────────────────────────────────────────────────────────────

  /** Texto exacto y mtime de `spec.md` o del `tasks.md` lateral, para el editor. */
  file(workdir: string, capability: string, file: 'spec.md' | 'tasks.md' = 'spec.md'): Observable<{ content: string; mtimeMs: number }> {
    return this.http.get<{ content: string; mtimeMs: number }>('/api/specs/file', { params: { workdir, capability, file } });
  }

  /** Sin `expectedMtimeMs` sobrescribe (el "Sobrescribir" tras un 409). */
  saveFile(workdir: string, capability: string, file: 'spec.md' | 'tasks.md', content: string, expectedMtimeMs?: number): Observable<{ mtimeMs: number }> {
    return this.http.put<{ mtimeMs: number }>('/api/specs/file', { workdir, capability, file, content, expectedMtimeMs });
  }

  saveChangeFile(workdir: string, id: string, path: string, content: string, expectedMtimeMs?: number): Observable<{ mtimeMs: number }> {
    return this.http.put<{ mtimeMs: number }>('/api/specs/change-file', { workdir, id, path, content, expectedMtimeMs });
  }

  lint(content: string, kind: 'spec' | 'delta'): Observable<{ warnings: string[] }> {
    return this.http.post<{ warnings: string[] }>('/api/specs/lint', { content, kind });
  }

  setStatus(workdir: string, capability: string, status: SpecStatus | null, note?: string): Observable<{ mtimeMs: number }> {
    return this.http.patch<{ mtimeMs: number }>('/api/specs/status', { workdir, capability, status, note });
  }

  bulkStatus(workdir: string, capabilities: string[], status: SpecStatus, note?: string): Observable<{ done: string[]; failed: { capability: string; error: string }[] }> {
    return this.http.post<{ done: string[]; failed: { capability: string; error: string }[] }>('/api/specs/bulk-status', { workdir, capabilities, status, note });
  }

  create(workdir: string, capability: string, purpose?: string): Observable<{ capability: string; mtimeMs: number }> {
    return this.http.post<{ capability: string; mtimeMs: number }>('/api/specs/create', { workdir, capability, purpose });
  }

  // ── Importar ───────────────────────────────────────────────────────────────

  scanImport(workdir: string, sourcePath: string): Observable<ImportScan> {
    return this.http.get<ImportScan>('/api/specs/import-changes/scan', { params: { workdir, sourcePath } });
  }

  importChanges(workdir: string, sourcePath: string, ids: string[] | undefined, target: 'active' | 'archive'): Observable<{ imported: string[]; skipped: { id: string; reason: string }[] }> {
    return this.http.post<{ imported: string[]; skipped: { id: string; reason: string }[] }>('/api/specs/import-changes', { workdir, sourcePath, ids, target });
  }

  importSpec(workdir: string, capability: string, content: string, status: SpecStatus | null, overwrite = false): Observable<{ capability: string; mtimeMs: number }> {
    return this.http.post<{ capability: string; mtimeMs: number }>('/api/specs/import', { workdir, capability, content, status, overwrite });
  }

  search(workdir: string, q: string, scope: SpecsSearchScope = 'all'): Observable<{ matches: SpecsSearchMatch[] }> {
    return this.http.get<{ matches: SpecsSearchMatch[] }>('/api/specs/search', { params: { workdir, q, scope } });
  }
}
