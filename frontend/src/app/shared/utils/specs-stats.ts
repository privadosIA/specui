import { OverviewChange, SpecStatus, SpecsOverview } from '../models';

/** Qué cambios cuentan en el reparto de operaciones. */
export type StatsScope = 'all' | 'active' | 'archived';

export interface MonthActivity { key: string; label: string; active: number; archived: number }
export interface OperationTotals { added: number; modified: number; renamed: number; removed: number }
export interface TopSpec { capability: string; changes: number }
export interface StatusCount { status: SpecStatus | 'none'; count: number }

export interface SpecsStats {
  totals: {
    specs: number;
    requirements: number;
    activeChanges: number;
    archivedChanges: number;
    tasksDone: number;
    tasksTotal: number;
    /** Tareas `@yo` sin marcar, en cualquier sitio. */
    minePending: number;
  };
  /** Del mes del primer cambio con fecha al actual, sin saltarse ninguno (los meses sin cambios salen con 0). */
  months: MonthActivity[];
  /** Cambios sin fecha: cuentan en los totales pero no caben en la línea de tiempo. */
  undated: number;
  operations: OperationTotals;
  topSpecs: TopSpec[];
  /** Solo en proyectos con líneas de estado. */
  statuses: StatusCount[] | null;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const TOP_SPECS = 10;

const monthKey = (year: number, monthIndex: number): string => `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
const monthLabel = (key: string): string => { const [y, m] = key.split('-'); return `${MONTHS[Number(m) - 1]} ${y}`; };

/** `YYYY-MM` del cambio, o null si no tiene una fecha reconocible. */
function changeMonth(c: OverviewChange): string | null {
  return c.date && /^\d{4}-\d{2}/.test(c.date) ? c.date.slice(0, 7) : null;
}

/** Los meses de `from` a `to` (ambos `YYYY-MM`) incluidos. */
function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(monthKey(y, m - 1));
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

/**
 * Las cifras de la vista de estadísticas, calculadas solo con el resumen del proyecto (nada de ficheros ni de
 * endpoints nuevos). Pura. `scope` solo afecta al reparto de operaciones de los deltas.
 */
export function computeStats(o: SpecsOverview, scope: StatsScope = 'all', today = new Date()): SpecsStats {
  const active = o.changes.filter(c => !c.archived);
  const archived = o.changes.filter(c => c.archived);

  // Tareas: las de los cambios y las laterales de las specs (cada fichero cuenta una vez)
  const taskSources = [...o.changes.map(c => c.tasks), ...o.specs.map(s => s.tasks).filter((t): t is NonNullable<typeof t> => !!t)];
  const totals = {
    specs: o.specs.length,
    requirements: o.specs.reduce((n, s) => n + s.requirements, 0),
    activeChanges: active.length,
    archivedChanges: archived.length,
    tasksDone: taskSources.reduce((n, t) => n + t.done, 0),
    tasksTotal: taskSources.reduce((n, t) => n + t.total, 0),
    minePending: taskSources.reduce((n, t) => n + (t.mine - t.mineDone), 0),
  };

  // Línea de tiempo
  const dated = o.changes.map(c => ({ c, key: changeMonth(c) }));
  const keys = dated.map(d => d.key).filter((k): k is string => !!k).sort();
  const nowKey = monthKey(today.getFullYear(), today.getMonth());
  const first = keys[0];
  const last = keys[keys.length - 1];
  // Hasta el mes actual (o hasta el último cambio, si es posterior: fechas en el futuro no se esconden)
  const months: MonthActivity[] = first
    ? monthRange(first, last > nowKey ? last : nowKey).map(key => ({ key, label: monthLabel(key), active: 0, archived: 0 }))
    : [];
  const byKey = new Map(months.map(m => [m.key, m]));
  for (const { c, key } of dated) {
    const m = key ? byKey.get(key) : undefined;
    if (m) { if (c.archived) m.archived++; else m.active++; }
  }

  // Operaciones
  const inScope = o.changes.filter(c => scope === 'all' || (scope === 'active' ? !c.archived : c.archived));
  const operations: OperationTotals = { added: 0, modified: 0, renamed: 0, removed: 0 };
  for (const c of inScope) for (const d of c.deltas) {
    operations.added += d.added; operations.modified += d.modified; operations.renamed += d.renamed; operations.removed += d.removed;
  }

  const topSpecs = o.specs
    .filter(s => s.changeIds.length > 0)
    .map(s => ({ capability: s.capability, changes: s.changeIds.length }))
    .sort((a, b) => b.changes - a.changes || a.capability.localeCompare(b.capability))
    .slice(0, TOP_SPECS);

  let statuses: StatusCount[] | null = null;
  if (o.layout.hasStatusLines) {
    const order: (SpecStatus | 'none')[] = ['in-progress', 'proposed', 'implemented', 'archived', 'none'];
    statuses = order.map(status => ({ status, count: o.specs.filter(s => (s.status ?? 'none') === status).length })).filter(x => x.count > 0);
  }

  return { totals, months, undated: dated.filter(d => !d.key).length, operations, topSpecs, statuses };
}

/** Porcentaje entero de `done` sobre `total` (0 si no hay nada). */
export function percent(done: number, total: number): number {
  return total === 0 ? 0 : Math.round((done / total) * 100);
}
