import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { BrowseDirResponse, SshConfigHost, SshTestResult } from '../shared/models';

/** Carpetas de otra máquina por SSH (`/api/remote/*`). */
@Injectable({ providedIn: 'root' })
export class RemoteService {
  private readonly http = inject(HttpClient);
  private readonly apiBase = '/api/remote';

  sshHosts(): Observable<{ hosts: SshConfigHost[] }> {
    return this.http.get<{ hosts: SshConfigHost[] }>(`${this.apiBase}/ssh-hosts`);
  }

  /** Subcarpetas de `path` en `host` (`[usuario@]host[:puerto]` o un alias); sin `path`, la carpeta personal. */
  browse(host: string, path?: string): Observable<BrowseDirResponse> {
    let params = new HttpParams().set('host', host);
    if (path) params = params.set('path', path);
    return this.http.get<BrowseDirResponse>(`${this.apiBase}/browse`, { params });
  }

  /** Prueba un destino `usuario@host[:puerto]`: el resultado o el motivo del fallo (nunca un error HTTP por conectar mal). */
  test(destination: string): Observable<SshTestResult> {
    return this.http.post<SshTestResult>(`${this.apiBase}/test`, { destination });
  }

  mkdir(host: string, path: string): Observable<{ ok: true }> {
    return this.http.post<{ ok: true }>(`${this.apiBase}/mkdir`, { host, path });
  }
}
