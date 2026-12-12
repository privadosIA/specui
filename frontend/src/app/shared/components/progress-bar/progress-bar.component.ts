import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Barra de progreso de tareas con su texto («3/8»): verde si está todo hecho, ámbar si queda algo. */
@Component({
  selector: 'app-progress-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './progress-bar.component.html',
  styleUrl: './progress-bar.component.scss',
})
export class ProgressBarComponent {
  readonly done = input.required<number>();
  readonly total = input.required<number>();
  /** Oculta el texto «3/8» (cuando ya se dice al lado). */
  readonly compact = input(false);

  readonly percent = computed(() => (this.total() === 0 ? 0 : Math.round((this.done() / this.total()) * 100)));
  readonly complete = computed(() => this.total() > 0 && this.done() >= this.total());
}
