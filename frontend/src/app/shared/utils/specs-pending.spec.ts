import { OverviewChange, OverviewSpec, SpecsOverview, TaskSummary } from '../models';
import { computePending } from './specs-pending';

const T = (total = 0, done = 0, mine = 0, mineDone = 0): TaskSummary => ({ total, done, mine, mineDone });
const spec = (capability: string, p: Partial<OverviewSpec> = {}): OverviewSpec =>
  ({ capability, purpose: 'x', purposeIsPlaceholder: false, requirements: 1, updatedAt: 0, changeIds: [], ...p });
const change = (id: string, p: Partial<OverviewChange> = {}): OverviewChange =>
  ({ id, name: id, archived: true, files: [], deltas: [], tasks: T(), ...p });

describe('computePending — como un proyecto real (flujo de cambios, todo archivado)', () => {
  const o: SpecsOverview = {
    layout: { hasChanges: true, hasStatusLines: false }, dirs: { specsDir: 'openspec/specs', changesDir: 'openspec/changes' },
    specs: [spec('a'), spec('b', { purposeIsPlaceholder: true }), spec('c', { purposeIsPlaceholder: true })],
    changes: [
      change('2026-10-01-x', { date: '2026-10-01', tasks: T(3, 3) }),
      change('2026-10-02-y', { date: '2026-10-02', tasks: T(3, 1) }),
      change('2026-11-05-z', { date: '2026-11-05', tasks: T(2, 0) }),
    ],
    notes: ['openspec/changes/README-a.md', 'openspec/changes/README-b.md'],
  };
  const p = computePending(o);

  it('sin cambios en curso; cabos sueltos = archivados con tareas sin marcar, el más reciente primero', () => {
    expect(p.active).toEqual([]);
    expect(p.loose.map(c => c.id)).toEqual(['2026-11-05-z', '2026-10-02-y']);
  });
  it('por ordenar = specs con el Purpose de relleno (sin estado NO cuenta: hay flujo de cambios)', () => {
    expect(p.unsorted.map(s => s.capability)).toEqual(['b', 'c']);
  });
  it('notas y totales', () => {
    expect(p.notes).toHaveLength(2);
    expect(p.totals).toEqual({ forYou: 0, active: 0, specs: 0, loose: 2 });
    expect(p.nothingPending).toBe(false);
  });
});

describe('computePending — líneas de estado, sin cambios', () => {
  const o: SpecsOverview = {
    layout: { hasChanges: false, hasStatusLines: true }, dirs: { specsDir: 'openspec/specs', changesDir: 'openspec/changes' },
    specs: [
      spec('hecha', { status: 'implemented' }),
      spec('propuesta-b', { status: 'proposed' }),
      spec('en-curso', { status: 'in-progress' }),
      spec('propuesta-a', { status: 'proposed' }),
      spec('sin-estado'),
      spec('archivada', { status: 'archived' }),
    ],
    changes: [], notes: [],
  };
  const p = computePending(o);

  it('specs en curso primero, luego propuestas (por nombre)', () => {
    expect(p.specsInProgress.map(s => s.capability)).toEqual(['en-curso', 'propuesta-a', 'propuesta-b']);
  });
  it('por ordenar = las que no tienen estado', () => {
    expect(p.unsorted.map(s => s.capability)).toEqual(['sin-estado']);
  });
  it('no hay cabos sueltos ni cambios', () => {
    expect(p.loose).toEqual([]);
    expect(p.totals).toEqual({ forYou: 0, active: 0, specs: 3, loose: 0 });
  });
});

describe('computePending — para ti y cambios en curso', () => {
  const o: SpecsOverview = {
    layout: { hasChanges: true, hasStatusLines: false }, dirs: { specsDir: 'openspec/specs', changesDir: 'openspec/changes' },
    specs: [spec('lateral', { tasks: T(4, 1, 3, 1) }), spec('sin-mias', { tasks: T(2, 0, 0, 0) })],
    changes: [
      change('activo-lista', { archived: false, tasks: T(3, 3, 1, 1) }),
      change('activo-abierto', { archived: false, tasks: T(3, 1, 2, 0) }),
      change('activo-sin-tareas', { archived: false, tasks: T(0, 0) }),
      change('archivado-mio', { archived: true, tasks: T(2, 2, 1, 0) }),
    ],
    notes: [],
  };
  const p = computePending(o);

  it('"Para ti": casillas @yo sin marcar donde estén (specs, activos y archivados)', () => {
    expect(p.forYou).toEqual([
      { kind: 'spec', id: 'lateral', label: 'lateral', count: 2 },
      { kind: 'change', id: 'activo-abierto', label: 'activo-abierto', archived: false, count: 2 },
      { kind: 'change', id: 'archivado-mio', label: 'archivado-mio', archived: true, count: 1 },
    ]);
    expect(p.totals.forYou).toBe(5);
  });
  it('un cambio activo con todas las tareas hechas se marca "lista para archivar"; sin tareas, no', () => {
    expect(p.active.map(a => [a.change.id, a.readyToArchive])).toEqual([
      ['activo-lista', true], ['activo-abierto', false], ['activo-sin-tareas', false],
    ]);
  });
});

describe('computePending — nada pendiente', () => {
  it('un proyecto al día lo dice, aunque queden cosas por ordenar o notas', () => {
    const p = computePending({
      layout: { hasChanges: true, hasStatusLines: false }, dirs: { specsDir: 'openspec/specs', changesDir: 'openspec/changes' },
      specs: [spec('a', { purposeIsPlaceholder: true })],
      changes: [change('c', { tasks: T(2, 2) })],
      notes: ['openspec/changes/README.md'],
    });
    expect(p.nothingPending).toBe(true);
    expect(p.unsorted).toHaveLength(1);
  });
  it('un proyecto vacío', () => {
    const p = computePending({ layout: { hasChanges: false, hasStatusLines: false }, dirs: { specsDir: 'openspec/specs', changesDir: 'openspec/changes' }, specs: [], changes: [], notes: [] });
    expect(p.nothingPending).toBe(true);
    expect(p.totals).toEqual({ forYou: 0, active: 0, specs: 0, loose: 0 });
  });
});
