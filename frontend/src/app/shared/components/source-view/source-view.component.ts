import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, inject, input } from '@angular/core';

/** El texto tal cual, con número de línea; con `highlightLine` marca esa línea y la deja a la vista. */
@Component({
  selector: 'app-source-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './source-view.component.html',
  styleUrl: './source-view.component.scss',
})
export class SourceViewComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly content = input.required<string>();
  readonly highlightLine = input<number | null>(null);

  readonly lines = computed(() => this.content().split(/\r?\n/));

  constructor() {
    afterRenderEffect(() => {
      if (this.highlightLine() === null) return;
      this.content();
      this.host.nativeElement.querySelector('.hl')?.scrollIntoView({ block: 'center' });
    });
  }
}
