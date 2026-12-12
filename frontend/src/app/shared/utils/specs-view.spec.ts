import { OverviewChange, OverviewSpec } from '../models';
import { groupChangesByMonth, groupSpecsByStatus, lastChangeDate, matchesText, relativeTime, sortSpecs, statusTone } from './specs-view';

const ch = (id: string, date?: string): OverviewChange =>
  ({ id, name: id, archived: true, date, files: [], deltas: [], tasks: { total: 0, done: 0, mine: 0, mineDone: 0 } });
const sp = (capability: string, p: Partial<OverviewSpec> = {}): OverviewSpec =>
  ({ capability, purpose: '', purposeIsPlaceholder: false, requirements: 0, updatedAt: 0, changeIds: [], ...p });

describe('groupChangesByMonth', () => {
  const changes = [
    ch('a', '2026-12-03'), ch('b', '2026-12-20'), ch('c', '2026-11-05'),
    ch('d', '2026-09-30'), ch('e', '2026-09-01'), ch('sin'),
  ];
  const groups = groupChangesByMonth(changes, new Date(2026, 11, 11));   // 11 dic 2026

  it('un grupo por mes, el más reciente primero, "Sin fecha" al final', () => {
    expect(groups.map(g => g.key)).toEqual(['2026-12', '2026-11', '2026-09', 'sin-fecha']);
    expect(groups.map(g => g.label)).toEqual(['diciembre 2026', 'noviembre 2026', 'septiembre 2026', 'Sin fecha']);
  });
  it('dentro de un mes, el más reciente primero', () => {
    expect(groups[0].changes.map(c => c.id)).toEqual(['b', 'a']);
    expect(groups[2].changes.map(c => c.id)).toEqual(['d', 'e']);
  });
  it('abiertos el mes actual y el anterior; el resto plegado (pero presentes: nada se oculta)', () => {
    expect(groups.map(g => g.open)).toEqual([true, true, false, true]);
    expect(groups.reduce((n, g) => n + g.changes.length, 0)).toBe(6);
  });
  it('cruce de año: enero y diciembre anterior', () => {
    const g = groupChangesByMonth([ch('x', '2026-12-31'), ch('y', '2026-10-01')], new Date(2027, 0, 5));
    expect(g.map(m => [m.key, m.open])).toEqual([['2026-12', true], ['2026-10', false]]);
  });
});

describe('sortSpecs / lastChangeDate', () => {
  const changes = [ch('c1', '2026-01-01'), ch('c2', '2026-03-01'), ch('c3', '2026-02-01')];
  const specs = [
    sp('beta', { changeIds: ['c1'] }),
    sp('alfa', { changeIds: ['c3', 'c1', 'c2'] }),
    sp('gamma', { changeIds: [] }),
  ];
  it('por nombre', () => expect(sortSpecs(specs, changes, 'name').map(s => s.capability)).toEqual(['alfa', 'beta', 'gamma']));
  it('por último cambio (más reciente primero; sin cambios al final)', () =>
    expect(sortSpecs(specs, changes, 'recent').map(s => s.capability)).toEqual(['alfa', 'beta', 'gamma']));
  it('por más cambiadas', () => expect(sortSpecs(specs, changes, 'most').map(s => s.capability)).toEqual(['alfa', 'beta', 'gamma']));
  it('no muta la lista original', () => {
    const copy = specs.map(s => s.capability);
    sortSpecs(specs, changes, 'name');
    expect(specs.map(s => s.capability)).toEqual(copy);
  });
  it('lastChangeDate toma la fecha mayor, no la del primer id', () => {
    expect(lastChangeDate(specs[1], new Map(changes.map(c => [c.id, c])))).toBe('2026-03-01');
    expect(lastChangeDate(specs[2], new Map())).toBe('');
  });
});

describe('groupSpecsByStatus', () => {
  const specs = [
    sp('a', { status: 'implemented' }), sp('b'), sp('c', { status: 'proposed' }),
    sp('d', { status: 'in-progress' }), sp('e', { status: 'archived' }),
  ];
  it('orden de la spec; implementadas y archivadas plegadas; los grupos vacíos no salen', () => {
    const g = groupSpecsByStatus(specs);
    expect(g.map(x => [x.status, x.collapsed])).toEqual([
      ['in-progress', false], ['proposed', false], ['none', false], ['implemented', true], ['archived', true],
    ]);
    expect(groupSpecsByStatus([sp('x', { status: 'proposed' })]).map(x => x.status)).toEqual(['proposed']);
  });
});

describe('matchesText', () => {
  it('nombre, título o propósito, sin distinguir mayúsculas; vacío deja pasar todo', () => {
    expect(matchesText('', 'x')).toBe(true);
    expect(matchesText('MOCK', 'mock-api', undefined)).toBe(true);
    expect(matchesText('contrato', 'a', 'El Contrato OpenAPI')).toBe(true);
    expect(matchesText('zzz', 'a', 'b')).toBe(false);
  });
});

describe('relativeTime', () => {
  const now = 10_000_000_000;
  it('compacto', () => {
    expect(relativeTime(now - 5_000, now)).toBe('ahora');
    expect(relativeTime(now - 5 * 60_000, now)).toBe('hace 5 min');
    expect(relativeTime(now - 3 * 3600_000, now)).toBe('hace 3 h');
    expect(relativeTime(now - 4 * 86400_000, now)).toBe('hace 4 d');
    expect(relativeTime(now - 65 * 86400_000, now)).toBe('hace 2 meses');
    expect(relativeTime(now - 800 * 86400_000, now)).toBe('hace 2 a');
  });
});

describe('statusTone', () => {
  it('da un tono a cada estado y apagado al resto', () => {
    expect(statusTone('implemented')).toBe('ok');
    expect(statusTone('in-progress')).toBe('warn');
    expect(statusTone('proposed')).toBe('accent');
    expect(statusTone('archived')).toBe('muted');
    expect(statusTone('none')).toBe('muted');
  });
});
