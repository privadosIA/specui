import { OverviewChange, OverviewSpec, SpecStatus } from '../models';

// ── Cambios por meses ────────────────────────────────────────────────────────

export interface ChangeMonth { key: string; label: string; open: boolean; changes: OverviewChange[] }

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * El archivo como línea de tiempo: un grupo por mes, el más reciente primero;
 * se abren el mes actual y el anterior, el resto queda plegado. Los cambios sin
 * fecha van al final ("Sin fecha"). Nada se oculta: plegado no es filtrado.
 */
export function groupChangesByMonth(changes: OverviewChange[], today = new Date()): ChangeMonth[] {
  const current = monthKey(today);
  const prev = monthKey(new Date(today.getFullYear(), today.getMonth() - 1, 1));
  const by = new Map<string, OverviewChange[]>();
  for (const c of changes) {
    const key = c.date && /^\d{4}-\d{2}/.test(c.date) ? c.date.slice(0, 7) : 'sin-fecha';
    (by.get(key) ?? by.set(key, []).get(key)!).push(c);
  }
  const keys = [...by.keys()].sort((a, b) => (a === 'sin-fecha' ? 1 : b === 'sin-fecha' ? -1 : b.localeCompare(a)));
  return keys.map(key => {
    const [y, m] = key.split('-');
    const rows = by.get(key)!.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.id.localeCompare(a.id));
    return {
      key,
      label: key === 'sin-fecha' ? 'Sin fecha' : `${MONTHS[Number(m) - 1]} ${y}`,
      open: key === current || key === prev || key === 'sin-fecha',
      changes: rows,
    };
  });
}

// ── Specs: orden, estado y filtro ────────────────────────────────────────────

export type SpecSort = 'name' | 'recent' | 'most';

/** Fecha del cambio más reciente que tocó la spec (`''` si ninguno o sin fecha). */
export function lastChangeDate(spec: OverviewSpec, changesById: Map<string, OverviewChange>): string {
  return spec.changeIds.map(id => changesById.get(id)?.date ?? '').sort().pop() ?? '';
}

export function sortSpecs(specs: OverviewSpec[], changes: OverviewChange[], mode: SpecSort): OverviewSpec[] {
  const byId = new Map(changes.map(c => [c.id, c]));
  const list = [...specs];
  if (mode === 'recent') {
    return list.sort((a, b) => lastChangeDate(b, byId).localeCompare(lastChangeDate(a, byId)) || a.capability.localeCompare(b.capability));
  }
  if (mode === 'most') {
    return list.sort((a, b) => b.changeIds.length - a.changeIds.length || a.capability.localeCompare(b.capability));
  }
  return list.sort((a, b) => a.capability.localeCompare(b.capability));
}

export interface StatusGroup { status: SpecStatus | 'none'; label: string; specs: OverviewSpec[]; collapsed: boolean }

const STATUS_ORDER: (SpecStatus | 'none')[] = ['in-progress', 'proposed', 'none', 'implemented', 'archived'];
const STATUS_LABEL: Record<SpecStatus | 'none', string> = {
  'in-progress': 'En curso', proposed: 'Propuestas', none: 'Sin estado', implemented: 'Implementadas', archived: 'Archivadas',
};

/** Proyectos de líneas de estado: agrupadas por estado; implementadas y archivadas, plegadas. */
export function groupSpecsByStatus(specs: OverviewSpec[]): StatusGroup[] {
  return STATUS_ORDER
    .map(status => ({
      status, label: STATUS_LABEL[status],
      specs: specs.filter(s => (s.status ?? 'none') === status),
      collapsed: status === 'implemented' || status === 'archived',
    }))
    .filter(g => g.specs.length > 0);
}

export function statusLabel(status: SpecStatus | 'none'): string {
  return STATUS_LABEL[status];
}

/** Tono visual de un estado (los tonos son los de `_tokens.scss`). */
export function statusTone(status: SpecStatus | 'none'): 'ok' | 'warn' | 'accent' | 'muted' {
  switch (status) {
    case 'implemented': return 'ok';
    case 'in-progress': return 'warn';
    case 'proposed': return 'accent';
    default: return 'muted';
  }
}

/** Filtro de texto de cada vista: nombre, título y propósito, sin distinguir mayúsculas. */
export function matchesText(filter: string, ...fields: (string | undefined)[]): boolean {
  const f = filter.trim().toLowerCase();
  return !f || fields.some(x => (x ?? '').toLowerCase().includes(f));
}

/** "hace 3 d" — compacto, para `updatedAt`. */
export function relativeTime(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - ms) / 1000));
  if (s < 60) return 'ahora';
  const m = Math.floor(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `hace ${d} d`;
  const mo = Math.floor(d / 30);
  return mo < 12 ? `hace ${mo} mes${mo === 1 ? '' : 'es'}` : `hace ${Math.floor(mo / 12)} a`;
}
