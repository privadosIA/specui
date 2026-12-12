import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, output, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { LucideCode, LucideEye, LucideHistory, LucidePencil } from '@lucide/angular';
import { ContextMenuService } from '../../../services/context-menu.service';
import { EditStateService } from '../../../services/edit-state.service';
import { SpecsManagerService } from '../../../services/specs-manager.service';
import { OverviewChange, OverviewSpec, SpecStatus, TaskGroup } from '../../../shared/models';
import { ContextMenuDirective, ContextMenuRequest } from '../../../shared/directives/context-menu.directive';
import { detailTextMenu, taskMenu } from '../../../shared/utils/menus';
import { relativeTime } from '../../../shared/utils/specs-view';
import { taskSaveError, withChecked } from '../../../shared/utils/task-toggle';
import { MarkdownViewComponent } from '../../../shared/components/markdown-view/markdown-view.component';
import { SourceViewComponent } from '../../../shared/components/source-view/source-view.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { TaskListComponent, TaskMenuRequest, TaskToggle } from '../../../shared/components/task-list/task-list.component';
import { SaveRequest, SpecEditorComponent } from '../spec-editor/spec-editor.component';

export type SpecTab = 'spec' | 'historial' | 'tareas';
export interface OpenChangeEvent { id: string; archived: boolean; capability: string }

const STATUSES: { value: SpecStatus | ''; label: string }[] = [
  { value: '', label: 'Sin estado' }, { value: 'proposed', label: 'Propuesta' }, { value: 'in-progress', label: 'En curso' },
  { value: 'implemented', label: 'Implementada' }, { value: 'archived', label: 'Archivada' },
];

/**
 * Detalle de una capacidad: el texto de la spec (renderizado o fuente), su Historial —los cambios que la tocaron y qué le hicieron
 * a ELLA— y, si hay un `tasks.md` lateral, sus tareas. Se puede editar el texto (Monaco, con detección de conflicto), marcar tareas
 * (se guarda al momento) y, en proyectos de líneas de estado, cambiar el estado.
 */
@Component({
  selector: 'app-spec-detail',
  imports: [ContextMenuDirective, DatePipe, LucideCode, LucideEye, LucideHistory, LucidePencil, MarkdownViewComponent, SourceViewComponent, SpecEditorComponent, StatusBadgeComponent, TaskListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './spec-detail.component.html',
  styleUrl: './spec-detail.component.scss',
})
export class SpecDetailComponent {
  private readonly api = inject(SpecsManagerService);
  protected readonly editState = inject(EditStateService);
  private readonly menu = inject(ContextMenuService);

  readonly workdir = input.required<string>();
  readonly spec = input.required<OverviewSpec>();
  readonly changes = input<OverviewChange[]>([]);
  /** Línea a la que abrir en la vista fuente (viene de un resultado de búsqueda). */
  readonly focusLine = input<number | null>(null);
  /** Pestaña con la que se abre (p. ej. «Tareas» desde Pendiente). */
  readonly startTab = input<SpecTab>('spec');
  /** Carpeta de las specs, relativa al proyecto, y si el proyecto es un repo git (para «Historial git»). */
  readonly specsDir = input('openspec/specs');
  readonly isGitRepo = input(false);
  /** El proyecto usa líneas de estado (o no tiene flujo de cambios): solo ahí se ofrece el selector de estado. */
  readonly statusEditable = input(false);
  /** Una petición de editar desde fuera (menú contextual de una fila): `spec:<capacidad>`. Se confirma con `editHandled`. */
  readonly pendingEdit = input<string | null>(null);

  readonly openChange = output<OpenChangeEvent>();
  readonly showGitHistory = output<string>();
  /** Se guardó texto o se cambió el estado: quien lo usa vuelve a leer el resumen. */
  readonly specChanged = output<void>();
  /** Se marcó o desmarcó una tarea: quien lo usa vuelve a leer los totales. */
  readonly tasksChanged = output<void>();
  /** Se atendió (o se descartó) la petición de editar de `pendingEdit`. */
  readonly editHandled = output<void>();

  readonly statuses = STATUSES;
  readonly capability = computed(() => this.spec().capability);
  /** Boolean memoizado: releer el resumen (objeto `spec` nuevo) no debe cerrar el editor ni recargar la spec. */
  private readonly hasTasks = computed(() => !!this.spec().tasks);

  // Claves memoizadas y computaciones con `untracked` (ver `ChangeDetailComponent`): un `linkedSignal` también recalcula cuando cambia
  // lo que lee su computación, y aquí `spec()` es un objeto nuevo en cada relectura del resumen.
  private readonly tabKey = computed(() => `${this.capability()}|${this.startTab()}`);
  private readonly sourceKey = computed(() => `${this.capability()}|${this.focusLine()}`);

  /** Vuelve a la pestaña de salida solo si cambia la spec o la pestaña pedida; una relectura del resumen no la mueve. */
  readonly tab = linkedSignal<string, SpecTab>({
    source: this.tabKey,
    computation: () => untracked(() => (this.startTab() === 'tareas' && !this.spec().tasks ? 'spec' : this.startTab())),
  });
  readonly source = linkedSignal<string, boolean>({ source: this.sourceKey, computation: () => untracked(() => this.focusLine() !== null) });

  /** La nota de estado se lee entera al pulsarla; al cambiar de spec vuelve a recogerse. */
  readonly noteOpen = linkedSignal<string, boolean>({ source: this.capability, computation: () => false });

  readonly content = signal<string | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly tasks = signal<TaskGroup[] | null>(null);
  readonly taskError = signal<string | null>(null);

  // ── edición ──
  readonly editing = signal<'spec.md' | 'tasks.md' | null>(null);
  readonly editContent = signal('');
  readonly saving = signal(false);
  readonly conflict = signal(false);
  readonly saveError = signal<string | null>(null);
  readonly statusError = signal<string | null>(null);
  private editMtime = 0;

  readonly updatedLabel = computed(() => relativeTime(this.spec().updatedAt));
  readonly specPath = computed(() => `${this.specsDir()}/${this.capability()}/spec.md`);
  readonly tasksPath = computed(() => `${this.specsDir()}/${this.capability()}/tasks.md`);
  readonly history = computed(() => {
    const byId = new Map(this.changes().map(c => [c.id, c]));
    return this.spec().changeIds.map(id => byId.get(id)).filter((c): c is OverviewChange => !!c);
  });
  readonly highlight = computed(() => (this.tab() === 'spec' && this.source() ? this.focusLine() : null));
  /** El selector de estado se bloquea mientras haya texto sin guardar de esta spec. */
  readonly statusLocked = computed(() => !!this.editing() && this.editState.dirty());

  constructor() {
    // Una petición de editar esta spec desde fuera: se abre el editor y se avisa de que se atendió.
    effect(() => {
      const wanted = this.pendingEdit() === `spec:${this.capability()}`;
      untracked(() => {
        if (!wanted) return;
        this.editHandled.emit();
        if (!this.editing()) this.startEdit('spec.md');
      });
    });

    effect(() => {
      const workdir = this.workdir();
      const capability = this.capability();
      const hasTasks = this.hasTasks();
      untracked(() => { this.closeEditor(); this.load(workdir, capability, hasTasks); });
    });
  }

  private load(workdir: string, capability: string, hasTasks: boolean): void {
    this.content.set(null); this.error.set(null); this.tasks.set(null); this.taskError.set(null); this.loading.set(true);
    this.api.spec(workdir, capability).subscribe({
      next: (r) => { if (capability !== this.capability()) return; this.content.set(r.content); this.loading.set(false); },
      error: (err) => { this.error.set(err?.error?.message ?? 'No se pudo leer la spec'); this.loading.set(false); },
    });
    if (hasTasks) this.loadTasks(workdir, capability);
  }

  private loadTasks(workdir: string, capability: string): void {
    this.api.capabilityTasks(workdir, capability).subscribe({ next: (r) => { if (capability === this.capability()) this.tasks.set(r.tasks); } });
  }

  /** Lo que hizo un cambio a ESTA capacidad: `+3 ~1 −0`. */
  effect(c: OverviewChange): string {
    const d = c.deltas.find(x => x.capability === this.capability());
    return d ? `+${d.added} ~${d.modified} −${d.removed}${d.renamed ? ` ↻${d.renamed}` : ''}` : '';
  }

  open(c: OverviewChange): void {
    this.openChange.emit({ id: c.id, archived: c.archived, capability: this.capability() });
  }

  // ── menú contextual ──

  /** Botón derecho sobre el texto de la spec (renderizado o fuente). En el editor y en otras pestañas, no. */
  onTextMenu(request: ContextMenuRequest): void {
    if (this.editing() || this.tab() !== 'spec' || !this.content()) return;
    request.show(detailTextMenu({
      selection: window.getSelection()?.toString() ?? '', filePath: this.specPath(), isSource: this.source(), canToggleSource: true,
      canEdit: true, isGitRepo: this.isGitRepo(),
      toggleSource: () => this.source.set(!this.source()), edit: () => this.startEdit('spec.md'),
      copy: (text, what) => void this.menu.copy(text, what), showHistory: (path) => this.showGitHistory.emit(path),
    }));
  }

  onTaskMenu({ item, request }: TaskMenuRequest): void {
    request.show(taskMenu({
      item, readonly: false, canEditText: true,
      toggle: (checked) => this.toggleTask({ item, checked }), editText: () => this.startEdit('tasks.md'),
      copy: (text, what) => void this.menu.copy(text, what),
    }));
  }

  openGitHistory(): void {
    this.showGitHistory.emit(this.tab() === 'tareas' && this.spec().tasks ? this.tasksPath() : this.specPath());
  }

  /** Cambia de pestaña; con texto sin guardar pregunta antes. */
  async goTab(tab: SpecTab): Promise<void> {
    if (this.editing() && !(await this.editState.confirmLeave())) return;
    this.closeEditor();
    this.tab.set(tab);
  }

  // ── edición de texto ──────────────────────────────────────────────────────

  startEdit(file: 'spec.md' | 'tasks.md'): void {
    this.saveError.set(null); this.conflict.set(false);
    const capability = this.capability();
    this.api.file(this.workdir(), capability, file).subscribe({
      next: (f) => { if (capability !== this.capability()) return; this.editContent.set(f.content); this.editMtime = f.mtimeMs; this.editing.set(file); },
      error: (err) => this.saveError.set(err?.error?.message ?? 'No se pudo abrir el fichero para editarlo'),
    });
  }

  closeEditor(): void {
    if (!this.editing()) return;
    this.editing.set(null); this.conflict.set(false); this.saveError.set(null);
  }

  onSave(e: SaveRequest): void {
    const file = this.editing(); if (!file) return;
    const capability = this.capability();
    this.saving.set(true); this.saveError.set(null);
    this.api.saveFile(this.workdir(), capability, file, e.content, e.overwrite ? undefined : this.editMtime).subscribe({
      next: (r) => {
        this.saving.set(false); this.conflict.set(false);
        this.editMtime = r.mtimeMs;
        this.editContent.set(e.content); // el editor lo da por guardado
        if (file === 'spec.md') this.content.set(e.content); else this.loadTasks(this.workdir(), capability);
        this.specChanged.emit();
      },
      error: (err) => {
        this.saving.set(false);
        if (err?.status === 409) this.conflict.set(true); else this.saveError.set(err?.error?.message ?? 'No se pudo guardar');
      },
    });
  }

  /** «Recargar» tras un conflicto: se descarta lo escrito y se toma lo que hay en disco. */
  onReload(): void {
    const file = this.editing(); if (!file) return;
    this.api.file(this.workdir(), this.capability(), file).subscribe({
      next: (f) => { this.editMtime = f.mtimeMs; this.conflict.set(false); this.editContent.set(f.content); },
      error: (err) => this.saveError.set(err?.error?.message ?? 'No se pudo releer el fichero'),
    });
  }

  // ── estado ────────────────────────────────────────────────────────────────

  onStatus(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const value = (select.value || null) as SpecStatus | null;
    const capability = this.capability();
    this.statusError.set(null);
    this.api.setStatus(this.workdir(), capability, value).subscribe({
      next: () => {
        this.specChanged.emit();
        this.api.spec(this.workdir(), capability).subscribe({ next: (r) => { if (capability === this.capability()) this.content.set(r.content); } });
      },
      error: (err) => { select.value = this.spec().status ?? ''; this.statusError.set(err?.error?.message ?? 'No se pudo cambiar el estado'); },
    });
  }

  // ── tareas ────────────────────────────────────────────────────────────────

  /** Marca o desmarca y guarda al momento; si falla (p. ej. 409), la casilla vuelve a como estaba. */
  toggleTask({ item, checked }: TaskToggle): void {
    const capability = this.capability();
    this.taskError.set(null);
    this.tasks.update(g => withChecked(g, item.line, checked));
    this.api.setTask(this.workdir(), { capability }, item, checked).subscribe({
      next: (r) => { if (capability === this.capability()) this.tasks.set(r.tasks); this.tasksChanged.emit(); },
      error: (err) => {
        this.tasks.update(g => withChecked(g, item.line, !checked));
        this.taskError.set(taskSaveError(err));
      },
    });
  }
}
