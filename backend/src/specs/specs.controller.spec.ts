import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as request from 'supertest';
import { SpecsModule } from './specs.module';

const SPEC = `# auth Specification

## Purpose
Login de usuarios.

## Requirements

### Requirement: Login
The system SHALL issue a token on valid credentials.

#### Scenario: Valid credentials
- **WHEN** the user posts valid credentials
- **THEN** a token is returned
`;

const DELTA = `## ADDED Requirements

### Requirement: Logout
The system SHALL end the session.

#### Scenario: Logout
- **WHEN** the user logs out
- **THEN** the token is revoked
`;

const PROPOSAL = '## Why\nCerrar sesión.\n\nCUERPO-LARGO-DEL-FICHERO\n';

describe('SpecsController (HTTP)', () => {
  let app: INestApplication;
  let dir: string;
  let outside: string;
  const http = () => request(app.getHttpServer());
  const p = (...parts: string[]) => join(dir, 'openspec', ...parts);

  beforeAll(async () => {
    Logger.overrideLogger(false);
    const moduleRef = await Test.createTestingModule({ imports: [SpecsModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(() => app.close());

  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'specs-http-')));
    outside = realpathSync(mkdtempSync(join(tmpdir(), 'specs-http-out-')));
    mkdirSync(p('specs', 'auth'), { recursive: true });
    writeFileSync(p('specs', 'auth', 'spec.md'), SPEC);
    writeFileSync(p('specs', 'auth', 'tasks.md'), '## 1. Contrato\n- [ ] 1.1 Revisar\n- [x] 1.2 Cliente\n');
    mkdirSync(p('changes', 'add-logout', 'specs', 'auth'), { recursive: true });
    writeFileSync(p('changes', 'add-logout', 'proposal.md'), PROPOSAL);
    writeFileSync(p('changes', 'add-logout', 'tasks.md'), '## 1. Hacer\n- [ ] 1.1 Endpoint\n');
    writeFileSync(p('changes', 'add-logout', 'specs', 'auth', 'spec.md'), DELTA);
    mkdirSync(p('changes', 'archive', '2026-01-01-old'), { recursive: true });
    writeFileSync(p('changes', 'archive', '2026-01-01-old', 'proposal.md'), '## Why\nViejo.\n');
    writeFileSync(p('changes', 'archive', '2026-01-01-old', 'tasks.md'), '## 1. X\n- [ ] 1.1 Pendiente\n');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  });

  describe('workdir', () => {
    it('todas las rutas exigen un workdir válido (400)', async () => {
      await http().get('/api/specs/overview').expect(400);
      await http().get('/api/specs/overview').query({ workdir: 'relativa' }).expect(400);
      await http().get('/api/specs/overview').query({ workdir: join(dir, 'no-existe') }).expect(400);
      await http().put('/api/specs/file').send({ capability: 'auth', content: 'x' }).expect(400);
      await http().post('/api/specs/create').send({ workdir: 'relativa', capability: 'x' }).expect(400);
    });
  });

  describe('lectura', () => {
    it('overview lista specs y cambios activos y archivados, sin cuerpos de fichero', async () => {
      const { body } = await http().get('/api/specs/overview').query({ workdir: dir }).expect(200);
      expect(body.specs.map((s: any) => s.capability)).toEqual(['auth']);
      expect(body.specs[0]).toMatchObject({ requirements: 1, changeIds: expect.arrayContaining(['add-logout']) });
      expect(body.changes.map((c: any) => [c.id, c.archived])).toEqual(expect.arrayContaining([['add-logout', false], ['2026-01-01-old', true]]));
      expect(JSON.stringify(body)).not.toContain('CUERPO-LARGO-DEL-FICHERO');
    });

    it('overview con fresh=1 refleja lo escrito por fuera al momento', async () => {
      await http().get('/api/specs/overview').query({ workdir: dir }).expect(200);
      mkdirSync(p('specs', 'orders'));
      writeFileSync(p('specs', 'orders', 'spec.md'), SPEC);
      const { body } = await http().get('/api/specs/overview').query({ workdir: dir, fresh: '1' }).expect(200);
      expect(body.specs.map((s: any) => s.capability)).toEqual(['auth', 'orders']);
    });

    it('detalle de un cambio activo y de uno archivado; 404 si no existe', async () => {
      const active = await http().get('/api/specs/change').query({ workdir: dir, id: 'add-logout' }).expect(200);
      expect(active.body).toMatchObject({ id: 'add-logout', archived: false });
      expect(active.body.files.map((f: any) => f.path)).toEqual(expect.arrayContaining(['proposal.md', 'tasks.md', 'specs/auth/spec.md']));

      const archived = await http().get('/api/specs/change').query({ workdir: dir, id: '2026-01-01-old', archived: 'true' }).expect(200);
      expect(archived.body.archived).toBe(true);

      await http().get('/api/specs/change').query({ workdir: dir, id: 'nada' }).expect(404);
      await http().get('/api/specs/change').query({ workdir: dir, id: '../x' }).expect(400);
    });

    it('lee una spec y rechaza nombres con path traversal', async () => {
      const { body } = await http().get('/api/specs/spec').query({ workdir: dir, capability: 'auth' }).expect(200);
      expect(body.content).toContain('# auth Specification');
      await http().get('/api/specs/spec').query({ workdir: dir, capability: '../../etc' }).expect(400);
    });

    it('lee una nota suelta y rechaza lo que no es una nota (400) o ya no existe (404)', async () => {
      writeFileSync(p('changes', 'idea.md'), '# Idea\n\nUna nota.\n');
      const { body } = await http().get('/api/specs/note').query({ workdir: dir, path: 'openspec/changes/idea.md' }).expect(200);
      expect(body).toMatchObject({ path: 'openspec/changes/idea.md', content: '# Idea\n\nUna nota.\n', truncated: false });
      for (const path of ['openspec/changes/../specs/auth/spec.md', '/etc/passwd', 'openspec/changes/add-logout/proposal.md', '']) {
        await http().get('/api/specs/note').query({ workdir: dir, path }).expect(400);
      }
      await http().get('/api/specs/note').query({ workdir: dir, path: 'openspec/changes/nada.md' }).expect(404);
      await http().get('/api/specs/note').query({ path: 'openspec/changes/idea.md' }).expect(400);
    });

    it('lee las tareas laterales de una spec ya parseadas', async () => {
      const { body } = await http().get('/api/specs/tasks').query({ workdir: dir, capability: 'auth' }).expect(200);
      expect(body.tasks[0].items.map((i: any) => [i.text, i.checked])).toEqual([['1.1 Revisar', false], ['1.2 Cliente', true]]);
    });

    it('busca (mínimo 3 letras) en specs y cambios', async () => {
      const { body } = await http().get('/api/specs/search').query({ workdir: dir, q: 'revoked', scope: 'all' }).expect(200);
      expect(body.matches.length).toBeGreaterThan(0);
      await http().get('/api/specs/search').query({ workdir: dir, q: 'ab' }).expect(400);
    });
  });

  describe('edición', () => {
    it('GET/PUT file: guarda y devuelve mtime; con un mtime viejo → 409 y no escribe', async () => {
      const f = (await http().get('/api/specs/file').query({ workdir: dir, capability: 'auth' }).expect(200)).body;
      expect(f.content).toBe(SPEC);
      const saved = await http().put('/api/specs/file').send({ workdir: dir, capability: 'auth', content: SPEC + '\nextra\n', expectedMtimeMs: f.mtimeMs }).expect(200);
      expect(saved.body.mtimeMs).toBeGreaterThan(0);
      expect(readFileSync(p('specs', 'auth', 'spec.md'), 'utf8')).toBe(SPEC + '\nextra\n');

      await http().put('/api/specs/file').send({ workdir: dir, capability: 'auth', content: 'OTRO', expectedMtimeMs: f.mtimeMs - 10_000 }).expect(409);
      expect(readFileSync(p('specs', 'auth', 'spec.md'), 'utf8')).toBe(SPEC + '\nextra\n');
    });

    it('PUT file: 404 si la spec ya no existe, 400 si el fichero no es spec.md/tasks.md', async () => {
      await http().put('/api/specs/file').send({ workdir: dir, capability: 'nada', content: 'x' }).expect(404);
      await http().put('/api/specs/file').send({ workdir: dir, capability: 'auth', file: 'otro.md', content: 'x' }).expect(400);
      await http().put('/api/specs/file').send({ workdir: dir, capability: '../x', content: 'x' }).expect(400);
    });

    it('PUT tasks marca solo esa casilla; si la línea ya no es la tarea → 409 sin escribir', async () => {
      const ok = await http().put('/api/specs/tasks').send({ workdir: dir, capability: 'auth', line: 1, checked: true, text: '1.1 Revisar' }).expect(200);
      expect(ok.body.tasks[0].items[0].checked).toBe(true);
      expect(readFileSync(p('specs', 'auth', 'tasks.md'), 'utf8')).toBe('## 1. Contrato\n- [x] 1.1 Revisar\n- [x] 1.2 Cliente\n');

      const before = readFileSync(p('specs', 'auth', 'tasks.md'), 'utf8');
      await http().put('/api/specs/tasks').send({ workdir: dir, capability: 'auth', line: 1, checked: false, text: 'Otra cosa' }).expect(409);
      expect(readFileSync(p('specs', 'auth', 'tasks.md'), 'utf8')).toBe(before);
    });

    it('PUT tasks en un cambio activo sí; en uno archivado no escribe nada', async () => {
      await http().put('/api/specs/tasks').send({ workdir: dir, change: 'add-logout', line: 1, checked: true, text: '1.1 Endpoint' }).expect(200);
      expect(readFileSync(p('changes', 'add-logout', 'tasks.md'), 'utf8')).toBe('## 1. Hacer\n- [x] 1.1 Endpoint\n');

      const archivedTasks = p('changes', 'archive', '2026-01-01-old', 'tasks.md');
      const before = readFileSync(archivedTasks, 'utf8');
      const res = await http().put('/api/specs/tasks').send({ workdir: dir, change: '2026-01-01-old', line: 1, checked: true, text: '1.1 Pendiente' });
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
      expect(readFileSync(archivedTasks, 'utf8')).toBe(before);
    });

    it('PUT change-file edita un .md de un cambio ACTIVO; archivado, fuera del cambio o no .md → 4xx sin escribir', async () => {
      await http().put('/api/specs/change-file').send({ workdir: dir, id: 'add-logout', path: 'proposal.md', content: '## Why\nNuevo\n' }).expect(200);
      expect(readFileSync(p('changes', 'add-logout', 'proposal.md'), 'utf8')).toBe('## Why\nNuevo\n');

      const archived = p('changes', 'archive', '2026-01-01-old', 'proposal.md');
      const before = readFileSync(archived, 'utf8');
      const r1 = await http().put('/api/specs/change-file').send({ workdir: dir, id: '2026-01-01-old', path: 'proposal.md', content: 'HACK' });
      expect(r1.status).toBeGreaterThanOrEqual(400);
      expect(readFileSync(archived, 'utf8')).toBe(before);

      writeFileSync(join(outside, 'secreto.md'), 'intacto');
      for (const bad of ['../../../../' + outside + '/secreto.md', '../proposal.md', '/etc/passwd', 'notas.txt']) {
        const r = await http().put('/api/specs/change-file').send({ workdir: dir, id: 'add-logout', path: bad, content: 'HACK' });
        expect(r.status).toBe(400);
      }
      expect(readFileSync(join(outside, 'secreto.md'), 'utf8')).toBe('intacto');
      await http().put('/api/specs/change-file').send({ workdir: dir, id: 'add-logout', path: 'proposal.md', content: 'x', expectedMtimeMs: 1 }).expect(409);
    });

    it('PATCH status cambia y quita la línea; bulk-status informa de lo que falla', async () => {
      await http().patch('/api/specs/status').send({ workdir: dir, capability: 'auth', status: 'implemented', note: 'hecho' }).expect(200);
      expect(readFileSync(p('specs', 'auth', 'spec.md'), 'utf8')).toMatch(/\*\*Status: implemented\*\* \(\d{4}-\d{2}-\d{2}\): hecho/);
      await http().patch('/api/specs/status').send({ workdir: dir, capability: 'auth', status: null }).expect(200);
      expect(readFileSync(p('specs', 'auth', 'spec.md'), 'utf8')).toBe(SPEC);
      await http().patch('/api/specs/status').send({ workdir: dir, capability: 'auth', status: 'wip' }).expect(400);

      const bulk = await http().post('/api/specs/bulk-status').send({ workdir: dir, capabilities: ['auth', 'nada'], status: 'implemented' }).expect(201);
      expect(bulk.body.done).toEqual(['auth']);
      expect(bulk.body.failed).toEqual([{ capability: 'nada', error: expect.any(String) }]);
      await http().post('/api/specs/bulk-status').send({ workdir: dir, capabilities: [], status: 'implemented' }).expect(400);
    });

    it('POST create crea una spec mínima con estado proposed y 409 si ya existe', async () => {
      await http().post('/api/specs/create').send({ workdir: dir, capability: 'orders', purpose: 'Gestiona pedidos.' }).expect(201);
      expect(readFileSync(p('specs', 'orders', 'spec.md'), 'utf8')).toMatch(/\*\*Status: proposed\*\*/);
      await http().post('/api/specs/create').send({ workdir: dir, capability: 'orders' }).expect(409);
      await http().post('/api/specs/create').send({ workdir: dir, capability: '../x' }).expect(400);
      expect(existsSync(join(dir, 'x'))).toBe(false);
    });

    it('POST lint avisa de lo que openspec validate rechazaría, sin bloquear', async () => {
      const spec = await http().post('/api/specs/lint').send({ content: SPEC }).expect(201);
      expect(spec.body.warnings).toEqual([]);
      const delta = await http().post('/api/specs/lint').send({ content: 'sin secciones', kind: 'delta' }).expect(201);
      expect(delta.body.warnings.length).toBeGreaterThan(0);
    });
  });

  describe('importación', () => {
    let src: string;

    beforeEach(() => {
      src = realpathSync(mkdtempSync(join(tmpdir(), 'specs-http-src-')));
      for (const id of ['add-a', 'add-logout']) {
        mkdirSync(join(src, id), { recursive: true });
        writeFileSync(join(src, id, 'proposal.md'), `## Why\n${id}\n`);
      }
    });
    afterEach(() => rmSync(src, { recursive: true, force: true }));

    it('scan lista lo que hay y marca los choques; una ruta relativa se rechaza', async () => {
      const { body } = await http().get('/api/specs/import-changes/scan').query({ workdir: dir, sourcePath: src }).expect(200);
      expect(body.changes.map((c: any) => [c.id, c.existsAs])).toEqual([['add-a', null], ['add-logout', 'active']]);
      await http().get('/api/specs/import-changes/scan').query({ workdir: dir, sourcePath: 'relativa' }).expect(400);
    });

    it('import-changes copia lo nuevo, salta los choques y no toca el origen', async () => {
      const { body } = await http().post('/api/specs/import-changes').send({ workdir: dir, sourcePath: src, target: 'active' }).expect(201);
      expect(body.imported).toEqual(['add-a']);
      expect(body.skipped).toEqual([{ id: 'add-logout', reason: expect.any(String) }]);
      expect(readFileSync(p('changes', 'add-logout', 'proposal.md'), 'utf8')).toBe(PROPOSAL);
      expect(statSync(join(src, 'add-logout', 'proposal.md')).isFile()).toBe(true);
      await http().post('/api/specs/import-changes').send({ workdir: dir, sourcePath: src, target: 'otro' }).expect(400);
    });

    it('import de una spec: 409 si existe sin overwrite; con overwrite la reemplaza', async () => {
      await http().post('/api/specs/import').send({ workdir: dir, capability: 'auth', content: '# x\n' }).expect(409);
      expect(readFileSync(p('specs', 'auth', 'spec.md'), 'utf8')).toBe(SPEC);
      await http().post('/api/specs/import').send({ workdir: dir, capability: 'auth', content: '# x\n', overwrite: true }).expect(201);
      expect(readFileSync(p('specs', 'auth', 'spec.md'), 'utf8')).toBe('# x\n');
      await http().post('/api/specs/import').send({ workdir: dir, capability: 'nueva', content: '   ' }).expect(400);
    });
  });
});
