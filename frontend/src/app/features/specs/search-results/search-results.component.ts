import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { LucideX } from '@lucide/angular';
import { SpecsSearchMatch } from '../../../shared/models';

interface ResultGroup { key: string; kind: SpecsSearchMatch['kind']; id: string; matches: SpecsSearchMatch[] }

const KIND_LABEL: Record<SpecsSearchMatch['kind'], string> = { spec: 'spec', change: 'cambio', archive: 'archivo' };

/** Las coincidencias de una búsqueda, agrupadas por spec o cambio; al pulsar una se abre el fichero en esa línea. */
@Component({
  selector: 'app-search-results',
  imports: [LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './search-results.component.html',
  styleUrl: './search-results.component.scss',
})
export class SearchResultsComponent {
  readonly matches = input.required<SpecsSearchMatch[]>();
  readonly query = input.required<string>();
  /** El backend corta en 200: si hay tantas, es que puede haber más. */
  static readonly LIMIT = 200;

  readonly matchOpened = output<SpecsSearchMatch>();
  readonly closed = output<void>();

  readonly groups = computed<ResultGroup[]>(() => {
    const groups: ResultGroup[] = [];
    for (const m of this.matches()) {
      const key = `${m.kind}:${m.id}`;
      let g = groups.find(x => x.key === key);
      if (!g) groups.push(g = { key, kind: m.kind, id: m.id, matches: [] });
      g.matches.push(m);
    }
    return groups;
  });
  readonly truncated = computed(() => this.matches().length >= SearchResultsComponent.LIMIT);

  kindLabel(kind: SpecsSearchMatch['kind']): string {
    return KIND_LABEL[kind];
  }
}
