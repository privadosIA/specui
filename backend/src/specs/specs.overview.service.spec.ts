import { mkdtemp, mkdir, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { SpecsService } from './specs.service';

describe('SpecsService — gestor de specs (fase 1)', () => {
  let dir: string;
  let service: SpecsService;
  const put = async (rel: string, content: string) => {
    const p = join(dir, rel);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, content);
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'specs-svc-'));
    service = new SpecsService();
    await put('openspec/specs/a/spec.md', '## Purpose\nPrimera.\n\n**Status: proposed**\n\n## Requirements\n### Requirement: x\n');
    await put('openspec/changes/archive/2026-01-01-c/proposal.md', '# Proposal\n\n## Why\nPorque sí. Y más.\n');
    await put('openspec/changes/archive/2026-01-01-c/specs/a/spec.md', '## ADDED Requirements\n### Requirement: n\n');
  });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('resumen de un proyecto local con las dos convenciones a la vez', async () => {
    const o = await service.overview(dir);
    expect(o.layout).toEqual({ hasChanges: true, hasStatusLines: true });
    expect(o.specs[0]).toMatchObject({ capability: 'a', status: 'proposed', requirements: 1, changeIds: ['2026-01-01-c'] });
    expect(o.changes[0]).toMatchObject({ id: '2026-01-01-c', archived: true, title: 'Porque sí.', deltas: [{ capability: 'a', added: 1 }] });
  });

  it('caché corta: lo escrito fuera no se ve hasta `fresh` o hasta invalidarla', async () => {
    await service.overview(dir);
    await put('openspec/specs/b/spec.md', '## Purpose\nNueva.\n');
    expect((await service.overview(dir)).specs.map(s => s.capability)).toEqual(['a']);          // dentro del TTL
    expect((await service.overview(dir, true)).specs.map(s => s.capability)).toEqual(['a', 'b']); // fresh
    await put('openspec/specs/c/spec.md', '## Purpose\nOtra.\n');
    service.invalidateSnapshot(dir);
    expect((await service.overview(dir)).specs.map(s => s.capability)).toEqual(['a', 'b', 'c']); // invalidada
  });

  it('detalle de un cambio; inexistente → null; un id que no puede ser una carpeta se rechaza', async () => {
    const d = await service.changeDetail(dir, '2026-01-01-c', true);
    expect(d?.files.map(f => f.path)).toEqual(['proposal.md', 'specs/a/spec.md']);
    expect(await service.changeDetail(dir, 'no-existe', false)).toBeNull();
    for (const bad of ['../x', '..', 'a/b', '', '.oculto', 'a\\b']) {
      await expect(service.changeDetail(dir, bad, false)).rejects.toThrow(/inválido/);
    }
  });

  it('tareas laterales de una spec: parseadas, o null si no tiene tasks.md; nombre inválido se rechaza', async () => {
    await put('openspec/specs/a/tasks.md', '## G\n- [x] uno\n- [ ] @yo dos\n');
    const g = await service.capabilityTasks(dir, 'a');
    expect(g?.[0].items.map(i => [i.checked, i.owner])).toEqual([[true, undefined], [false, 'yo']]);
    await put('openspec/specs/b/spec.md', '## Purpose\nx');
    service.invalidateSnapshot(dir);
    expect(await service.capabilityTasks(dir, 'b')).toBeNull();
    await expect(service.capabilityTasks(dir, '../x')).rejects.toThrow(/inválido/);
  });

  it('búsqueda: mínimo de 3 caracteres', async () => {
    await expect(service.search(dir, 'ab', 'all')).rejects.toThrow(/al menos 3/);
    expect((await service.search(dir, 'Porque', 'all')).map(m => [m.kind, m.id])).toEqual([['archive', '2026-01-01-c']]);
  });

  it('proyecto sin openspec/: resumen vacío, sin error', async () => {
    const empty = await mkdtemp(join(tmpdir(), 'specs-empty-'));
    try {
      expect(await service.overview(empty)).toEqual({ layout: { hasChanges: false, hasStatusLines: false }, dirs: { specsDir: 'openspec/specs', changesDir: 'openspec/changes' }, specs: [], changes: [], notes: [] });
    } finally { await rm(empty, { recursive: true, force: true }); }
  });
});
