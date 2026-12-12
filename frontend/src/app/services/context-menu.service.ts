import { Injectable, signal } from '@angular/core';
import { copyText } from '../shared/utils/clipboard';
import { MenuItem } from '../shared/utils/context-menu';

export interface ContextMenuState {
  x: number;
  y: number;
  items: MenuItem[];
  /** El elemento que lo abrió: al cerrar, el foco vuelve a él. */
  origin: HTMLElement | null;
}

/**
 * El menú contextual abierto (uno a la vez). Aquí solo hay el estado; el que lo pinta (`ContextMenuHostComponent`) se descarga
 * con `import()` la primera vez que se abre uno (lo monta `AppComponent`), para no pesar en la carga inicial.
 */
@Injectable({ providedIn: 'root' })
export class ContextMenuService {
  readonly state = signal<ContextMenuState | null>(null);
  /** Aviso breve tras una acción (p. ej. «Copiado»), para lectores de pantalla y a la vista. */
  readonly notice = signal<string | null>(null);

  open(x: number, y: number, items: MenuItem[], origin: HTMLElement | null = null): void {
    if (items.length > 0) this.state.set({ x, y, items, origin });
  }

  close(): void {
    this.state.set(null);
  }

  notify(message: string): void {
    this.notice.set(message);
  }

  /** Copia al portapapeles y lo dice («Copiado: nombre») o dice que no se pudo. */
  async copy(text: string, what: string): Promise<void> {
    this.notify((await copyText(text)) ? `Copiado: ${what.toLowerCase()}` : 'No se pudo copiar');
  }
}
