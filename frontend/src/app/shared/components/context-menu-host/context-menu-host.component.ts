import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, afterRenderEffect, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { ContextMenuService, ContextMenuState } from '../../../services/context-menu.service';
import { MenuItem, clampMenuPosition, firstEnabled, lastEnabled, nextEnabled, pickQuote } from '../../utils/context-menu';
import { CONTEXT_MENU_QUOTES } from './context-menu-quotes';

/**
 * Pinta el menú contextual abierto (`ContextMenuService`) y avisa tras las acciones («Copiado»). Se descarga con `import()` la primera
 * vez que se abre un menú. Teclado: flechas, Inicio/Fin, Intro o espacio, Esc (devuelve el foco al elemento) y Tab (cierra). Se cierra
 * con un clic fuera, al hacer scroll o al cambiar el tamaño de la ventana. Sin iconos: pesan en el bundle.
 */
@Component({
  selector: 'app-context-menu-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './context-menu-host.component.html',
  styleUrl: './context-menu-host.component.scss',
})
export class ContextMenuHostComponent {
  private readonly menu = inject(ContextMenuService);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  readonly state = this.menu.state;
  readonly notice = this.menu.notice;
  /** Dónde queda ya medido; `null` mientras se mide (el menú se pinta oculto un instante). */
  readonly pos = signal<{ x: number; y: number } | null>(null);
  readonly active = signal(-1);
  readonly quote = signal('');
  private focusedFor: ContextMenuState | null = null;
  private noticeTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    // Una apertura nueva: otra cita, posición por medir y la primera entrada habilitada activa.
    effect(() => {
      const s = this.state();
      untracked(() => {
        this.pos.set(null);
        this.active.set(s ? firstEnabled(s.items) : -1);
        if (s) this.quote.set(pickQuote(CONTEXT_MENU_QUOTES, Math.random()));
      });
    });

    // Medir el menú ya pintado y colocarlo sin que se salga de la ventana; después, el foco a la entrada activa.
    afterRenderEffect(() => {
      const s = this.state();
      const el = this.panel()?.nativeElement;
      if (!s || !el) return;
      if (this.pos() === null) {
        const box = el.getBoundingClientRect();
        this.pos.set(clampMenuPosition(s.x, s.y, { w: box.width, h: box.height }, { w: window.innerWidth, h: window.innerHeight }));
        return;
      }
      if (this.focusedFor !== s) {
        this.focusedFor = s;
        el.querySelector<HTMLElement>(`[data-i="${this.active()}"]`)?.focus({ preventScroll: true });
      }
    });

    // El aviso se apaga solo.
    effect(() => {
      if (!this.notice()) return;
      clearTimeout(this.noticeTimer);
      this.noticeTimer = setTimeout(() => this.menu.notice.set(null), 2200);
    });

    // Cualquier scroll (también el de un contenedor interno, que no sube) cierra el menú.
    const onScroll = (): void => this.close();
    document.addEventListener('scroll', onScroll, true);
    inject(DestroyRef).onDestroy(() => { document.removeEventListener('scroll', onScroll, true); clearTimeout(this.noticeTimer); });
  }

  @HostListener('document:pointerdown', ['$event'])
  onOutside(event: PointerEvent): void {
    if (this.state() && !this.panel()?.nativeElement.contains(event.target as Node)) this.close();
  }

  @HostListener('window:resize')
  @HostListener('window:blur')
  close(): void {
    this.menu.close();
  }

  hover(index: number, item: MenuItem): void {
    if (!item.disabled) this.active.set(index);
  }

  choose(item: MenuItem, state: ContextMenuState): void {
    if (item.disabled) return;
    this.menu.close();
    item.run();
    // Si la acción no movió el foco a otro sitio (un diálogo, un editor), vuelve al elemento que abrió el menú.
    setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) state.origin?.focus(); });
  }

  onKey(event: KeyboardEvent, state: ContextMenuState): void {
    const items = state.items;
    const go = (index: number): void => {
      if (index < 0) return;
      this.active.set(index);
      this.panel()?.nativeElement.querySelector<HTMLElement>(`[data-i="${index}"]`)?.focus({ preventScroll: true });
    };
    switch (event.key) {
      case 'ArrowDown': go(nextEnabled(items, this.active(), 1)); break;
      case 'ArrowUp': go(nextEnabled(items, this.active() < 0 ? 0 : this.active(), -1)); break;
      case 'Home': go(firstEnabled(items)); break;
      case 'End': go(lastEnabled(items)); break;
      case 'Enter':
      case ' ': {
        const item = items[this.active()];
        if (item) this.choose(item, state);
        break;
      }
      case 'Escape': this.menu.close(); state.origin?.focus(); break;
      case 'Tab': this.menu.close(); state.origin?.focus(); break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
  }
}
