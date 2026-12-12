import { OverviewChange, OverviewSpec, SpecsOverview } from '../models';

/** "Mis" tareas pendientes de una spec o de un cambio. */
export interface PendingMine { kind: 'spec' | 'change'; id: string; label: string; archived?: boolean; count: number }

export interface PendingActive { change: OverviewChange; readyToArchive: boolean }

export interface Pending {
  /** 1. Casillas `@yo` sin marcar, donde estén. */
  forYou: PendingMine[];
  /** 2. Cambios activos (los que tienen todas las tareas hechas, "lista para archivar"). */
  active: PendingActive[];
  /** 3. Specs con línea de estado: `in-progress` primero, luego `proposed`. */
  specsInProgress: OverviewSpec[];
  /** 4. Cambios ARCHIVADOS con tareas sin marcar, el más reciente primero. */
  loose: OverviewChange[];
  /** 5. Specs cuyo Purpose es el relleno del archivado, o sin estado en un proyecto de líneas de estado. */
  unsorted: OverviewSpec[];
  /** 6. Ficheros sueltos bajo `changes/`. */
  notes: string[];
  /** Totales de las secciones 1–4 para la franja de arriba. */
  totals: { forYou: number; active: number; specs: number; loose: number };
  /** Las secciones 1–4 vacías ("Nada pendiente"). Las de "ordenar" y notas no cuentan como pendiente. */
  nothingPending: boolean;
}

/**
 * Vista por defecto de la pantalla: qué está abierto y qué se espera de ti.
 * Función pura sobre el resumen (sin cuerpos de fichero). Cada sección
 * vacía queda vacía; la UI la oculta.
 */
export function computePending(o: SpecsOverview): Pending {
  const forYou: PendingMine[] = [];
  for (const s of o.specs) {
    const open = (s.tasks?.mine ?? 0) - (s.tasks?.mineDone ?? 0);
    if (open > 0) forYou.push({ kind: 'spec', id: s.capability, label: s.capability, count: open });
  }
  for (const c of o.changes) {
    const open = c.tasks.mine - c.tasks.mineDone;
    if (open > 0) forYou.push({ kind: 'change', id: c.id, label: c.name, archived: c.archived, count: open });
  }

  const active = o.changes.filter(c => !c.archived).map(change => ({
    change,
    readyToArchive: change.tasks.total > 0 && change.tasks.done === change.tasks.total,
  }));

  const rank = (s: OverviewSpec) => (s.status === 'in-progress' ? 0 : 1);
  const specsInProgress = o.specs
    .filter(s => s.status === 'in-progress' || s.status === 'proposed')
    .sort((a, b) => rank(a) - rank(b) || a.capability.localeCompare(b.capability));

  const loose = o.changes
    .filter(c => c.archived && c.tasks.total > c.tasks.done)
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.id.localeCompare(a.id));

  // Sin estado solo es "por ordenar" en un proyecto que usa líneas de estado y no el flujo de cambios:
  // en uno con flujo de cambios, todo lo que hay bajo specs/ es, por definición, lo construido.
  const statusLineProject = o.layout.hasStatusLines && !o.layout.hasChanges;
  const unsorted = o.specs.filter(s => s.purposeIsPlaceholder || (statusLineProject && s.status === undefined));

  const totals = {
    forYou: forYou.reduce((n, x) => n + x.count, 0),
    active: active.length,
    specs: specsInProgress.length,
    loose: loose.length,
  };
  return {
    forYou, active, specsInProgress, loose, unsorted, notes: o.notes, totals,
    nothingPending: totals.forYou + totals.active + totals.specs + totals.loose === 0,
  };
}
