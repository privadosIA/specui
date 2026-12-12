import { SnapshotFile, buildChangeDetail, buildOverview, searchSnapshot } from './openspec-overview';
import { DEFAULT_DIRS } from './openspec-parse';

const f = (path: string, content: string, mtimeMs = 1000): SnapshotFile => ({ path, content, mtimeMs });
const spec = (cap: string, body: string, m = 1000) => f(`openspec/specs/${cap}/spec.md`, body, m);

describe('buildOverview — convención "Status line" (líneas de estado, sin cambios)', () => {
  const files = [
    spec('agent-status', '# agent-status\n\n## Purpose\nVer qué hace cada agente.\n\n**Status: implemented** (2026-12-11): hecho.\n\n## Requirements\n### Requirement: a\n### Requirement: b\n', 5000),
    spec('plan-graph', '## Purpose\nGrafo.\n\n**Status: proposed**\n\n## Requirements\n### Requirement: x\n'),
    spec('sin-estado', '## Purpose\nAlgo.\n\n## Requirements\n'),
    f('openspec/specs/plan-graph/tasks.md', '## Fase 1\n- [x] uno\n- [ ] @yo dos\n'),
    f('openspec/config.json', '{}'),
  ];
  const o = buildOverview(files, DEFAULT_DIRS);

  it('lista las specs con su estado, requisitos y fecha de modificación', () => {
    expect(o.specs.map(s => s.capability)).toEqual(['agent-status', 'plan-graph', 'sin-estado']);
    expect(o.specs[0]).toMatchObject({ status: 'implemented', statusDate: '2026-12-11', requirements: 2, updatedAt: 5000, purpose: 'Ver qué hace cada agente.' });
    expect(o.specs[2].status).toBeUndefined();
  });
  it('tareas de un tasks.md lateral', () => {
    expect(o.specs[1].tasks).toEqual({ total: 2, done: 1, mine: 1, mineDone: 0 });
    expect(o.specs[0].tasks).toBeUndefined();
  });
  it('no hay flujo de cambios y sí líneas de estado', () => {
    expect(o.layout).toEqual({ hasChanges: false, hasStatusLines: true });
    expect(o.changes).toEqual([]);
    expect(o.notes).toEqual([]);
  });
});

describe('buildOverview — flujo de cambios (como un proyecto real)', () => {
  const delta = (added: number, modified = 0) => '## ADDED Requirements\n' + '### Requirement: r\n'.repeat(added) + (modified ? '## MODIFIED Requirements\n' + '### Requirement: m\n'.repeat(modified) : '');
  const files = [
    spec('mock-api', '## Purpose\nTBD - created by archiving change add-contract. Update Purpose after archive.\n\n## Requirements\n### Requirement: a\n'),
    spec('api-contract', '## Purpose\nEl contrato.\n\n## Requirements\n'),
    // dos archivados que tocan mock-api, uno que toca api-contract
    f('openspec/changes/archive/2026-10-31-add-contract/proposal.md', '# Proposal\n\n## Why\n\nEl contrato vive en otro sitio. Más.\n'),
    f('openspec/changes/archive/2026-10-31-add-contract/tasks.md', '## 1. A\n- [x] 1.1 a\n- [ ] 1.2 b\n'),
    f('openspec/changes/archive/2026-10-31-add-contract/.openspec.yaml', 'schema: spec-driven\ncreated: 2026-10-30\n'),
    f('openspec/changes/archive/2026-10-31-add-contract/specs/mock-api/spec.md', delta(2, 1)),
    f('openspec/changes/archive/2026-10-31-add-contract/specs/api-contract/spec.md', delta(3)),
    f('openspec/changes/archive/2026-11-05-more-mock/proposal.md', '# Proposal\n'),
    f('openspec/changes/archive/2026-11-05-more-mock/specs/mock-api/spec.md', delta(1)),
    // un cambio ACTIVO con todas las tareas hechas
    f('openspec/changes/add-thing/proposal.md', '# Change: Cosa nueva\n'),
    f('openspec/changes/add-thing/tasks.md', '- [x] 1 uno\n- [x] @yo 2 dos\n'),
    f('openspec/changes/add-thing/.openspec.yaml', 'created: 2026-12-01\n'),
    // notas sueltas y cosas que NO son cambios
    f('openspec/changes/README-vector.md', '# Plan'),
    f('openspec/changes/.gitkeep', ''),
    f('openspec/changes/carpeta-sin-proposal/notas.md', 'x'),
    f('openspec/changes/archive/suelto.md', 'x'),
    f('openspec/config.yaml', 'schema: spec-driven'),
  ];
  const o = buildOverview(files, DEFAULT_DIRS);

  it('cambios: activos primero; el archivo de más reciente a más antiguo', () => {
    expect(o.changes.map(c => `${c.archived ? 'A' : 'C'}:${c.id}`)).toEqual(['C:add-thing', 'A:2026-11-05-more-mock', 'A:2026-10-31-add-contract']);
  });
  it('fecha, nombre y título de un archivado (título genérico → primera frase de Why)', () => {
    const c = o.changes.find(x => x.id === '2026-10-31-add-contract')!;
    expect(c).toMatchObject({ name: 'add-contract', date: '2026-10-31', title: 'El contrato vive en otro sitio.', archived: true });
    expect(c.tasks).toEqual({ total: 2, done: 1, mine: 0, mineDone: 0 });
    expect(c.files).toEqual(['proposal.md', 'tasks.md', 'specs/api-contract/spec.md', 'specs/mock-api/spec.md', '.openspec.yaml']);
  });
  it('un activo toma su fecha de .openspec.yaml y lleva el título del encabezado', () => {
    expect(o.changes[0]).toMatchObject({ id: 'add-thing', archived: false, date: '2026-12-01', title: 'Cosa nueva', tasks: { total: 2, done: 2, mine: 1, mineDone: 1 } });
  });
  it('deltas con sus recuentos', () => {
    const c = o.changes.find(x => x.id === '2026-10-31-add-contract')!;
    expect(c.deltas).toEqual([
      { capability: 'api-contract', added: 3, modified: 0, removed: 0, renamed: 0 },
      { capability: 'mock-api', added: 2, modified: 1, removed: 0, renamed: 0 },
    ]);
  });
  it('historial de una capacidad: los cambios que la tocaron, el más reciente primero', () => {
    expect(o.specs.find(s => s.capability === 'mock-api')!.changeIds).toEqual(['2026-11-05-more-mock', '2026-10-31-add-contract']);
    expect(o.specs.find(s => s.capability === 'api-contract')!.changeIds).toEqual(['2026-10-31-add-contract']);
  });
  it('relleno de Purpose, sin badge de estado, flujo de cambios activo', () => {
    expect(o.specs.find(s => s.capability === 'mock-api')!.purposeIsPlaceholder).toBe(true);
    expect(o.specs.find(s => s.capability === 'api-contract')!.purposeIsPlaceholder).toBe(false);
    expect(o.specs.every(s => s.status === undefined)).toBe(true);
    expect(o.layout).toEqual({ hasChanges: true, hasStatusLines: false });
  });
  it('notas sueltas: solo ficheros directamente bajo changes/ (no .gitkeep, no carpetas sin proposal/tasks, no lo suelto en archive/)', () => {
    expect(o.notes).toEqual(['openspec/changes/README-vector.md']);
    expect(o.changes.some(c => c.id === 'carpeta-sin-proposal')).toBe(false);
  });
});

describe('buildOverview — carpetas de config.json', () => {
  it('lee de las carpetas configuradas', () => {
    const dirs = { specsDir: 'openspec/especificaciones', changesDir: 'openspec/cambios' };
    const o = buildOverview([f('openspec/especificaciones/x/spec.md', '## Purpose\nx\n'), f('openspec/cambios/a/proposal.md', '# P')], dirs);
    expect(o.specs.map(s => s.capability)).toEqual(['x']);
    expect(o.changes.map(c => c.id)).toEqual(['a']);
  });
});

describe('buildChangeDetail', () => {
  const files = [
    f('openspec/changes/archive/2026-10-31-x/specs/a/spec.md', 'delta'),
    f('openspec/changes/archive/2026-10-31-x/tasks.md', '## G\n- [ ] t'),
    f('openspec/changes/archive/2026-10-31-x/proposal.md', 'p'),
    f('openspec/changes/archive/2026-10-31-x/.openspec.yaml', 'created: 2026-10-31'),
    f('openspec/changes/archive/2026-10-31-x/imagen.png', 'binario'),
    f('openspec/changes/x/proposal.md', 'activo con el mismo nombre'),
  ];
  it('devuelve los .md y .openspec.yaml del cambio en el orden de las pestañas y las tareas ya parseadas', () => {
    const d = buildChangeDetail(files, DEFAULT_DIRS, '2026-10-31-x', true)!;
    expect(d.files.map(x => x.path)).toEqual(['proposal.md', 'tasks.md', 'specs/a/spec.md', '.openspec.yaml']);
    expect(d.tasks).toEqual([{ title: 'G', items: [{ line: 1, checked: false, owner: undefined, text: 't' }] }]);
  });
  it('archivado y activo se distinguen; uno inexistente es null', () => {
    expect(buildChangeDetail(files, DEFAULT_DIRS, 'x', false)!.files[0].content).toBe('activo con el mismo nombre');
    expect(buildChangeDetail(files, DEFAULT_DIRS, 'x', true)).toBeNull();
    expect(buildChangeDetail(files, DEFAULT_DIRS, 'no-existe', false)).toBeNull();
  });
  it('sin tasks.md → tasks null', () => {
    expect(buildChangeDetail(files, DEFAULT_DIRS, 'x', false)!.tasks).toBeNull();
  });
});

describe('searchSnapshot', () => {
  const files = [
    spec('a', '## Purpose\nUsa model_missing en errores\n'),
    f('openspec/changes/c1/design.md', 'decidimos MODEL_MISSING aquí\notra línea'),
    f('openspec/changes/archive/2026-01-01-old/specs/a/spec.md', 'x\nel modelo model_missing se retiró'),
    f('openspec/changes/archive/2026-01-01-old/.openspec.yaml', 'model_missing: no (yaml)'),
    f('openspec/changes/README.md', 'suelta model_missing'),
  ];
  it('literal, sin distinguir mayúsculas, con tipo, id, ruta y línea', () => {
    const m = searchSnapshot(files, DEFAULT_DIRS, 'model_missing');
    expect(m.map(x => [x.kind, x.id, x.line])).toEqual([
      ['spec', 'a', 2], ['change', 'c1', 1], ['archive', '2026-01-01-old', 2],
    ]);
    expect(m[0].path).toBe('openspec/specs/a/spec.md');
    expect(m[1].excerpt).toBe('decidimos MODEL_MISSING aquí');
  });
  it('solo .md: ni yaml ni notas sueltas', () => {
    expect(searchSnapshot(files, DEFAULT_DIRS, 'model_missing').some(x => x.path.endsWith('.yaml') || x.path.endsWith('README.md'))).toBe(false);
  });
  it('alcance: specs / changes / archive', () => {
    expect(searchSnapshot(files, DEFAULT_DIRS, 'model_missing', 'specs').map(x => x.kind)).toEqual(['spec']);
    expect(searchSnapshot(files, DEFAULT_DIRS, 'model_missing', 'changes').map(x => x.kind)).toEqual(['change']);
    expect(searchSnapshot(files, DEFAULT_DIRS, 'model_missing', 'archive').map(x => x.kind)).toEqual(['archive']);
  });
  it('tope de 200 resultados y extracto acotado en líneas largas', () => {
    const many = [spec('z', 'coincide\n'.repeat(500))];
    expect(searchSnapshot(many, DEFAULT_DIRS, 'coincide')).toHaveLength(200);
    const long = [spec('z', 'x'.repeat(500) + ' objetivo ' + 'y'.repeat(500))];
    const e = searchSnapshot(long, DEFAULT_DIRS, 'objetivo')[0].excerpt;
    expect(e.length).toBeLessThanOrEqual(202);
    expect(e).toContain('objetivo');
  });
  it('sin coincidencias → vacío', () => {
    expect(searchSnapshot(files, DEFAULT_DIRS, 'inexistente')).toEqual([]);
  });
});
