import { Injectable, inject, signal } from '@angular/core';
import { ConfirmService } from './confirm.service';

/**
 * ¿Hay texto sin guardar en un editor abierto? Lo marca el editor; quien quiera dejar lo que se está editando
 * (cambiar de spec, de pestaña, de carpeta o cerrar el editor) pregunta antes con `confirmLeave`.
 */
@Injectable({ providedIn: 'root' })
export class EditStateService {
  private readonly confirm = inject(ConfirmService);

  readonly dirty = signal(false);

  /** `true` si se puede seguir: no había nada sin guardar, o la persona acepta perderlo (y entonces queda limpio). */
  async confirmLeave(): Promise<boolean> {
    if (!this.dirty()) return true;
    const ok = await this.confirm.ask({
      title: 'Cambios sin guardar',
      message: 'Tienes cambios sin guardar en el editor. Si sales, se pierden.',
      confirmLabel: 'Salir sin guardar',
      cancelLabel: 'Seguir editando',
      danger: true,
    });
    if (ok) this.dirty.set(false);
    return ok;
  }
}
