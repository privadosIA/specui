import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { LucideChevronRight } from '@lucide/angular';
import { OverviewChange, SpecsOverview } from '../../../shared/models';
import { AutoAnimateDirective } from '../../../shared/directives/auto-animate.directive';
import { ContextMenuDirective } from '../../../shared/directives/context-menu.directive';
import { ProgressBarComponent } from '../../../shared/components/progress-bar/progress-bar.component';
import { ChangeMenuRequest } from '../pending-view/pending-view.component';
import { groupChangesByMonth, matchesText } from '../../../shared/utils/specs-view';
import { parseFlags, storedSignal } from '../../../shared/utils/stored-signal';

export interface ChangeOpened { id: string; archived: boolean }

/**
 * Los cambios: los activos primero y todo el archivo como línea de tiempo por meses (el actual y el anterior abiertos).
 * Plegar no oculta nada: no hay un «mostrar archivados».
 */
@Component({
  selector: 'app-changes-list',
  imports: [AutoAnimateDirective, ContextMenuDirective, LucideChevronRight, NgTemplateOutlet, ProgressBarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './changes-list.component.html',
  styleUrl: './changes-list.component.scss',
})
export class ChangesListComponent {
  readonly overview = input.required<SpecsOverview>();
  readonly selected = input<string | null>(null);

  readonly openChange = output<ChangeOpened>();
  /** Botón derecho sobre una fila. */
  readonly changeMenu = output<ChangeMenuRequest>();

  readonly filter = signal('');
  readonly capability = signal('');
  private readonly monthOverride = signal<Record<string, boolean>>({});
  readonly activeCollapsed = storedSignal<Record<string, boolean>>('specui:collapsed-changes', {}, parseFlags);

  readonly capabilities = computed(() => [...new Set(this.overview().changes.flatMap(c => c.deltas.map(d => d.capability)))].sort());

  private readonly visible = computed<OverviewChange[]>(() => {
    const f = this.filter(); const cap = this.capability();
    return this.overview().changes.filter(c =>
      matchesText(f, c.name, c.title, ...c.deltas.map(d => d.capability)) && (!cap || c.deltas.some(d => d.capability === cap)));
  });
  readonly active = computed(() => this.visible().filter(c => !c.archived));
  readonly months = computed(() => groupChangesByMonth(this.visible().filter(c => c.archived)));

  isMonthOpen(key: string, byDefault: boolean): boolean {
    return this.monthOverride()[key] ?? byDefault;
  }

  toggleMonth(key: string, current: boolean): void {
    this.monthOverride.update(m => ({ ...m, [key]: !current }));
  }

  toggleActive(): void {
    this.activeCollapsed.update(m => ({ ...m, active: !m['active'] }));
  }

  tone(c: OverviewChange): 'ok' | 'warn' | 'muted' {
    if (c.tasks.total === 0) return 'muted';
    return c.tasks.done === c.tasks.total ? 'ok' : 'warn';
  }

  capsOf(c: OverviewChange): string[] {
    return c.deltas.map(d => d.capability);
  }
}
