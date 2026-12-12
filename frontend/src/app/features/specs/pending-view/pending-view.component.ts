import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LucideChevronRight } from '@lucide/angular';
import { OverviewChange, OverviewSpec } from '../../../shared/models';
import { AutoAnimateDirective } from '../../../shared/directives/auto-animate.directive';
import { ContextMenuDirective, ContextMenuRequest } from '../../../shared/directives/context-menu.directive';
import { ProgressBarComponent } from '../../../shared/components/progress-bar/progress-bar.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { Pending } from '../../../shared/utils/specs-pending';
import { parseFlags, storedSignal } from '../../../shared/utils/stored-signal';
import { SpecTab } from '../spec-detail/spec-detail.component';

export type PendingSection = 'forYou' | 'active' | 'specs' | 'loose' | 'unsorted' | 'notes';

export interface OpenSpecRequest { capability: string; tab?: SpecTab; from?: string }
export interface SpecMenuRequest { capability: string; request: ContextMenuRequest }
export interface ChangeMenuRequest { id: string; archived: boolean; request: ContextMenuRequest }
export interface OpenChangeRequest { id: string; archived: boolean; path?: string; from?: string }

/**
 * La vista por defecto: qué está abierto y qué se espera de ti, por orden de urgencia. Cada sección vacía no sale;
 * las plegadas se recuerdan entre visitas.
 */
@Component({
  selector: 'app-pending-view',
  imports: [AutoAnimateDirective, ContextMenuDirective, LucideChevronRight, NgTemplateOutlet, ProgressBarComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pending-view.component.html',
  styleUrl: './pending-view.component.scss',
})
export class PendingViewComponent {
  readonly pending = input.required<Pending>();
  readonly selectedSpec = input<string | null>(null);
  readonly selectedChange = input<string | null>(null);
  /** Ruta de la nota abierta en el detalle. */
  readonly selectedNote = input<string | null>(null);
  /** De qué sección se abrió lo seleccionado: una misma spec sale en varias y solo se marca la pulsada. Vacío = en todas. */
  readonly selectedFrom = input('');

  readonly openSpec = output<OpenSpecRequest>();
  readonly openChange = output<OpenChangeRequest>();
  readonly openNote = output<string>();
  /** Botón derecho sobre una fila: quien lo recibe decide qué entradas ofrecer. */
  readonly specMenu = output<SpecMenuRequest>();
  readonly changeMenu = output<ChangeMenuRequest>();

  readonly collapsed = storedSignal<Record<string, boolean>>('specui:collapsed', {}, parseFlags);

  toggle(section: PendingSection): void {
    this.collapsed.update(m => ({ ...m, [section]: !m[section] }));
  }

  /** ¿Está marcada esta fila? */
  isSelected(section: PendingSection, kind: 'spec' | 'change', id: string): boolean {
    const from = this.selectedFrom();
    if (from && from !== section) return false;
    return kind === 'spec' ? this.selectedSpec() === id : this.selectedChange() === id;
  }

  menuFor(kind: 'spec' | 'change', id: string, archived: boolean, request: ContextMenuRequest): void {
    if (kind === 'spec') this.specMenu.emit({ capability: id, request });
    else this.changeMenu.emit({ id, archived, request });
  }

  mineLabel(count: number): string {
    return `${count} ${count === 1 ? 'tuya' : 'tuyas'}`;
  }

  noteName(path: string): string {
    return path.split('/').pop() ?? path;
  }

  /** Las pestañas de una spec con tareas se abren por «Para ti»; el resto, por la spec. */
  specTone(s: OverviewSpec): 'warn' | 'accent' | 'muted' {
    return s.status === 'in-progress' ? 'warn' : s.status === 'proposed' ? 'accent' : 'muted';
  }

  changeTone(c: OverviewChange): 'ok' | 'warn' | 'muted' {
    if (c.tasks.total === 0) return 'muted';
    return c.tasks.done === c.tasks.total ? 'ok' : 'warn';
  }
}
