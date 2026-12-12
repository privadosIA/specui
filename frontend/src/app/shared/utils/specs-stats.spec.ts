import { OverviewChange, OverviewSpec, SpecsOverview } from '../models';
import { computeStats, percent } from './specs-stats';

const spec = (capability: string, extra: Partial<OverviewSpec> = {}): OverviewSpec =>
  ({ capability, purpose: '', purposeIsPlaceholder: false, requirements: 2, updatedAt: 0, changeIds: [], ...extra } as OverviewSpec);
const change = (id: string, date: string | undefined, extra: Partial<OverviewChange> = {}): OverviewChange =>
  ({ id, name: id, archived: true, date, files: [], deltas: [], tasks: { total: 0, done: 0, mine: 0, mineDone: 0 }, ...extra });
const overview = (changes: OverviewChange[], specs: OverviewSpec[], layout = { hasChanges: true, hasStatusLines: false }): SpecsOverview =>
  ({ layout, dirs: { specsDir: 'openspec/specs', changesDir: 'openspec/changes' }, specs, changes, notes: [] });

const TODAY = new Date(2026, 11, 12); // 12-dic-2026

describe('computeStats', () => {
  const o = overview([
    change('a', '2026-09-03', { deltas: [{ capability: 'auth', added: 3, modified: 1, removed: 0, renamed: 0 }], tasks: { total: 4, done: 4, mine: 1, mineDone: 1 } }),
    change('b', '2026-12-01', { archived: false, deltas: [{ capability: 'auth', added: 0, modified: 2, removed: 1, renamed: 1 }], tasks: { total: 5, done: 2, mine: 2, mineDone: 0 } }),
    change('c', '2026-11-20', { deltas: [{ capability: 'chat', added: 5, modified: 0, removed: 0, renamed: 0 }] }),
    change('d', undefined),
  ], [
    spec('auth', { requirements: 4, changeIds: ['b', 'a'], tasks: { total: 2, done: 1, mine: 1, mineDone: 0 } }),
    spec('chat', { requirements: 3, changeIds: ['c'] }),
    spec('suelta'),
  ]);

  it('los totales coinciden con las listas de las otras vistas', () => {
    const t = computeStats(o, 'all', TODAY).totals;
    expect(t).toMatchObject({ specs: 3, requirements: 9, activeChanges: 1, archivedChanges: 3 });
  });

  it('las tareas suman las de los cambios y las laterales, con las tuyas pendientes', () => {
    const t = computeStats(o, 'all', TODAY).totals;
    expect(t.tasksTotal).toBe(4 + 5 + 2);
    expect(t.tasksDone).toBe(4 + 2 + 1);
    expect(t.minePending).toBe(0 + 2 + 1);
  });

  it('la actividad va del primer mes con fecha al actual, rellenando los meses sin cambios', () => {
    const { months } = computeStats(o, 'all', TODAY);
    expect(months.map(m => m.key)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(months.find(m => m.key === '2026-10')).toMatchObject({ active: 0, archived: 0 });
    expect(months.find(m => m.key === '2026-12')).toMatchObject({ active: 1, archived: 0 });
    expect(months.find(m => m.key === '2026-09')).toMatchObject({ active: 0, archived: 1 });
    expect(months[0].label).toBe('sep 2026');
  });

  it('un cambio sin fecha cuenta en los totales y se avisa aparte, no entra en la línea de tiempo', () => {
    const s = computeStats(o, 'all', TODAY);
    expect(s.undated).toBe(1);
    expect(s.months.reduce((n, m) => n + m.active + m.archived, 0)).toBe(3);
    expect(s.totals.archivedChanges).toBe(3);
  });

  it('sin ningún cambio con fecha no hay meses', () => {
    expect(computeStats(overview([change('x', undefined)], []), 'all', TODAY).months).toEqual([]);
  });

  it('las operaciones se pueden acotar a activos o archivados', () => {
    expect(computeStats(o, 'all', TODAY).operations).toEqual({ added: 8, modified: 3, renamed: 1, removed: 1 });
    expect(computeStats(o, 'active', TODAY).operations).toEqual({ added: 0, modified: 2, renamed: 1, removed: 1 });
    expect(computeStats(o, 'archived', TODAY).operations).toEqual({ added: 8, modified: 1, renamed: 0, removed: 0 });
  });

  it('las specs más cambiadas, de más a menos, sin las que no tocó nadie', () => {
    expect(computeStats(o, 'all', TODAY).topSpecs).toEqual([{ capability: 'auth', changes: 2 }, { capability: 'chat', changes: 1 }]);
  });

  it('se queda con las diez primeras', () => {
    const many = Array.from({ length: 15 }, (_, i) => spec(`s${String(i).padStart(2, '0')}`, { changeIds: ['a'] }));
    expect(computeStats(overview([], many), 'all', TODAY).topSpecs).toHaveLength(10);
  });

  it('los estados solo salen en proyectos con líneas de estado', () => {
    expect(computeStats(o, 'all', TODAY).statuses).toBeNull();
    const withStatus = overview([], [spec('a', { status: 'implemented' }), spec('b', { status: 'implemented' }), spec('c'), spec('d', { status: 'proposed' })],
      { hasChanges: false, hasStatusLines: true });
    expect(computeStats(withStatus, 'all', TODAY).statuses).toEqual([
      { status: 'proposed', count: 1 }, { status: 'implemented', count: 2 }, { status: 'none', count: 1 },
    ]);
  });

  it('un proyecto vacío da todo a cero', () => {
    const s = computeStats(overview([], []), 'all', TODAY);
    expect(s.totals).toMatchObject({ specs: 0, activeChanges: 0, archivedChanges: 0, tasksTotal: 0 });
    expect(s.months).toEqual([]);
    expect(s.topSpecs).toEqual([]);
  });

  it('un cambio con fecha futura no se esconde', () => {
    const f = overview([change('x', '2027-02-10')], []);
    expect(computeStats(f, 'all', TODAY).months.map(m => m.key)).toEqual(['2027-02']);
  });
});

describe('percent', () => {
  it('redondea y no divide por cero', () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(2, 3)).toBe(67);
    expect(percent(0, 0)).toBe(0);
    expect(percent(5, 5)).toBe(100);
  });
});
