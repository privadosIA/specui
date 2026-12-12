import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, OnInit, afterNextRender, computed, input, output, signal, viewChild } from '@angular/core';
import { LucideX } from '@lucide/angular';
import { HANDLES, Rect, clampRect, dialogStorageKey, expandedRect, parseStoredGeometry } from '../../utils/dialog-geometry';
import type { DialogController, DialogState } from './dialog-controller';

/**
 * Diálogo modal sobre el `<dialog>` nativo: foco atrapado, Esc y fondo gratis. Se muestra al crearse, así que el
 * que lo usa lo pone y quita con `@if`. Emite `closed` con Esc, con un clic en el fondo o con la ✕.
 *
 *   @if (open()) { <app-dialog title="Importar spec" dialogId="import-spec" (closed)="open.set(false)"> … </app-dialog> }
 *
 * El contenido va dentro; lo de la botonera, con `<div dialogFooter>`.
 *
 * Se mueve arrastrando la cabecera, se redimensiona desde bordes y esquinas, y se expande/restaura con el botón o con un
 * doble clic en la cabecera. Con la cabecera enfocada: Alt+flechas mueve y Alt+Mayús+flechas redimensiona. Con un `dialogId`
 * recuerda tamaño, posición y si estaba expandido (en el navegador; sin almacenamiento, solo durante la visita). La
 * posición y el tamaño se recortan siempre a la ventana: la cabecera nunca queda fuera.
 *
 * Aquí solo está lo que se pinta y lo que se restaura al abrir; el manejo del puntero y del teclado está en
 * `DialogController`, que se carga con `import()` (presupuesto del bundle inicial).
 */
@Component({
  selector: 'app-dialog',
  imports: [LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dialog.component.html',
  styleUrl: './dialog.component.scss',
})
export class DialogComponent implements OnInit, OnDestroy {
  readonly title = input.required<string>();
  readonly size = input<'sm' | 'md' | 'lg'>('md');
  /** Contenido a sangre: sin relleno ni desplazamiento propios (lo gestiona quien lo pone, p. ej. un editor). */
  readonly flush = input(false);
  /** Identifica este diálogo para recordar su geometría; sin él no se recuerda nada. */
  readonly dialogId = input<string | null>(null);
  readonly closed = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  readonly handles = HANDLES;
  /** `null` = el tamaño por defecto de su `size`, centrado por CSS (como antes de poder moverlo). */
  readonly rect = signal<Rect | null>(null);
  readonly maximized = signal(false);
  readonly dragging = signal(false);
  readonly expandLabel = computed(() => (this.maximized() ? 'Restaurar' : 'Expandir'));

  private restoreTo: Rect | null = null;
  private ctl: DialogController | null = null;
  private destroyed = false;

  constructor() {
    afterNextRender(() => {
      const el = this.dialog().nativeElement;
      if (typeof el.showModal === 'function') el.showModal();
      void this.loadController(el);
    });
  }

  ngOnInit(): void {
    const id = this.dialogId();
    const stored = id ? parseStoredGeometry(this.read(dialogStorageKey(id))) : null;
    if (!stored) return;
    const vp = { w: window.innerWidth, h: window.innerHeight };
    this.restoreTo = clampRect(stored.rect, vp);
    if (stored.maximized) { this.maximized.set(true); this.rect.set(expandedRect(vp)); }
    else this.rect.set(this.restoreTo);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.ctl?.destroy();
  }

  private async loadController(el: HTMLDialogElement): Promise<void> {
    const { DialogController } = await import('./dialog-controller');
    if (this.destroyed) return;
    const state: DialogState = { el, rect: this.rect, maximized: this.maximized, dragging: this.dragging, id: this.dialogId(), restoreTo: this.restoreTo };
    this.ctl = new DialogController(state);
  }

  /** Esc: el navegador lo cerraría solo; se deja que lo decida quien lo usa (puede haber texto sin guardar). */
  onCancel(event: Event): void {
    event.preventDefault();
    this.closed.emit();
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.closed.emit();
  }

  private read(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
  }
}
