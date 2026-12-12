import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideBookOpen, LucideCrosshair, LucideDownload, LucideSearch, LucideX } from '@lucide/angular';
import { ContextMenuService } from '../../../services/context-menu.service';
import { EditStateService } from '../../../services/edit-state.service';
import { GitInspectService } from '../../../services/git-inspect.service';
import { SpecsManagerService } from '../../../services/specs-manager.service';
import { WORKDIR_REASONS, WorkdirService } from '../../../services/workdir.service';
import { RemoteBrowserDialogComponent } from '../../../shared/components/remote-browser-dialog/remote-browser-dialog.component';
import { OverviewSpec, SpecStatus, SpecsOverview, SpecsSearchMatch } from '../../../shared/models';
import { changeRowMenu, graphNodeMenu, specRowMenu } from '../../../shared/utils/menus';
import { computePending } from '../../../shared/utils/specs-pending';
import { DEFAULT_FILTERS, DEFAULT_GRAPH_PREFS, GNode, GraphFilters, GraphPrefs, changeKey, parseGraphPrefs, specKey } from '../../../shared/utils/specs-graph';
import { StatsScope } from '../../../shared/utils/specs-stats';
import type { ContextMenuRequest } from '../../../shared/directives/context-menu.directive';
import { DEFAULT_PANEL, PanelPrefs, clampPanelWidth, parsePanelPrefs, widthFromDrag, widthFromKey } from '../../../shared/utils/graph-panel-size';
import { storedSignal } from '../../../shared/utils/stored-signal';
import { BulkStatusDialogComponent } from '../bulk-status-dialog/bulk-status-dialog.component';
import { ChangeDetailComponent } from '../change-detail/change-detail.component';
import { ChangesListComponent } from '../changes-list/changes-list.component';
import { FileHistoryDialogComponent } from '../file-history-dialog/file-history-dialog.component';
import { ImportChangesDialogComponent } from '../import-changes-dialog/import-changes-dialog.component';
import { ImportSpecDialogComponent } from '../import-spec-dialog/import-spec-dialog.component';
import { NoteDetailComponent } from '../note-detail/note-detail.component';
import { NewSpecDialogComponent } from '../new-spec-dialog/new-spec-dialog.component';
import { ChangeMenuRequest, OpenChangeRequest, OpenSpecRequest, PendingSection, PendingViewComponent, SpecMenuRequest } from '../pending-view/pending-view.component';
import { SearchResultsComponent } from '../search-results/search-results.component';
import { OpenChangeEvent, SpecDetailComponent, SpecTab } from '../spec-detail/spec-detail.component';
import { SpecsGraphComponent } from '../specs-graph/specs-graph.component';
import { SpecsGraphFiltersComponent } from '../specs-graph-filters/specs-graph-filters.component';
import { SpecsStatsComponent } from '../specs-stats/specs-stats.component';
import { SpecsStatsFiltersComponent } from '../specs-stats-filters/specs-stats-filters.component';
import { SpecsListComponent } from '../specs-list/specs-list.component';
import { WorkdirBarComponent, WorkdirState } from '../workdir-bar/workdir-bar.component';

export type View = 'pending' | 'specs' | 'changes' | 'graph' | 'stats';
const VIEWS: View[] = ['pending', 'specs', 'changes', 'graph', 'stats'];

const MIN_QUERY = 3;

/**
 * La pantalla del gestor de specs: para cualquier proyecto con ficheros OpenSpec responde qué hay, qué está hecho, qué
 * sigue abierto y qué se espera de ti, y deja leerlo y buscarlo. La vista y lo seleccionado van en la URL.
 */
@Component({
  selector: 'app-specs-workspace',
  imports: [
    BulkStatusDialogComponent, ChangeDetailComponent, ChangesListComponent, FileHistoryDialogComponent, ImportChangesDialogComponent, ImportSpecDialogComponent,
    LucideBookOpen, LucideCrosshair, LucideDownload, LucideSearch, LucideX, NewSpecDialogComponent, NgTemplateOutlet, NoteDetailComponent, PendingViewComponent,
    RemoteBrowserDialogComponent, SearchResultsComponent, SpecDetailComponent, SpecsGraphComponent, SpecsGraphFiltersComponent, SpecsListComponent, SpecsStatsComponent, SpecsStatsFiltersComponent, WorkdirBarComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './specs-workspace.component.html',
  styleUrl: './specs-workspace.component.scss',
})
export class SpecsWorkspaceComponent implements OnInit {
  private readonly api = inject(SpecsManagerService);
  private readonly git = inject(GitInspectService);
  private readonly workdirs = inject(WorkdirService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly editState = inject(EditStateService);
  private readonly menu = inject(ContextMenuService);

  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private readonly graphWrap = viewChild<ElementRef<HTMLElement>>('graphWrap');

  // ── proyecto ──
  readonly workdir = signal('');
  readonly workdirState = signal<WorkdirState>('empty');
  readonly workdirProblem = signal<string | null>(null);
  readonly remoteBrowserOpen = signal(false);
  private validateTimer?: ReturnType<typeof setTimeout>;

  // ── datos ──
  readonly overview = signal<SpecsOverview | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly loadedAt = signal('');
  readonly isGitRepo = signal(false);

  // ── vista y selección ──
  readonly view = signal<View>('pending');
  readonly selSpec = signal<string | null>(null);
  readonly selChange = signal<{ id: string; archived: boolean } | null>(null);
  /** Ruta de la nota suelta abierta (solo lectura), o `null`. */
  readonly selNote = signal<string | null>(null);
  /** El menú contextual pide editar algo al abrirlo: `spec:<capacidad>` o `change:<id>`; el detalle lo atiende y lo confirma. */
  readonly pendingEdit = signal<string | null>(null);
  readonly selFrom = signal('');
  readonly focusCapability = signal<string | null>(null);
  readonly focusPath = signal<string | null>(null);
  readonly focusLine = signal<number | null>(null);
  readonly startTab = signal<SpecTab>('spec');
  readonly notice = signal<string | null>(null);

  // ── búsqueda ──
  readonly query = signal('');
  readonly results = signal<SpecsSearchMatch[] | null>(null);
  readonly searching = signal(false);
  private searchTimer?: ReturnType<typeof setTimeout>;

  // ── estadísticas ──
  readonly statsScope = signal<StatsScope>('all');

  // ── grafo ──
  /** Lo que se recuerda de los filtros; el texto y el enfoque son de la sesión. */
  private readonly graphPrefs = storedSignal<GraphPrefs>('specui:graph-filters', DEFAULT_GRAPH_PREFS, parseGraphPrefs);
  private readonly graphText = signal('');
  private readonly graphFocus = signal<string | null>(null);
  readonly graphFilters = computed<GraphFilters>(() => ({ ...DEFAULT_FILTERS, ...this.graphPrefs(), text: this.graphText(), focus: this.graphFocus() }));
  /** Nodo abierto en el detalle, con la clave del grafo (`s:<capacidad>` / `c:<id>`). */
  readonly selectedKey = computed(() => { const s = this.selSpec(), c = this.selChange(); return s ? specKey(s) : c ? changeKey(c.id) : null; });
  readonly selectedLabel = computed(() => this.selSpec() ?? this.selChange()?.id.replace(/^\d{4}-\d{2}-\d{2}-/, '') ?? null);
  readonly focusLabel = computed(() => this.graphFocus()?.slice(2).replace(/^\d{4}-\d{2}-\d{2}-/, '') ?? null);

  // ── panel «Detalle» del grafo: ancho ajustable y expandido, recordados ──
  readonly panel = storedSignal<PanelPrefs>('specui.graph-panel', DEFAULT_PANEL, parsePanelPrefs);
  private panelDrag: { pointerId: number; x: number; start: number } | null = null;

  // ── diálogos ──
  readonly importChangesOpen = signal(false);
  readonly importSpecOpen = signal(false);
  readonly newSpecOpen = signal(false);
  readonly bulkOpen = signal(false);
  /** Ruta (relativa al proyecto) del fichero cuyo historial de git se muestra. */
  readonly historyPath = signal<string | null>(null);

  // ── derivados ──
  readonly pending = computed(() => { const o = this.overview(); return o ? computePending(o) : null; });
  readonly isEmpty = computed(() => { const o = this.overview(); return !!o && o.specs.length === 0 && o.changes.length === 0; });
  /** Lo que hace cada delta, por cambio (para la lista lateral del detalle de un cambio). */
  readonly changeDeltas = computed(() => new Map((this.overview()?.changes ?? []).map(c => [c.id, c.deltas] as const)));
  readonly selSpecObj = computed(() => this.overview()?.specs.find(s => s.capability === this.selSpec()) ?? null);
  readonly specsDir = computed(() => this.overview()?.dirs?.specsDir ?? 'openspec/specs');
  readonly changesDir = computed(() => this.overview()?.dirs?.changesDir ?? 'openspec/changes');
  /** Nº de cosas abiertas (secciones 1–4) para el contador de la pestaña Pendiente. */
  readonly pendingBadge = computed(() => { const t = this.pending()?.totals; return t ? t.forYou + t.active + t.specs + t.loose : 0; });
  readonly hasChanges = computed(() => !!this.overview()?.layout.hasChanges);
  readonly tabs = computed(() => VIEWS.filter(v => ((v === 'changes' || v === 'graph') ? this.hasChanges() : true)));
  readonly selectedId = computed(() => this.selSpec() ?? this.selChange()?.id ?? null);
  /** Líneas de estado (o sin flujo de cambios): solo ahí tienen sentido el estado editable, el alta y el marcado masivo. */
  readonly statusEditable = computed(() => { const l = this.overview()?.layout; return !!l && (l.hasStatusLines || !l.hasChanges); });
  readonly unsortedSpecs = computed(() => (this.overview()?.specs ?? []).filter(s => !s.status));
  readonly existingNames = computed(() => (this.overview()?.specs ?? []).map(s => s.capability));

  /** Qué convención de OpenSpec ha detectado el gestor en este proyecto. */
  readonly layoutLabel = computed(() => {
    const l = this.overview()?.layout;
    if (!l) return '';
    return l.hasChanges && l.hasStatusLines ? 'flujo de cambios + líneas de estado'
      : l.hasChanges ? 'flujo de cambios' : l.hasStatusLines ? 'líneas de estado' : 'sin estados ni cambios';
  });

  /** Las lecturas de la franja de arriba: lo pendiente con su tono; cada una lleva a su sección. */
  readonly readouts = computed(() => {
    const p = this.pending(); if (!p) return [];
    const t = p.totals;
    return [
      { key: 'forYou' as PendingSection, label: 'para ti', count: t.forYou, tone: 'warn' },
      { key: 'active' as PendingSection, label: 'en curso', count: t.active, tone: 'warn' },
      { key: 'specs' as PendingSection, label: 'specs abiertas', count: t.specs, tone: 'accent' },
      { key: 'loose' as PendingSection, label: 'cabos sueltos', count: t.loose, tone: 'warn' },
      { key: 'unsorted' as PendingSection, label: 'por ordenar', count: p.unsorted.length, tone: 'muted' },
    ].filter(r => r.count > 0);
  });

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const v = q.get('view') as View | null;
    if (v && VIEWS.includes(v)) this.view.set(v);
    const initial = q.get('workdir') || this.workdirs.getInitial();
    if (initial) this.setWorkdir(initial, { restore: { spec: q.get('spec'), change: q.get('change'), archived: q.get('archived') === 'true', note: q.get('note') } });
    this.destroyRef.onDestroy(() => { clearTimeout(this.validateTimer); clearTimeout(this.searchTimer); });
  }

  // ── proyecto ───────────────────────────────────────────────────────────────

  async setWorkdir(value: string, opts: { restore?: { spec: string | null; change: string | null; archived: boolean; note?: string | null } } = {}): Promise<void> {
    const wd = value.trim();
    if (wd !== this.workdir() && !(await this.editState.confirmLeave())) return;
    this.workdir.set(wd);
    this.workdirs.set(wd);
    this.overview.set(null); this.error.set(null); this.results.set(null); this.query.set('');
    this.selSpec.set(null); this.selChange.set(null); this.selNote.set(null); this.historyPath.set(null); this.isGitRepo.set(false);
    this.workdirProblem.set(null);
    clearTimeout(this.validateTimer);
    if (!wd) { this.workdirState.set('empty'); return; }

    // Una ruta parcial podría resolverse contra el cwd del backend sin ser el proyecto elegido: no se valida ni se carga.
    if (this.workdirs.isPartial(wd)) {
      this.workdirState.set('invalid');
      this.workdirProblem.set(WORKDIR_REASONS['relative']);
      return;
    }
    this.workdirState.set('checking');
    this.validateTimer = setTimeout(() => {
      this.workdirs.check(wd).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (r) => {
          if (wd !== this.workdir()) return;
          if (r.ok) { this.workdirState.set('valid'); this.workdirs.remember(wd); this.load(false, opts.restore); }
          else { this.workdirState.set('invalid'); this.workdirProblem.set(WORKDIR_REASONS[r.reason] ?? 'Esa carpeta no es válida.'); }
        },
        error: () => { if (wd === this.workdir()) { this.workdirState.set('invalid'); this.workdirProblem.set('No se pudo comprobar la carpeta: ¿está el servidor en marcha?'); } },
      });
    }, 300);
  }

  onRemoteFolderChosen(path: string): void {
    this.remoteBrowserOpen.set(false);
    this.setWorkdir(path);
  }

  load(fresh: boolean, restore?: { spec: string | null; change: string | null; archived: boolean; note?: string | null }): void {
    const wd = this.workdir();
    if (!wd) return;
    this.loading.set(true); this.error.set(null);
    this.api.overview(wd, fresh).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (o) => {
        if (wd !== this.workdir()) return;
        this.overview.set(o); this.loading.set(false);
        this.loadedAt.set(new Date().toTimeString().slice(0, 5));
        if (!this.isGitRepo()) this.git.isRepo(wd).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(r => { if (wd === this.workdir()) this.isGitRepo.set(r); });
        // Un proyecto sin flujo de cambios no tiene vistas de cambios ni de grafo.
        if ((this.view() === 'changes' || this.view() === 'graph') && !o.layout.hasChanges) this.view.set('pending');
        if (restore?.spec && o.specs.some(s => s.capability === restore.spec)) this.selSpec.set(restore.spec);
        else if (restore?.change && o.changes.some(c => c.id === restore.change)) this.selChange.set({ id: restore.change, archived: restore.archived });
        else if (restore?.note && o.notes.includes(restore.note)) this.selNote.set(restore.note);
      },
      error: (err) => { this.error.set(err?.error?.message ?? 'No se pudo leer openspec/ de este proyecto'); this.loading.set(false); },
    });
  }

  refresh(): void {
    this.load(true);
    if (this.query().trim().length >= MIN_QUERY) this.runSearch();
  }

  // ── vistas y selección ─────────────────────────────────────────────────────

  async selectView(v: View): Promise<void> {
    if (v !== this.view() && !(await this.editState.confirmLeave())) return;
    this.view.set(v);
    this.syncUrl();
  }

  async openSpec(capability: string, opts: { line?: number; tab?: SpecTab; from?: string } = {}): Promise<boolean> {
    if (this.selSpec() !== capability && !(await this.editState.confirmLeave())) return false;
    this.selFrom.set(opts.from ?? '');
    this.selChange.set(null); this.selNote.set(null);
    this.focusLine.set(opts.line ?? null);
    this.startTab.set(opts.tab ?? 'spec');
    this.selSpec.set(capability);
    this.syncUrl();
    return true;
  }

  async openChange(id: string, archived: boolean, opts: { capability?: string | null; path?: string | null; line?: number | null; from?: string } = {}): Promise<boolean> {
    if (this.selChange()?.id !== id && !(await this.editState.confirmLeave())) return false;
    this.selFrom.set(opts.from ?? '');
    this.selSpec.set(null); this.selNote.set(null);
    this.focusCapability.set(opts.capability ?? null);
    this.focusPath.set(opts.path ?? null);
    this.focusLine.set(opts.line ?? null);
    this.selChange.set({ id, archived });
    this.syncUrl();
    return true;
  }

  /** Una nota suelta de Pendiente: se lee en el detalle, solo lectura. */
  async openNote(path: string): Promise<void> {
    if (this.selNote() !== path && !(await this.editState.confirmLeave())) return;
    this.selFrom.set('');
    this.selSpec.set(null); this.selChange.set(null);
    this.selNote.set(path);
    this.syncUrl();
  }

  onOpenSpec(r: OpenSpecRequest): void { this.openSpec(r.capability, { tab: r.tab, from: r.from }); }
  onOpenChange(r: OpenChangeRequest): void { this.openChange(r.id, r.archived, { path: r.path, from: r.from }); }
  onHistoryOpen(e: OpenChangeEvent): void { this.openChange(e.id, e.archived, { capability: e.capability }); }

  async closeDetail(): Promise<void> {
    if (!(await this.editState.confirmLeave())) return;
    this.selSpec.set(null); this.selChange.set(null); this.selNote.set(null);
    this.syncUrl();
  }

  /** Ancho del área del grafo (lienzo + panel), para los límites del panel. */
  private graphArea(): number { return this.graphWrap()?.nativeElement.clientWidth ?? 0; }

  togglePanelExpanded(): void {
    this.panel.update(p => ({ ...p, expanded: !p.expanded }));
  }

  startPanelDrag(event: PointerEvent, drawer: HTMLElement): void {
    if (event.button !== 0 || this.panel().expanded) return;
    this.panelDrag = { pointerId: event.pointerId, x: event.clientX, start: drawer.getBoundingClientRect().width };
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  movePanelDrag(event: PointerEvent): void {
    const d = this.panelDrag;
    if (!d || event.pointerId !== d.pointerId) return;
    const width = widthFromDrag(d.start, event.clientX - d.x, this.graphArea());
    this.panel.update(p => ({ ...p, width }));
  }

  endPanelDrag(event: PointerEvent): void {
    if (this.panelDrag?.pointerId !== event.pointerId) return;
    (event.currentTarget as HTMLElement).releasePointerCapture?.(event.pointerId);
    this.panelDrag = null;
  }

  /** Teclado sobre el asa: ←/→ ajustan el ancho, `Home`/`End` el mínimo y el máximo. */
  onPanelGripKey(event: KeyboardEvent, drawer: HTMLElement): void {
    const width = widthFromKey(this.panel().width ?? drawer.getBoundingClientRect().width, event.key, this.graphArea());
    if (width === null) return;
    event.preventDefault();
    this.panel.update(p => ({ ...p, width }));
  }

  /** Con la ventana más pequeña, el panel guardado se recorta para que quede lienzo. */
  @HostListener('window:resize')
  onWindowResize(): void {
    const width = this.panel().width, area = this.graphArea();
    if (width !== null && area > 0 && clampPanelWidth(width, area) !== width) this.panel.update(p => ({ ...p, width: clampPanelWidth(width, area) }));
  }

  setGraphFilters(f: GraphFilters): void {
    this.graphPrefs.set({ limit: f.limit, showActive: f.showActive, showArchived: f.showArchived, hideUnlinked: f.hideUnlinked });
    this.graphText.set(f.text);
    this.graphFocus.set(f.focus);
  }

  /** Clic en un nodo del grafo: se abre en el detalle (panel lateral). */
  onGraphNode(n: GNode): void {
    if (n.kind === 'spec') {
      if (this.overview()?.specs.some(s => s.capability === n.id)) this.openSpec(n.id);
      else this.notice.set(`«${n.id}» ya no tiene spec: solo existe en los cambios que la tocaron.`);
    } else {
      this.openChange(n.id, !!n.archived);
    }
  }

  /** Desde «Specs más cambiadas»: se abre la spec en la vista de specs. */
  async onStatsSpec(capability: string): Promise<void> {
    await this.selectView('specs');
    if (this.view() === 'specs') await this.openSpec(capability);
  }

  focusGraphOnSelected(): void {
    const k = this.selectedKey();
    if (k) this.graphFocus.set(k);
  }

  /** Lleva a una sección de Pendiente (desde la franja de lecturas). */
  goSection(key: PendingSection): void {
    if (this.view() !== 'pending') this.selectView('pending');
    setTimeout(() => document.getElementById('sec-' + key)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }

  // ── búsqueda ───────────────────────────────────────────────────────────────

  onQueryInput(event: Event): void {
    const q = (event.target as HTMLInputElement).value;
    this.query.set(q);
    clearTimeout(this.searchTimer);
    if (q.trim().length < MIN_QUERY) { this.results.set(null); return; }
    this.searchTimer = setTimeout(() => this.runSearch(), 300);
  }

  private runSearch(): void {
    const q = this.query().trim(); const wd = this.workdir();
    this.searching.set(true);
    this.api.search(wd, q, 'all').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: async (r) => {
        if (q !== this.query().trim()) return;
        this.searching.set(false);
        // Los resultados ocupan el sitio del detalle: con texto sin guardar se pregunta antes
        if (!(await this.editState.confirmLeave())) { this.clearSearch(); return; }
        this.results.set(r.matches);
      },
      error: (err) => { this.error.set(err?.error?.message ?? 'La búsqueda falló'); this.searching.set(false); },
    });
  }

  clearSearch(): void {
    clearTimeout(this.searchTimer);
    this.query.set(''); this.results.set(null);
  }

  openMatch(m: SpecsSearchMatch): void {
    if (m.kind === 'spec') {
      if (m.path.endsWith('/spec.md')) this.openSpec(m.id, { line: m.line });
      else this.openSpec(m.id, { tab: 'tareas' });
    } else {
      const rel = m.path.slice(m.path.indexOf(m.id + '/') + m.id.length + 1);
      this.openChange(m.id, m.kind === 'archive', { path: rel, line: m.line });
    }
    this.results.set(null);
  }

  /** Archivar o restaurar una spec desde su fila (restaurar = implementada). */
  quickStatus(spec: OverviewSpec): void {
    this.setSpecStatus(spec, spec.status === 'archived' ? 'implemented' : 'archived');
  }

  /** Cambia el estado de una spec (desde su fila o desde su menú contextual); con texto sin guardar de esa spec, avisa y no lo hace. */
  setSpecStatus(spec: OverviewSpec, status: SpecStatus): void {
    if (this.editState.dirty() && this.selSpec() === spec.capability) {
      this.notice.set(`«${spec.capability}» tiene texto sin guardar: guárdalo o ciérralo antes de cambiar su estado.`);
      return;
    }
    this.notice.set(null);
    this.api.setStatus(this.workdir(), spec.capability, status).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.refresh(),
      error: (err) => this.notice.set(err?.error?.message ?? 'No se pudo cambiar el estado'),
    });
  }

  // ── menú contextual ────────────────────────────────────────────────────────

  /** Abre la spec y, si se pudo, pide editarla. */
  async editSpec(capability: string): Promise<void> {
    if (await this.openSpec(capability)) this.pendingEdit.set(`spec:${capability}`);
  }

  /** Abre un cambio activo en su propuesta y pide editarla. */
  async editChange(id: string): Promise<void> {
    if (await this.openChange(id, false, { path: 'proposal.md' })) this.pendingEdit.set(`change:${id}`);
  }

  /** Lleva al grafo enfocado en un nodo (`s:<capacidad>` / `c:<id>`). */
  async focusInGraph(key: string): Promise<void> {
    await this.selectView('graph');
    if (this.view() === 'graph') this.graphFocus.set(key);
  }

  onSpecMenu({ capability, request }: SpecMenuRequest): void {
    const spec = this.overview()?.specs.find(s => s.capability === capability);
    if (!spec) return;
    request.show(specRowMenu({
      spec, path: `${this.specsDir()}/${capability}/spec.md`, statusEditable: this.statusEditable(), hasChanges: this.hasChanges(), isGitRepo: this.isGitRepo(),
      open: () => void this.openSpec(capability), edit: () => void this.editSpec(capability), setStatus: (status) => this.setSpecStatus(spec, status),
      copy: (text, what) => void this.menu.copy(text, what), showHistory: (path) => this.historyPath.set(path), focusInGraph: () => void this.focusInGraph(specKey(capability)),
    }));
  }

  onChangeMenu({ id, archived, request }: ChangeMenuRequest): void {
    const known = this.overview()?.changes.find(c => c.id === id && c.archived === archived) ?? this.overview()?.changes.find(c => c.id === id);
    if (!known) return;
    const isArchived = known.archived;
    request.show(changeRowMenu({
      id, archived: isArchived, path: `${this.changesDir()}${isArchived ? '/archive' : ''}/${id}`, isGitRepo: this.isGitRepo(),
      open: () => void this.openChange(id, isArchived), edit: () => void this.editChange(id),
      copy: (text, what) => void this.menu.copy(text, what), showHistory: (path) => this.historyPath.set(path), focusInGraph: () => void this.focusInGraph(changeKey(id)),
    }));
  }

  onGraphNodeMenu({ node, request }: { node: GNode; request: ContextMenuRequest }): void {
    request.show(graphNodeMenu({
      kind: node.kind, id: node.id, openable: node.kind === 'change' || !!this.overview()?.specs.some(s => s.capability === node.id),
      open: () => this.onGraphNode(node), focus: () => this.graphFocus.set(node.key),
      copy: (text, what) => void this.menu.copy(text, what),
    }));
  }

  onImportChangesClosed(changed: boolean): void { this.importChangesOpen.set(false); if (changed) this.refresh(); }
  onBulkClosed(changed: boolean): void { this.bulkOpen.set(false); if (changed) this.refresh(); }

  onImportSpecClosed(name: string | null): void {
    this.importSpecOpen.set(false);
    if (!name) return;
    this.refresh();
    void this.openSpec(name, { tab: 'spec' });
  }

  onNewSpecClosed(name: string | null): void {
    this.newSpecOpen.set(false);
    if (!name) return;
    this.refresh();
    void this.openSpec(name, { tab: 'spec' });
  }

  /** Con texto sin guardar, recargar o cerrar la pestaña pregunta antes. */
  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(e: BeforeUnloadEvent): void {
    if (this.editState.dirty()) { e.preventDefault(); e.returnValue = ''; }
  }

  /** `/` enfoca la búsqueda (salvo que ya estés escribiendo en algo). */
  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    const t = e.target as HTMLElement | null;
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName ?? '') || t?.isContentEditable) return;
    e.preventDefault();
    this.searchInput()?.nativeElement.focus();
  }

  private syncUrl(): void {
    const sel = this.selChange();
    void this.router.navigate([], {
      relativeTo: this.route, replaceUrl: true,
      queryParams: { view: this.view(), spec: this.selSpec(), change: sel?.id ?? null, archived: sel ? String(sel.archived) : null, note: this.selNote() },
      queryParamsHandling: 'merge',
    });
  }

  viewLabel(v: View): string {
    return { pending: 'Pendiente', specs: 'Specs', changes: 'Cambios', graph: 'Grafo', stats: 'Estadísticas' }[v];
  }
}
