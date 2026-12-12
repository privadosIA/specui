import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, output, signal, untracked } from '@angular/core';
import { LucideArrowRight, LucideCode, LucideEye, LucideHistory, LucidePencil } from '@lucide/angular';
import { ContextMenuService } from '../../../services/context-menu.service';
import { EditStateService } from '../../../services/edit-state.service';
import { SpecsManagerService } from '../../../services/specs-manager.service';
import { OverviewDelta, SpecsChangeDetail } from '../../../shared/models';
import { MarkdownViewComponent } from '../../../shared/components/markdown-view/markdown-view.component';
import { ProgressBarComponent } from '../../../shared/components/progress-bar/progress-bar.component';
import { SourceViewComponent } from '../../../shared/components/source-view/source-view.component';
import { TaskListComponent, TaskMenuRequest, TaskToggle } from '../../../shared/components/task-list/task-list.component';
import { ContextMenuDirective, ContextMenuRequest } from '../../../shared/directives/context-menu.directive';
import { changeTabMenu, detailTextMenu, taskMenu } from '../../../shared/utils/menus';
import { ChangeTabGroup, changeTabGroups, deltaOf, deltaSummary, groupOf, itemLabel, pickTab } from '../../../shared/utils/change-tabs';
import { taskSaveError, withChecked } from '../../../shared/utils/task-toggle';
import { SaveRequest, SpecEditorComponent } from '../spec-editor/spec-editor.component';

/**
 * Detalle de un cambio: una sola fila de pestañas —Proposal, Design, Tasks, `Specs (N)` y, si hay, `Otros (N)`—; en las dos últimas,
 * una lista lateral elige el fichero (con lo que hace cada delta). Sin scroll horizontal, sean cuantos sean los deltas. Las tareas salen como casillas con su progreso por grupo; los deltas resaltan
 * sus secciones ADDED/MODIFIED/REMOVED/RENAMED y enlazan a la spec actual. Un cambio ACTIVO se puede editar (sus `.md`) y se marcan
 * sus tareas; uno archivado es siempre de solo lectura.
 */
@Component({
  selector: 'app-change-detail',
  imports: [ContextMenuDirective, LucideArrowRight, LucideCode, LucideEye, LucideHistory, LucidePencil, MarkdownViewComponent, ProgressBarComponent, SourceViewComponent, SpecEditorComponent, TaskListComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './change-detail.component.html',
  styleUrl: './change-detail.component.scss',
})
export class ChangeDetailComponent {
  private readonly api = inject(SpecsManagerService);
  protected readonly editState = inject(EditStateService);
  private readonly menu = inject(ContextMenuService);

  readonly workdir = input.required<string>();
  readonly id = input.required<string>();
  readonly archived = input(false);
  /** Abrir directamente el delta de esta capacidad (viene del Historial de una spec). */
  readonly focusCapability = input<string | null>(null);
  /** Abrir este fichero, en la vista fuente y en esta línea (viene de un resultado de búsqueda). */
  readonly focusPath = input<string | null>(null);
  readonly focusLine = input<number | null>(null);
  /** Carpeta de los cambios, relativa al proyecto, y si el proyecto es un repo git (para «Historial git»). */
  readonly changesDir = input('openspec/changes');
  readonly isGitRepo = input(false);
  /** Lo que hace cada delta del cambio (del resumen), para la lista lateral. */
  readonly deltas = input<OverviewDelta[]>([]);
  /** Una petición de editar desde fuera (menú contextual de una fila): `change:<id>`. Se confirma con `editHandled`. */
  readonly pendingEdit = input<string | null>(null);

  readonly openSpec = output<string>();
  readonly showGitHistory = output<string>();
  /** Se guardó un fichero del cambio: quien lo usa vuelve a leer el resumen. */
  readonly changeEdited = output<void>();
  /** Se marcó o desmarcó una tarea: quien lo usa vuelve a leer los totales. */
  readonly tasksChanged = output<void>();
  /** Se atendió la petición de editar de `pendingEdit`. */
  readonly editHandled = output<void>();

  readonly detail = signal<SpecsChangeDetail | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly taskError = signal<string | null>(null);

  // ── edición ──
  /** Fichero en edición (solo en cambios activos). */
  readonly editing = signal<string | null>(null);
  readonly editContent = signal('');
  readonly saving = signal(false);
  readonly conflict = signal(false);
  readonly saveError = signal<string | null>(null);
  private editMtime = 0;

  private readonly paths = computed(() => (this.detail()?.files ?? []).map(f => f.path));
  /** Las pestañas de la fila y cuál está activa (la del fichero elegido). */
  readonly groups = computed<ChangeTabGroup[]>(() => changeTabGroups(this.paths()));
  readonly activeGroup = computed(() => { const s = this.selected(); return s ? groupOf(s) : null; });
  /** Los ficheros de la pestaña activa, con su resumen; la lista lateral solo sale con más de uno. */
  readonly listItems = computed(() => {
    const g = this.groups().find(x => x.id === this.activeGroup());
    return (g?.paths ?? []).map(path => ({ path, label: itemLabel(path), ...deltaSummary(deltaOf(this.deltas(), path)) }));
  });
  /**
   * Un `linkedSignal` recalcula cuando cambia su `source` Y cuando cambia cualquier señal que LEA su `computation` (esta también se
   * ejecuta dentro del contexto reactivo). Por eso la clave es un `computed` (solo cambia si la cadena cambia) y la computación lee
   * todo con `untracked`: así marcar una casilla, que actualiza `detail`, no devuelve la pestaña a la primera.
   */
  private readonly selectionKey = computed(() => `${this.id()}|${this.detail()?.files.map(f => f.path).join(',') ?? ''}|${this.focusPath()}|${this.focusCapability()}`);
  private readonly sourceKey = computed(() => `${this.id()}|${this.focusPath()}|${this.focusLine()}`);

  /** Pestaña elegida; se recalcula al llegar el detalle o al pedir otro foco, no al releer el resumen ni al marcar una tarea. */
  readonly selected = linkedSignal<string, string | null>({
    source: this.selectionKey,
    computation: () => untracked(() => pickTab(this.detail()?.files.map(f => f.path) ?? [], this.focusPath(), this.focusCapability())),
  });
  readonly source = linkedSignal<string, boolean>({
    source: this.sourceKey,
    computation: () => untracked(() => this.focusLine() !== null && this.selected() === this.focusPath()),
  });

  readonly current = computed(() => this.detail()?.files.find(f => f.path === this.selected()) ?? null);
  readonly isDelta = computed(() => /^specs\/[^/]+\/spec\.md$/.test(this.selected() ?? ''));
  readonly capability = computed(() => /^specs\/([^/]+)\/spec\.md$/.exec(this.selected() ?? '')?.[1] ?? null);
  readonly isTasks = computed(() => this.selected() === 'tasks.md' && this.detail()?.tasks != null);
  readonly isYaml = computed(() => (this.selected() ?? '').endsWith('.yaml'));
  readonly showSource = computed(() => this.source() || this.isYaml());
  readonly canEdit = computed(() => !this.archived() && !this.isYaml() && !!this.current());
  readonly highlight = computed(() => (this.selected() === this.focusPath() ? this.focusLine() : null));
  readonly progress = computed(() => {
    const items = (this.detail()?.tasks ?? []).flatMap(g => g.items);
    return { done: items.filter(i => i.checked).length, total: items.length };
  });
  readonly currentPath = computed(() => (this.selected() ? `${this.changesDir()}${this.archived() ? '/archive' : ''}/${this.id()}/${this.selected()}` : null));

  private readonly wantEdit = signal(false);

  constructor() {
    effect(() => {
      const workdir = this.workdir();
      const id = this.id();
      const archived = this.archived();
      untracked(() => { this.closeEditor(); this.load(workdir, id, archived); });
    });

    // Una petición de edición desde fuera: se abre el editor en cuanto el fichero está cargado.
    effect(() => {
      const wanted = this.pendingEdit() === `change:${this.id()}`;
      untracked(() => { if (wanted) { this.wantEdit.set(true); this.editHandled.emit(); } });
    });
    effect(() => {
      if (!this.wantEdit() || this.loading() || this.editing() || !this.current()) return;
      untracked(() => { this.wantEdit.set(false); this.startEdit(); });
    });
  }

  private load(workdir: string, id: string, archived: boolean): void {
    this.detail.set(null); this.error.set(null); this.taskError.set(null); this.loading.set(true);
    this.api.change(workdir, id, archived).subscribe({
      next: (d) => { if (id !== this.id()) return; this.detail.set(d); this.loading.set(false); },
      error: (err) => { this.error.set(err?.error?.message ?? 'No se pudo leer el cambio'); this.loading.set(false); },
    });
  }

  /** Vuelve a leer el cambio sin vaciarlo (la pestaña abierta no se mueve). */
  private refresh(): void {
    const id = this.id();
    this.api.change(this.workdir(), id, this.archived()).subscribe({ next: (d) => { if (id === this.id()) this.detail.set(d); } });
  }

  /** Una pestaña de la fila: el primer fichero del grupo (si ya está activa, no cambia). */
  pickGroup(group: ChangeTabGroup): void {
    if (this.activeGroup() !== group.id) void this.pick(group.paths[0]);
  }

  async pick(path: string): Promise<void> {
    if (this.editing() && !(await this.editState.confirmLeave())) return;
    this.closeEditor();
    this.selected.set(path);
    this.source.set(false);
  }

  // ── menú contextual ──

  /** Botón derecho sobre el texto del fichero abierto (en el editor no: tiene el suyo). */
  onTextMenu(request: ContextMenuRequest): void {
    const filePath = this.currentPath();
    if (this.editing() || !filePath || !this.current()) return;
    request.show(detailTextMenu({
      selection: window.getSelection()?.toString() ?? '', filePath, isSource: this.showSource(), canToggleSource: !this.isTasks() && !this.isYaml(),
      canEdit: this.canEdit(), isGitRepo: this.isGitRepo(),
      toggleSource: () => this.source.set(!this.source()), edit: () => this.startEdit(),
      copy: (text, what) => void this.menu.copy(text, what), showHistory: (path) => this.showGitHistory.emit(path),
    }));
  }

  onTaskMenu({ item, request }: TaskMenuRequest): void {
    request.show(taskMenu({
      item, readonly: this.archived(), canEditText: this.canEdit(),
      toggle: (checked) => this.toggleTask({ item, checked }), editText: () => this.startEdit(),
      copy: (text, what) => void this.menu.copy(text, what),
    }));
  }

  /** Botón derecho sobre una pestaña: copiar la ruta, editar e historial del fichero que abriría. */
  onTabMenu(group: ChangeTabGroup, request: ContextMenuRequest): void {
    const path = this.activeGroup() === group.id ? this.selected() : group.paths[0];
    if (!path) return;
    const base = `${this.changesDir()}${this.archived() ? '/archive' : ''}/${this.id()}`;
    request.show(changeTabMenu({
      filePath: `${base}/${path}`, canEdit: !this.archived() && !path.endsWith('.yaml'), isGitRepo: this.isGitRepo(),
      edit: () => void this.editFile(path), copy: (text, what) => void this.menu.copy(text, what), showHistory: (p) => this.showGitHistory.emit(p),
    }));
  }

  /** Abre ese fichero y pasa a editarlo (si la pregunta por texto sin guardar no lo impide). */
  async editFile(path: string): Promise<void> {
    await this.pick(path);
    if (this.selected() === path) this.startEdit();
  }

  openGitHistory(): void {
    const path = this.currentPath();
    if (path) this.showGitHistory.emit(path);
  }

  // ── edición de texto ──────────────────────────────────────────────────────

  startEdit(): void {
    const file = this.current();
    if (!file || !this.canEdit()) return;
    this.saveError.set(null); this.conflict.set(false);
    this.editContent.set(file.content); this.editMtime = file.mtimeMs; this.editing.set(file.path);
  }

  closeEditor(): void {
    if (!this.editing()) return;
    this.editing.set(null); this.conflict.set(false); this.saveError.set(null);
  }

  onSave(e: SaveRequest): void {
    const path = this.editing(); if (!path) return;
    const id = this.id();
    this.saving.set(true); this.saveError.set(null);
    this.api.saveChangeFile(this.workdir(), id, path, e.content, e.overwrite ? undefined : this.editMtime).subscribe({
      next: (r) => {
        this.saving.set(false); this.conflict.set(false);
        this.editMtime = r.mtimeMs;
        this.editContent.set(e.content); // el editor lo da por guardado
        this.detail.update(d => d && { ...d, files: d.files.map(f => (f.path === path ? { ...f, content: e.content, mtimeMs: r.mtimeMs } : f)) });
        if (path === 'tasks.md') this.refresh(); // las tareas ya parseadas cambian
        this.changeEdited.emit();
      },
      error: (err) => {
        this.saving.set(false);
        if (err?.status === 409) this.conflict.set(true); else this.saveError.set(err?.error?.message ?? 'No se pudo guardar');
      },
    });
  }

  /** «Recargar» tras un conflicto: se descarta lo escrito y se toma lo que hay en disco. */
  onReload(): void {
    const path = this.editing(); if (!path) return;
    const id = this.id();
    this.api.change(this.workdir(), id, this.archived()).subscribe({
      next: (d) => {
        if (id !== this.id()) return;
        this.detail.set(d);
        const f = d.files.find(x => x.path === path);
        if (f) { this.editMtime = f.mtimeMs; this.conflict.set(false); this.editContent.set(f.content); }
      },
      error: (err) => this.saveError.set(err?.error?.message ?? 'No se pudo releer el fichero'),
    });
  }

  // ── tareas ────────────────────────────────────────────────────────────────

  /** Marca o desmarca y guarda al momento (solo cambios activos); si falla, la casilla vuelve a como estaba. */
  toggleTask({ item, checked }: TaskToggle): void {
    const id = this.id();
    this.taskError.set(null);
    const set = (value: boolean) => this.detail.update(d => d && { ...d, tasks: withChecked(d.tasks, item.line, value) });
    set(checked);
    this.api.setTask(this.workdir(), { change: id }, item, checked).subscribe({
      next: (r) => { if (id === this.id()) this.detail.update(d => d && { ...d, tasks: r.tasks }); this.tasksChanged.emit(); },
      error: (err) => { set(!checked); this.taskError.set(taskSaveError(err)); },
    });
  }
}
