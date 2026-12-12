// Pestañas del detalle de un cambio (funciones puras: se prueban sin cargar `marked`).
import type { OverviewDelta } from '../models';

export interface ChangeTab { path: string; label: string }

/** Pestaña de un fichero del cambio: Proposal, Design, Tasks, `Δ <capacidad>` por cada delta, y el resto. */
export function tabFor(path: string): ChangeTab {
  if (path === 'proposal.md') return { path, label: 'Proposal' };
  if (path === 'design.md') return { path, label: 'Design' };
  if (path === 'tasks.md') return { path, label: 'Tasks' };
  const delta = /^specs\/([^/]+)\/spec\.md$/.exec(path);
  if (delta) return { path, label: `Δ ${delta[1]}` };
  return { path, label: path };
}

/** Qué pestaña abrir: el fichero pedido, el delta de la capacidad pedida, o la primera. */
export function pickTab(paths: string[], focusPath: string | null, focusCapability: string | null): string | null {
  if (focusPath && paths.includes(focusPath)) return focusPath;
  if (focusCapability && paths.includes(`specs/${focusCapability}/spec.md`)) return `specs/${focusCapability}/spec.md`;
  return paths[0] ?? null;
}

// ── Pestañas agrupadas: una sola fila, sin importar cuántos deltas haya ──

export type TabGroupId = 'proposal' | 'design' | 'tasks' | 'specs' | 'other';

/** Una pestaña de la fila: los tres artefactos fijos, `Specs (N)` con todos los deltas y `Otros (N)` con el resto. */
export interface ChangeTabGroup { id: TabGroupId; label: string; paths: string[] }

const DELTA_RE = /^specs\/([^/]+)\/spec\.md$/;

/** A qué pestaña de la fila pertenece un fichero. */
export function groupOf(path: string): TabGroupId {
  if (path === 'proposal.md') return 'proposal';
  if (path === 'design.md') return 'design';
  if (path === 'tasks.md') return 'tasks';
  return DELTA_RE.test(path) ? 'specs' : 'other';
}

/**
 * Las pestañas de un cambio en este orden —Proposal, Design, Tasks, Specs (N), Otros (N)—, omitiendo las que no tienen ficheros.
 * Dentro de `specs` y `other` se conserva el orden de `paths`.
 */
export function changeTabGroups(paths: string[]): ChangeTabGroup[] {
  const by: Record<TabGroupId, string[]> = { proposal: [], design: [], tasks: [], specs: [], other: [] };
  for (const p of paths) by[groupOf(p)].push(p);
  const label = (id: TabGroupId, n: number) => ({ proposal: 'Proposal', design: 'Design', tasks: 'Tasks', specs: `Specs (${n})`, other: `Otros (${n})` })[id];
  return (['proposal', 'design', 'tasks', 'specs', 'other'] as TabGroupId[])
    .filter(id => by[id].length > 0)
    .map(id => ({ id, label: label(id, by[id].length), paths: by[id] }));
}

/** El nombre de un elemento de la lista lateral: la capacidad de un delta o la ruta del fichero. */
export function itemLabel(path: string): string {
  return DELTA_RE.exec(path)?.[1] ?? path;
}

/** Qué hace un delta, en corto (`+2 ~1 −0 ↻0` sin los ceros) y con palabras para el `title`. */
export function deltaSummary(d: OverviewDelta | undefined): { short: string; title: string } {
  if (!d) return { short: '', title: '' };
  const parts: { sym: string; n: number; one: string; many: string }[] = [
    { sym: '+', n: d.added, one: 'añadido', many: 'añadidos' },
    { sym: '~', n: d.modified, one: 'modificado', many: 'modificados' },
    { sym: '−', n: d.removed, one: 'quitado', many: 'quitados' },
    { sym: '↻', n: d.renamed, one: 'renombrado', many: 'renombrados' },
  ].filter(x => x.n > 0);
  if (parts.length === 0) return { short: '—', title: 'Sin requisitos en este delta' };
  return { short: parts.map(x => `${x.sym}${x.n}`).join(' '), title: parts.map(x => `${x.n} ${x.n === 1 ? x.one : x.many}`).join(', ') };
}

/** El delta de una capacidad dentro de los de un cambio. */
export function deltaOf(deltas: OverviewDelta[], path: string): OverviewDelta | undefined {
  const cap = DELTA_RE.exec(path)?.[1];
  return cap ? deltas.find(d => d.capability === cap) : undefined;
}
