import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LucideCrosshair, LucideX } from '@lucide/angular';
import { GraphFilters } from '../../../shared/utils/specs-graph';

/** Los filtros del grafo (columna izquierda, donde va la lista en las otras vistas). */
@Component({
  selector: 'app-specs-graph-filters',
  imports: [LucideCrosshair, LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './specs-graph-filters.component.html',
  styleUrl: './specs-graph-filters.component.scss',
})
export class SpecsGraphFiltersComponent {
  readonly filters = input.required<GraphFilters>();
  /** Nombre legible del nodo enfocado (si lo hay) */
  readonly focusLabel = input<string | null>(null);
  /** Nodo abierto en el detalle (para ofrecer «Enfocar») */
  readonly selectedLabel = input<string | null>(null);

  readonly filtersChange = output<GraphFilters>();
  readonly focusSelected = output<void>();

  readonly limits = [{ value: 20, label: '20' }, { value: 40, label: '40' }, { value: 100, label: '100' }, { value: 0, label: 'todos' }];

  set<K extends keyof GraphFilters>(key: K, value: GraphFilters[K]): void {
    this.filtersChange.emit({ ...this.filters(), [key]: value });
  }

  onText(e: Event): void { this.set('text', (e.target as HTMLInputElement).value); }
  onLimit(e: Event): void { this.set('limit', Number((e.target as HTMLSelectElement).value)); }
  onCheck(key: 'showActive' | 'showArchived' | 'hideUnlinked', e: Event): void { this.set(key, (e.target as HTMLInputElement).checked); }
}
