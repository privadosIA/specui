import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { LucideCheckCheck, LucideChevronRight, LucidePlus } from '@lucide/angular';
import { OverviewSpec, SpecsOverview } from '../../../shared/models';
import { AutoAnimateDirective } from '../../../shared/directives/auto-animate.directive';
import { ContextMenuDirective } from '../../../shared/directives/context-menu.directive';
import { ProgressBarComponent } from '../../../shared/components/progress-bar/progress-bar.component';
import { SpecMenuRequest } from '../pending-view/pending-view.component';
import { SpecSort, groupSpecsByStatus, matchesText, relativeTime, sortSpecs } from '../../../shared/utils/specs-view';

/**
 * Todas las capacidades, sin esconder ninguna: filtro de texto y orden. En un proyecto de líneas de estado se agrupan
 * por estado (implementadas y archivadas, plegadas).
 */
@Component({
  selector: 'app-specs-list',
  imports: [AutoAnimateDirective, ContextMenuDirective, DatePipe, NgTemplateOutlet, LucideCheckCheck, LucideChevronRight, LucidePlus, ProgressBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './specs-list.component.html',
  styleUrl: './specs-list.component.scss',
})
export class SpecsListComponent {
  readonly overview = input.required<SpecsOverview>();
  readonly selected = input<string | null>(null);
  /** El proyecto usa líneas de estado (o no tiene flujo de cambios): solo ahí se ofrece crear, marcar y archivar. */
  readonly statusEditable = input(false);

  readonly openSpec = output<string>();
  readonly newSpec = output<void>();
  readonly bulkStatus = output<void>();
  /** Archivar una spec, o restaurarla como implementada si ya está archivada. */
  readonly quickStatus = output<OverviewSpec>();
  /** Botón derecho sobre una fila. */
  readonly specMenu = output<SpecMenuRequest>();

  readonly filter = signal('');
  readonly sort = signal<SpecSort>('name');
  /** Grupos de estado plegados o abiertos a mano (lo que no está aquí sigue su valor por defecto). */
  private readonly groupOverride = signal<Record<string, boolean>>({});

  readonly visible = computed<OverviewSpec[]>(() => {
    const o = this.overview();
    return sortSpecs(o.specs.filter(s => matchesText(this.filter(), s.capability, s.purpose)), o.changes, this.sort());
  });

  /** Proyectos de líneas de estado (sin flujo de cambios): las specs se agrupan por estado. */
  readonly byStatus = computed(() => { const l = this.overview().layout; return l.hasStatusLines && !l.hasChanges; });
  readonly groups = computed(() => groupSpecsByStatus(this.visible()));

  isCollapsed(status: string, byDefault: boolean): boolean {
    return this.groupOverride()[status] ?? byDefault;
  }

  toggleGroup(status: string, current: boolean): void {
    this.groupOverride.update(m => ({ ...m, [status]: !current }));
  }

  /** Punto de estado de una spec; en un proyecto de flujo de cambios, sin estado = sin punto. */
  tone(s: OverviewSpec): 'ok' | 'warn' | 'accent' | 'muted' | null {
    switch (s.status) {
      case 'implemented': return 'ok';
      case 'in-progress': return 'warn';
      case 'proposed': return 'accent';
      case 'archived': return 'muted';
      default: return this.byStatus() ? 'muted' : null;
    }
  }

  updated(s: OverviewSpec): string {
    return relativeTime(s.updatedAt);
  }
}
