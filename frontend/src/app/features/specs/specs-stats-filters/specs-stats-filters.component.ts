import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { StatsScope } from '../../../shared/utils/specs-stats';

const OPTIONS: { value: StatsScope; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'active', label: 'En curso' },
  { value: 'archived', label: 'Archivados' },
];

/** El filtro de las estadísticas (columna izquierda, donde va la lista en otras vistas): qué cambios cuenta el reparto de operaciones. */
@Component({
  selector: 'app-specs-stats-filters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './specs-stats-filters.component.html',
  styleUrl: './specs-stats-filters.component.scss',
})
export class SpecsStatsFiltersComponent {
  readonly scope = input.required<StatsScope>();
  readonly scopeChange = output<StatsScope>();

  readonly options = OPTIONS;
}
