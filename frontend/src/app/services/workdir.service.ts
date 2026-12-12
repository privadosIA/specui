import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { WorkdirCheck } from '../shared/models';

const WORKDIR_KEY = 'specui:workdir';
const RECENTS_KEY = 'specui:recents';
export const MAX_RECENTS = 8;

/** Texto para el usuario de por qué un workdir no vale. */
export const WORKDIR_REASONS: Record<string, string> = {
  empty: 'Indica una carpeta.',
  relative: 'Escribe la ruta completa (empieza por «/» o por «ssh://»).',
  'not-found': 'Esa carpeta no existe.',
  'not-directory': 'Esa ruta es un fichero, no una carpeta.',
  'outside-root': 'Esa carpeta queda fuera de la raíz permitida (WORKDIR_ROOT).',
  unreachable: 'No se puede llegar a esa carpeta por SSH (¿host, clave o ruta?).',
};

/**
 * La carpeta de trabajo elegida (local o `ssh://`) y las últimas usadas, recordadas en el navegador.
 * El almacenamiento puede no estar disponible (modo privado, datos bloqueados): todo funciona sin él, solo no se recuerda.
 */
@Injectable({ providedIn: 'root' })
export class WorkdirService {
  private readonly http = inject(HttpClient);

  readonly recents = signal<string[]>(this.readRecents());

  /** Último workdir usado, o '' si no hay. */
  getInitial(): string {
    try { return localStorage.getItem(WORKDIR_KEY) ?? ''; } catch { return ''; }
  }

  /** Guarda el workdir actual (o lo olvida si está vacío). */
  set(value: string): void {
    try {
      if (value) localStorage.setItem(WORKDIR_KEY, value); else localStorage.removeItem(WORKDIR_KEY);
    } catch { /* solo esta sesión */ }
  }

  /** Lo añade el primero de los recientes (sin repetirlo y con un máximo). Solo se llama con workdirs válidos. */
  remember(workdir: string): void {
    const next = [workdir, ...this.recents().filter(x => x !== workdir)].slice(0, MAX_RECENTS);
    this.recents.set(next);
    try { localStorage.setItem(RECENTS_KEY, JSON.stringify(next)); } catch { /* solo esta sesión */ }
  }

  /** ¿Sirve como carpeta de trabajo? Con el motivo si no. */
  check(workdir: string): Observable<WorkdirCheck> {
    return this.http.get<WorkdirCheck>('/api/workdir/check', { params: { workdir } });
  }

  /** Una ruta "parcial": un nombre suelto de carpeta (el selector de carpetas de un navegador nunca da la ruta absoluta). */
  isPartial(workdir: string): boolean {
    return !!workdir && !workdir.startsWith('/') && !workdir.startsWith('ssh://') && !/^[a-zA-Z]:[\\/]/.test(workdir);
  }

  private readRecents(): string[] {
    try {
      const v = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? '[]');
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECENTS) : [];
    } catch { return []; }
  }
}
