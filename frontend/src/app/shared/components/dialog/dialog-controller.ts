import { WritableSignal } from '@angular/core';
import { Handle, KEY_STEP, MIN_SIZE, Rect, Size, clampRect, dialogStorageKey, expandedRect } from '../../utils/dialog-geometry';
import { arrowDelta, centeredRect, moveRect, resizeByKey, resizeRect, serializeGeometry } from '../../utils/dialog-resize';

/** Lo que comparten el componente y su controlador (las señales son del componente, que es quien las pinta). */
export interface DialogState {
  el: HTMLDialogElement;
  rect: WritableSignal<Rect | null>;
  maximized: WritableSignal<boolean>;
  dragging: WritableSignal<boolean>;
  /** Para recordar la geometría; `null` = no se recuerda. */
  id: string | null;
  /** Lo que había antes de expandir, para «Restaurar». */
  restoreTo: Rect | null;
}

interface Drag { kind: 'move' | Handle; pointerId: number; x: number; y: number; start: Rect }

/**
 * Mover, redimensionar y expandir un diálogo. Vive aparte de `DialogComponent` y se carga con `import()` al abrir el
 * primero: así no pesa en la carga inicial (presupuesto del bundle). Escucha en el propio `<dialog>` (los eventos de las
 * asas y de la cabecera suben hasta él, también con la captura del puntero).
 */
export class DialogController {
  private drag: Drag | null = null;
  private readonly onResize = (): void => this.clampToWindow();

  /** Engancha los escuchas aquí (y no en la plantilla) para que lo que pesa en la carga inicial sea solo lo que se pinta. */
  constructor(private readonly s: DialogState) {
    const el = s.el;
    el.addEventListener('pointerdown', e => this.pointerDown(e));
    el.addEventListener('pointermove', e => this.pointerMove(e));
    el.addEventListener('pointerup', e => this.pointerEnd(e));
    el.addEventListener('pointercancel', e => this.pointerEnd(e));
    const head = el.querySelector<HTMLElement>('.head');
    if (head) head.title = 'Arrastra para mover · Alt+flechas mueve · Alt+Mayús+flechas redimensiona · doble clic expande';
    head?.addEventListener('dblclick', e => this.headerDblClick(e));
    head?.addEventListener('keydown', e => this.headerKey(e));
    el.querySelector('.expand')?.addEventListener('click', () => this.toggleMaximize());
    window.addEventListener('resize', this.onResize);
  }

  destroy(): void {
    window.removeEventListener('resize', this.onResize);
  }

  private viewport(): Size {
    return { w: window.innerWidth, h: window.innerHeight };
  }

  /** El rectángulo actual en píxeles; si todavía está «centrado por CSS», se mide. */
  private current(): Rect {
    const r = this.s.rect();
    if (r) return r;
    const box = this.s.el.getBoundingClientRect();
    return box.width ? { x: box.left, y: box.top, w: box.width, h: box.height } : centeredRect(MIN_SIZE, this.viewport());
  }

  // ── puntero ──

  pointerDown(event: PointerEvent): void {
    if (this.s.maximized() || event.button !== 0) return;
    const target = event.target as HTMLElement;
    const handle = target.closest<HTMLElement>('[data-h]')?.dataset['h'] as Handle | undefined;
    if (handle) return this.begin(event, handle);
    if (target.closest('.head') && !target.closest('button')) this.begin(event, 'move');
  }

  private begin(event: PointerEvent, kind: Drag['kind']): void {
    const start = this.current();
    this.drag = { kind, pointerId: event.pointerId, x: event.clientX, y: event.clientY, start };
    (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
    this.s.rect.set(start);
    this.s.dragging.set(true);
    event.preventDefault();
  }

  pointerMove(event: PointerEvent): void {
    const d = this.drag;
    if (!d || event.pointerId !== d.pointerId) return;
    const dx = event.clientX - d.x, dy = event.clientY - d.y, vp = this.viewport();
    this.s.rect.set(d.kind === 'move' ? moveRect(d.start, dx, dy, vp) : resizeRect(d.start, d.kind, dx, dy, vp));
  }

  pointerEnd(event: PointerEvent): void {
    const d = this.drag;
    if (!d || event.pointerId !== d.pointerId) return;
    (event.target as HTMLElement).releasePointerCapture?.(event.pointerId);
    this.drag = null;
    this.s.dragging.set(false);
    this.persist();
  }

  // ── expandir y restaurar ──

  toggleMaximize(): void {
    const s = this.s;
    if (s.maximized()) {
      s.maximized.set(false);
      s.rect.set(s.restoreTo);
    } else {
      s.restoreTo = this.current();
      s.maximized.set(true);
      s.rect.set(expandedRect(this.viewport()));
    }
    this.persist();
  }

  headerDblClick(event: MouseEvent): void {
    if (!(event.target as HTMLElement).closest('button')) this.toggleMaximize();
  }

  // ── teclado: con la cabecera enfocada ──

  headerKey(event: KeyboardEvent): void {
    if (event.target !== event.currentTarget || !event.altKey || this.s.maximized()) return;
    const step = arrowDelta(event.key, KEY_STEP);
    if (!step) return;
    event.preventDefault();
    const vp = this.viewport(), now = this.current();
    this.s.rect.set(event.shiftKey ? resizeByKey(now, step.dx, step.dy, vp) : moveRect(now, step.dx, step.dy, vp));
    this.persist();
  }

  /** Si la ventana cambia de tamaño, el diálogo se recorta a ella (o sigue expandido). */
  clampToWindow(): void {
    const r = this.s.rect();
    if (!r) return;
    const vp = this.viewport();
    this.s.rect.set(this.s.maximized() ? expandedRect(vp) : clampRect(r, vp));
  }

  // ── persistencia (defensiva: el almacenamiento puede no existir) ──

  private persist(): void {
    const { id, maximized } = this.s;
    const shown = this.s.rect();
    if (!id || !shown) return;
    const base = maximized() ? (this.s.restoreTo ?? shown) : shown;
    try { localStorage.setItem(dialogStorageKey(id), serializeGeometry(base, maximized())); } catch { /* solo dura la visita */ }
  }
}
