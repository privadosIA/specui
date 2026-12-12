import { OverviewChange, OverviewSpec, SpecStatus, SpecsOverview, TaskSummary } from '../models';

/**
 * El grafo de specs y cambios : dos columnas — los cambios a la izquierda, las specs a la derecha — y una flecha de cada
 * cambio a cada spec que toca (con lo que le hizo: +añadido ~modificado −quitado). Todo puro: filtrar, colocar y vecindarios.
 */

export const NODE_W = 250;
export const NODE_H = 54;
export const ROW_GAP = 14;
export const COLUMN_GAP = 300;

export type GraphLimit = number; // 0 = todos (el combo ofrece 20, 40, 100 y todos)

export interface GraphFilters {
  text: string;
  /** Cuántos cambios (los más recientes, los activos primero); 0 = todos. Con un nodo enfocado no se aplica. */
  limit: GraphLimit;
  showActive: boolean;
  showArchived: boolean;
  /** Ocultar las specs que ningún cambio visible toca (si no, salen aparte, al final de su columna). */
  hideUnlinked: boolean;
  /** `s:<capacidad>` o `c:<id>`: solo ese nodo y sus vecinos. */
  focus: string | null;
}

export const DEFAULT_FILTERS: GraphFilters = { text: '', limit: 20, showActive: true, showArchived: true, hideUnlinked: true, focus: null };

export type Effect = 'added' | 'modified' | 'removed' | 'renamed';

export interface GNode {
  key: string;
  kind: 'spec' | 'change';
  id: string;
  label: string;
  sub: string;
  status?: SpecStatus;
  archived?: boolean;
  tasks?: TaskSummary;
  x: number;
  y: number;
}

export interface GEdge {
  key: string;
  source: string;
  target: string;
  added: number; modified: number; removed: number; renamed: number;
  /** Lo que más hizo ese cambio a esa spec: da el color de la flecha */
  effect: Effect;
}

export interface SpecsGraph {
  nodes: GNode[];
  edges: GEdge[];
  totals: { changes: number; specs: number; edges: number; changesHidden: number; specsHidden: number };
}

export const specKey = (capability: string): string => `s:${capability}`;
export const changeKey = (id: string): string => `c:${id}`;

export function dominantEffect(d: { added: number; modified: number; removed: number; renamed: number }): Effect {
  const order: Effect[] = ['added', 'modified', 'removed', 'renamed'];
  return order.reduce((best, e) => (d[e] > d[best] ? e : best), 'added' as Effect);
}

/** `+3 ~1 −0` (y ↻N si hay renombrados) */
export function effectText(d: { added: number; modified: number; removed: number; renamed: number }): string {
  return `+${d.added} ~${d.modified} −${d.removed}${d.renamed ? ` ↻${d.renamed}` : ''}`;
}

/** Más recientes primero; los activos (sin fecha de archivo) antes que los archivados. */
function byRecent(a: OverviewChange, b: OverviewChange): number {
  if (a.archived !== b.archived) return a.archived ? 1 : -1;
  return (b.date ?? '').localeCompare(a.date ?? '') || a.name.localeCompare(b.name);
}

const norm = (s: string) => s.toLowerCase();

export function buildSpecsGraph(o: SpecsOverview, f: GraphFilters): SpecsGraph {
  const specsByCap = new Map(o.specs.map(s => [s.capability, s]));
  const text = norm(f.text.trim());

  let pool = o.changes.filter(c => (c.archived ? f.showArchived : f.showActive)).sort(byRecent);
  if (text) {
    pool = pool.filter(c => norm(c.name).includes(text) || norm(c.title ?? '').includes(text) || c.deltas.some(d => norm(d.capability).includes(text)));
  }

  let visible: OverviewChange[];
  const focusSpecs = new Set<string>();
  if (f.focus) {
    const [kind, id] = [f.focus.slice(0, 1), f.focus.slice(2)];
    if (kind === 's') {
      visible = o.changes.filter(c => c.deltas.some(d => d.capability === id) && (c.archived ? f.showArchived : f.showActive)).sort(byRecent);
      focusSpecs.add(id);
    } else {
      visible = o.changes.filter(c => c.id === id);
    }
  } else {
    visible = f.limit > 0 ? pool.slice(0, f.limit) : pool;
  }

  // Specs a mostrar: las que tocan los cambios visibles (y la enfocada); sin enfoque y sin ocultar las sueltas, también las que no tocan
  const specCaps = new Set<string>(focusSpecs);
  for (const c of visible) for (const d of c.deltas) specCaps.add(d.capability); // también las que ya no tienen spec (un cambio las tocó)
  if (!f.focus && !f.hideUnlinked) {
    for (const s of o.specs) if (!text || norm(s.capability).includes(text) || norm(s.purpose).includes(text)) specCaps.add(s.capability);
  }

  const edges: GEdge[] = [];
  for (const c of visible) {
    for (const d of c.deltas) {
      if (!specCaps.has(d.capability)) continue;
      edges.push({ key: `${changeKey(c.id)}>${specKey(d.capability)}`, source: changeKey(c.id), target: specKey(d.capability), added: d.added, modified: d.modified, removed: d.removed, renamed: d.renamed, effect: dominantEffect(d) });
    }
  }

  // ── orden: barycentro, para que las flechas se crucen poco ──
  const changeIds = visible.map(c => changeKey(c.id));
  const specIds = [...specCaps].sort().map(specKey);
  const neighbors = new Map<string, string[]>();
  for (const e of edges) {
    (neighbors.get(e.source) ?? neighbors.set(e.source, []).get(e.source)!).push(e.target);
    (neighbors.get(e.target) ?? neighbors.set(e.target, []).get(e.target)!).push(e.source);
  }
  let left = changeIds; // arranca por recencia
  let right = specIds;
  const order = (list: string[], other: string[]): string[] => {
    const pos = new Map(other.map((k, i) => [k, i]));
    const bary = (k: string): number => {
      const ns = (neighbors.get(k) ?? []).map(n => pos.get(n)).filter((p): p is number => p !== undefined);
      return ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : Number.POSITIVE_INFINITY; // sin vecinos: al final
    };
    const base = new Map(list.map((k, i) => [k, i]));
    return [...list].sort((a, b) => (bary(a) - bary(b)) || (base.get(a)! - base.get(b)!));
  };
  for (let i = 0; i < 4; i++) { right = order(right, left); left = order(left, right); }

  // ── coordenadas: cada columna reparte el mismo alto total (las flechas no se vuelven verticales) ──
  const rows = Math.max(left.length, right.length, 1);
  const total = rows * (NODE_H + ROW_GAP);
  const place = (keys: string[], x: number): [string, number, number][] => keys.map((k, i) => [k, x, i * (total / keys.length)]);

  const changesByKey = new Map(visible.map(c => [changeKey(c.id), c]));
  const nodes: GNode[] = [];
  for (const [k, x, y] of place(left, 0)) {
    const c = changesByKey.get(k)!;
    nodes.push({ key: k, kind: 'change', id: c.id, label: c.name, sub: `${c.date ?? 'sin fecha'}${c.archived ? '' : ' · en curso'}`, archived: c.archived, tasks: c.tasks, x, y });
  }
  for (const [k, x, y] of place(right, NODE_W + COLUMN_GAP)) {
    const cap = k.slice(2);
    const s: OverviewSpec | undefined = specsByCap.get(cap);
    nodes.push({ key: k, kind: 'spec', id: cap, label: cap, sub: s ? `${s.requirements} req${s.changeIds.length ? ` · ${s.changeIds.length} cambios` : ''}` : 'sin spec (cambio pendiente de archivar)', status: s?.status, x, y });
  }

  return {
    nodes, edges,
    totals: { changes: left.length, specs: right.length, edges: edges.length, changesHidden: f.focus ? 0 : Math.max(0, pool.length - left.length), specsHidden: Math.max(0, o.specs.length - right.length) },
  };
}

/** Un nodo, sus vecinos directos y las flechas entre ellos (para resaltar al pasar el ratón). */
export function neighborhood(key: string, g: SpecsGraph): { nodes: Set<string>; edges: Set<string> } {
  const nodes = new Set<string>([key]);
  const edges = new Set<string>();
  for (const e of g.edges) {
    if (e.source === key || e.target === key) { nodes.add(e.source); nodes.add(e.target); edges.add(e.key); }
  }
  return { nodes, edges };
}

/** Meses con cambios (`YYYY-MM`, más reciente primero), para mostrar de qué periodo es lo visible. */
export function monthsOf(changes: OverviewChange[]): string[] {
  return [...new Set(changes.map(c => (c.date ?? '').slice(0, 7)).filter(Boolean))].sort().reverse();
}

/** Lo que se recuerda de los filtros entre visitas: el texto y el enfoque son de la sesión. */
export type GraphPrefs = Pick<GraphFilters, 'limit' | 'showActive' | 'showArchived' | 'hideUnlinked'>;

export const DEFAULT_GRAPH_PREFS: GraphPrefs = {
  limit: DEFAULT_FILTERS.limit, showActive: DEFAULT_FILTERS.showActive, showArchived: DEFAULT_FILTERS.showArchived, hideUnlinked: DEFAULT_FILTERS.hideUnlinked,
};

/** `parse` de lo guardado: se queda con lo válido y rellena el resto con lo de por defecto. */
export function parseGraphPrefs(value: unknown): GraphPrefs | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const out: GraphPrefs = { ...DEFAULT_GRAPH_PREFS };
  if ([0, 20, 40, 100].includes(v['limit'] as number)) out.limit = v['limit'] as number;
  for (const k of ['showActive', 'showArchived', 'hideUnlinked'] as const) if (typeof v[k] === 'boolean') out[k] = v[k] as boolean;
  return out;
}
