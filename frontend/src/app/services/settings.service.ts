import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { SettingsPatch, SettingsResponse } from '../shared/models';

/** Un guardado rechazado por el servidor: el mensaje y, si lo hay, el campo afectado (`server.port`, `remote.sshHosts[1].destination`). */
export interface SettingsSaveError {
  message: string;
  field?: string;
}

/** Ajustes del servidor (`/api/settings`, guardados en `~/.specui/settings.json`). */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = '/api/settings';

  /** Lo último que dijo el servidor: lo guardado y los valores efectivos. `null` hasta que carga. */
  readonly settings = signal<SettingsResponse | null>(null);
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);

  load(): void {
    this.loading.set(true);
    this.loadError.set(null);
    this.http.get<SettingsResponse>(this.apiBase).subscribe({
      next: (r) => { this.settings.set(r); this.loading.set(false); },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.loadError.set(err.error?.message ?? (err.status === 0 || err.status === 504 ? 'No se pudo leer los ajustes: ¿está el servidor en marcha?' : 'No se pudieron leer los ajustes.'));
      },
    });
  }

  save(patch: SettingsPatch): Observable<SettingsResponse> {
    return this.http.put<SettingsResponse>(this.apiBase, patch).pipe(tap(r => this.settings.set(r)));
  }

  saveError(err: HttpErrorResponse): SettingsSaveError {
    return { message: err.error?.message ?? 'No se pudieron guardar los ajustes.', field: err.error?.field };
  }
}
