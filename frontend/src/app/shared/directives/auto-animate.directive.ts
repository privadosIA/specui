import { Directive, ElementRef, afterNextRender, inject } from '@angular/core';
import autoAnimate from '@formkit/auto-animate';

/**
 * `appAutoAnimate` en un contenedor: sus hijos entran, salen y se reordenan con una transición suave
 * (listas con `@for`, bloques con `@if`). Respeta `prefers-reduced-motion`: sin movimiento no anima.
 *
 *   <ul appAutoAnimate> @for (i of items(); track i.id) { <li>…</li> } </ul>
 */
@Directive({ selector: '[appAutoAnimate]' })
export class AutoAnimateDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender(() => {
      autoAnimate(this.host.nativeElement, { duration: 220, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    });
  }
}
