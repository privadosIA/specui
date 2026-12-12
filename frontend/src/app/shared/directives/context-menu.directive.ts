import { Directive, ElementRef, inject, output } from '@angular/core';
import { ContextMenuService } from '../../services/context-menu.service';
import { MenuItem } from '../utils/context-menu';

/** Lo que recibe quien pide un menú: dónde, y `show` para abrirlo con las entradas que apliquen (sin entradas, nada: sigue el menú del navegador). */
export interface ContextMenuRequest {
  x: number;
  y: number;
  show: (items: MenuItem[]) => void;
}

/**
 * Pide un menú contextual al pulsar el botón derecho, `Shift+F10` o la tecla de menú sobre el elemento. No decide las entradas: emite
 * una petición y quien la recibe llama a `show(items)`; solo entonces se impide el menú del navegador y se corta la propagación (para
 * que el menú más específico —una tarea dentro de un detalle— gane al más general). `(appContextMenu)="…($event)"`.
 */
@Directive({
  selector: '[appContextMenu]',
  host: { '(contextmenu)': 'onContext($event)', '(keydown)': 'onKey($event)' },
})
export class ContextMenuDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly menu = inject(ContextMenuService);

  readonly appContextMenu = output<ContextMenuRequest>();

  onContext(event: MouseEvent): void {
    this.request(event, event.clientX, event.clientY);
  }

  onKey(event: KeyboardEvent): void {
    if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return;
    const box = this.host.nativeElement.getBoundingClientRect();
    this.request(event, box.left + Math.min(24, box.width / 2), box.bottom - Math.min(8, box.height / 2));
  }

  private request(native: Event, x: number, y: number): void {
    this.appContextMenu.emit({
      x, y,
      show: (items) => {
        if (items.length === 0) return;
        native.preventDefault();
        native.stopPropagation();
        const target = native.target instanceof HTMLElement ? native.target.closest<HTMLElement>('button, a, input, select, textarea, [tabindex]') : null;
        this.menu.open(x, y, items, target ?? this.host.nativeElement);
      },
    });
  }
}
