import { OverviewChange, OverviewSpec, SpecsOverview } from '../models';
import { DEFAULT_GRAPH_PREFS, DEFAULT_FILTERS, parseGraphPrefs, GraphFilters, buildSpecsGraph, changeKey, dominantEffect, effectText, monthsOf, neighborhood, specKey } from './specs-graph';

const spec = (capability: string, extra: Partial<OverviewSpec> = {}): OverviewSpec =>
  ({ capability, purpose: `propósito de ${capability}`, purposeIsPlaceholder: false, requirements: 3, updatedAt: 0, changeIds: [], ...extra } as OverviewSpec);
const change = (name: string, date: string, caps: Record<string, [number, number, number, number]>, extra: Partial<OverviewChange> = {}): OverviewChange => ({
  id: extra.archived ? `${date}-${name}` : name, name, archived: false, date, files: [], tasks: { total: 2, done: 1, mine: 0, mineDone: 0 }, title: `título ${name}`,
  deltas: Object.entries(caps).map(([capability, [added, modified, removed, renamed]]) => ({ capability, added, modified, removed, renamed })), ...extra,
});
const overview = (changes: OverviewChange[], specs: OverviewSpec[]): SpecsOverview =>
  ({ layout: { hasChanges: true, hasStatusLines: false }, dirs: { specsDir: 'openspec/specs', changesDir: 'openspec/changes' }, specs, changes, notes: [] });
const f = (over: Partial<GraphFilters> = {}): GraphFilters => ({ ...DEFAULT_FILTERS, ...over });

const o = overview([
  change('add-a', '2026-12-05', { auth: [2, 0, 0, 0], billing: [0, 1, 0, 0] }, { archived: true }),
  change('add-b', '2026-12-01', { auth: [0, 3, 1, 0] }, { archived: true }),
  change('add-c', '2026-12-09', { chat: [1, 0, 0, 0] }),            // activo
  change('add-d', '2026-11-20', { chat: [0, 0, 2, 0] }, { archived: true }),
], [spec('auth'), spec('billing'), spec('chat'), spec('suelta')]);

describe('buildSpecsGraph', () => {
  it('una arista por cambio y spec tocada; las specs que nadie toca se ocultan por defecto', () => {
    const g = buildSpecsGraph(o, f());
    expect(g.edges.map(e => e.key).sort()).toEqual([
      'c:2026-11-20-add-d>s:chat', 'c:2026-12-01-add-b>s:auth', 'c:2026-12-05-add-a>s:auth', 'c:2026-12-05-add-a>s:billing', 'c:add-c>s:chat',
    ]);
    expect(g.nodes.filter(n => n.kind === 'spec').map(n => n.id).sort()).toEqual(['auth', 'billing', 'chat']);
    expect(g.totals).toMatchObject({ changes: 4, specs: 3, edges: 5, specsHidden: 1 });
  });

  it('hideUnlinked=false deja las sueltas en su columna, al final', () => {
    const g = buildSpecsGraph(o, f({ hideUnlinked: false }));
    const specs = g.nodes.filter(n => n.kind === 'spec').sort((a, b) => a.y - b.y);
    expect(specs[specs.length - 1].id).toBe('suelta');
  });

  it('el límite se queda con los más recientes y los activos primero', () => {
    const g = buildSpecsGraph(o, f({ limit: 2 }));
    expect(g.nodes.filter(n => n.kind === 'change').map(n => n.id).sort()).toEqual(['2026-12-05-add-a', 'add-c']);
    expect(g.totals.changesHidden).toBe(2);
  });

  it('en curso / archivados se pueden apagar por separado', () => {
    expect(buildSpecsGraph(o, f({ showArchived: false })).nodes.filter(n => n.kind === 'change').map(n => n.id)).toEqual(['add-c']);
    expect(buildSpecsGraph(o, f({ showActive: false })).nodes.filter(n => n.kind === 'change')).toHaveLength(3);
  });

  it('el texto busca en nombre, título y capacidades tocadas', () => {
    expect(buildSpecsGraph(o, f({ text: 'billing' })).nodes.filter(n => n.kind === 'change').map(n => n.id)).toEqual(['2026-12-05-add-a']);
    expect(buildSpecsGraph(o, f({ text: 'título add-b' })).nodes.filter(n => n.kind === 'change')).toHaveLength(1);
    expect(buildSpecsGraph(o, f({ text: 'nada' })).nodes).toEqual([]);
  });

  it('enfocar una spec trae todos sus cambios (sin límite) y las demás specs que esos cambios tocan', () => {
    const g = buildSpecsGraph(o, f({ limit: 20, focus: specKey('auth') }));
    expect(g.nodes.filter(n => n.kind === 'change').map(n => n.id).sort()).toEqual(['2026-12-01-add-b', '2026-12-05-add-a']);
    expect(g.nodes.filter(n => n.kind === 'spec').map(n => n.id).sort()).toEqual(['auth', 'billing']);
  });

  it('con un nodo enfocado no se dice que haya cambios ocultos', () => {
    expect(buildSpecsGraph(o, f({ focus: specKey('auth') })).totals.changesHidden).toBe(0);
  });

  it('enfocar un cambio trae solo ese cambio y sus specs', () => {
    const g = buildSpecsGraph(o, f({ focus: changeKey('add-c') }));
    expect(g.nodes.map(n => n.key).sort()).toEqual(['c:add-c', 's:chat']);
  });

  it('sin cambios o sin deltas: grafo vacío, sin error', () => {
    expect(buildSpecsGraph(overview([], [spec('a')]), f()).nodes).toEqual([]);
    expect(buildSpecsGraph(overview([change('x', '2026-01-01', {})], []), f()).nodes.map(n => n.key)).toEqual(['c:x']);
  });

  it('es determinista y coloca las dos columnas con la misma altura total, sin solaparse', () => {
    const a = buildSpecsGraph(o, f()); const b = buildSpecsGraph({ ...o, changes: [...o.changes].reverse() }, f());
    expect(b.nodes.map(n => [n.key, n.x, n.y])).toEqual(a.nodes.map(n => [n.key, n.x, n.y]));
    const col = (kind: string) => a.nodes.filter(n => n.kind === kind).sort((p, q) => p.y - q.y);
    for (const kind of ['change', 'spec']) for (let i = 1; i < col(kind).length; i++) expect(col(kind)[i].y - col(kind)[i - 1].y).toBeGreaterThanOrEqual(54);
    expect(col('change')[0].x).toBeLessThan(col('spec')[0].x);
  });

  it('el orden reduce cruces: dos specs con sus propios cambios no se cruzan', () => {
    const g = buildSpecsGraph(overview([change('a1', '2026-12-09', { s1: [1, 0, 0, 0] }), change('b1', '2026-12-08', { s2: [1, 0, 0, 0] }), change('a2', '2026-12-07', { s1: [1, 0, 0, 0] })], [spec('s1'), spec('s2')]), f());
    const y = (k: string) => g.nodes.find(n => n.key === k)!.y;
    // los dos cambios de s1 quedan juntos, no separados por el de s2
    expect(Math.abs(y('c:a1') - y('c:a2'))).toBeLessThan(Math.abs(y('c:a1') - y('c:b1')) + 1);
  });
});

describe('helpers', () => {
  it('efecto dominante con desempate estable y texto', () => {
    expect(dominantEffect({ added: 1, modified: 1, removed: 1, renamed: 0 })).toBe('added');
    expect(dominantEffect({ added: 0, modified: 3, removed: 1, renamed: 0 })).toBe('modified');
    expect(dominantEffect({ added: 0, modified: 0, removed: 2, renamed: 1 })).toBe('removed');
    expect(effectText({ added: 3, modified: 1, removed: 0, renamed: 2 })).toBe('+3 ~1 −0 ↻2');
  });

  it('vecindario: el nodo, sus vecinos directos y las aristas entre ellos', () => {
    const g = buildSpecsGraph(o, f());
    const n = neighborhood('s:auth', g);
    expect([...n.nodes].sort()).toEqual(['c:2026-12-01-add-b', 'c:2026-12-05-add-a', 's:auth']);
    expect(n.edges.size).toBe(2);
  });

  it('meses con cambios, el más reciente primero', () => {
    expect(monthsOf(o.changes)).toEqual(['2026-12', '2026-11']);
  });
});

describe('parseGraphPrefs', () => {
  it('se queda con lo válido y rellena el resto', () => {
    expect(parseGraphPrefs({ limit: 40, showActive: false, hideUnlinked: 'sí', extra: 1 })).toEqual({ ...DEFAULT_GRAPH_PREFS, limit: 40, showActive: false });
  });

  it('un límite que no es de los del combo se ignora', () => {
    expect(parseGraphPrefs({ limit: 7 })?.limit).toBe(DEFAULT_GRAPH_PREFS.limit);
    expect(parseGraphPrefs({ limit: 0 })?.limit).toBe(0);
  });

  it('lo que no es un objeto no sirve', () => {
    expect(parseGraphPrefs(null)).toBeNull();
    expect(parseGraphPrefs('x')).toBeNull();
    expect(parseGraphPrefs([1])).toBeNull();
  });
});
