import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';

export type ThemeMode = 'system' | 'light' | 'dark';

const THEME_KEY = 'specui:theme';
const MODES: ThemeMode[] = ['system', 'light', 'dark'];

/**
 * Tema claro/oscuro. `system` sigue al sistema (`prefers-color-scheme`, resuelto en CSS); `light` y `dark` lo fuerzan
 * con `data-theme` en `<html>`. Se recuerda en el navegador.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly doc = inject(DOCUMENT);

  readonly mode = signal<ThemeMode>(this.read());

  private readonly media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  private readonly systemDark = signal(this.media?.matches ?? false);

  /** El tema que se está viendo de verdad (con `system` resuelto): para quien pinta fuera del CSS, como el editor Monaco. */
  readonly resolved = computed<'light' | 'dark'>(() => (this.mode() === 'dark' || (this.mode() === 'system' && this.systemDark()) ? 'dark' : 'light'));

  constructor() {
    this.media?.addEventListener('change', e => this.systemDark.set(e.matches));
    effect(() => {
      const mode = this.mode();
      const root = this.doc.documentElement;
      if (mode === 'system') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', mode);
      try { localStorage.setItem(THEME_KEY, mode); } catch { /* solo esta sesión */ }
    });
  }

  /** system → light → dark → system */
  cycle(): void {
    this.mode.update(m => MODES[(MODES.indexOf(m) + 1) % MODES.length]);
  }

  private read(): ThemeMode {
    try {
      const v = localStorage.getItem(THEME_KEY);
      return MODES.includes(v as ThemeMode) ? (v as ThemeMode) : 'system';
    } catch { return 'system'; }
  }
}
