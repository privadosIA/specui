import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Una acción que pierde algo (texto sin guardar, sobrescribir): el botón de confirmar sale en rojo. */
  danger?: boolean;
}

export interface PendingConfirm extends ConfirmOptions { resolve: (answer: boolean) => void }

/**
 * Preguntas de sí o no a la persona, con un diálogo de la aplicación (nunca `window.confirm`, que bloquea el navegador).
 * `ask` devuelve una promesa; `ConfirmHostComponent` (una vez, en `AppComponent`) pinta la pregunta y llama a `answer`.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly pending = signal<PendingConfirm | null>(null);

  ask(options: ConfirmOptions): Promise<boolean> {
    // Una pregunta nueva descarta la anterior (como un «no»): nunca quedan dos a la vez.
    this.pending()?.resolve(false);
    return new Promise<boolean>(resolve => this.pending.set({ ...options, resolve }));
  }

  answer(answer: boolean): void {
    const pending = this.pending();
    this.pending.set(null);
    pending?.resolve(answer);
  }
}
