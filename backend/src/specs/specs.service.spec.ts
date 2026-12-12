import { Logger } from '@nestjs/common';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { SpecsService } from './specs.service';

const GOOD_SPEC = `# auth Specification

## Purpose
Login de usuarios.

## Requirements

### Requirement: Login
The system SHALL issue a token on valid credentials.

#### Scenario: Valid credentials
- **WHEN** the user posts valid credentials
- **THEN** a token is returned
`;

describe('SpecsService.readNote por SSH (ssh falso)', () => {
  const fakeDir = join(tmpdir(), 'specui-fake-ssh');
  const calls = () => (existsSync(join(fakeDir, 'ssh.calls')) ? readFileSync(join(fakeDir, 'ssh.calls'), 'utf8').split('\n').filter(Boolean).length : 0);
  const MARK = '@@OPENSPEC-FILE@@ ';

  beforeAll(() => Logger.overrideLogger(false));
  afterEach(() => rmSync(join(fakeDir, 'out.find'), { force: true }));

  it('lee la nota de la foto que ya se leyó: ninguna llamada SSH más', async () => {
    writeFileSync(join(fakeDir, 'out.find'), `${MARK}1700000000 /srv/p/openspec/changes/idea.md\n# Idea\n\nUna nota remota.\n\n${MARK}1700000001 /srv/p/openspec/specs/a/spec.md\n# a\n`);
    const service = new SpecsService();
    const workdir = 'ssh://ana@pi/srv/p';
    expect((await service.overview(workdir, true)).notes).toEqual(['openspec/changes/idea.md']);
    const after = calls();
    const note = await service.readNote(workdir, 'openspec/changes/idea.md');
    expect(note.content).toContain('Una nota remota.');
    expect(note.mtimeMs).toBe(1700000000 * 1000);
    expect(calls()).toBe(after);
    await expect(service.readNote(workdir, 'openspec/specs/a/spec.md')).rejects.toThrow(/no es una nota/);
    expect(calls()).toBe(after);
  });
});

describe('SpecsService (fs real)', () => {
  let dir: string;
  const service = new SpecsService();

  beforeAll(() => Logger.overrideLogger(false));

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'specs-'));
    mkdirSync(join(dir, 'openspec', 'specs', 'auth'), { recursive: true });
    writeFileSync(join(dir, 'openspec', 'specs', 'auth', 'spec.md'), GOOD_SPEC);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('readSpec lee una spec existente, null si no existe y rechaza nombres con path traversal', async () => {
    expect(await service.readSpec(dir, 'auth')).toBe(GOOD_SPEC.trim());
    expect(await service.readSpec(dir, 'nada')).toBeNull();
    await expect(service.readSpec(dir, '../../etc')).rejects.toThrow(/inválido/);
  });

  it('lint avisa de una spec mal formada y de un delta sin sección', () => {
    expect(service.lint(GOOD_SPEC)).toEqual([]);
    expect(service.lint('# x\n').length).toBeGreaterThan(0);
    expect(service.lint('texto sin secciones', 'delta').length).toBeGreaterThan(0);
  });

  describe('setTaskChecked', () => {
    const TASKS = '# Tareas\r\n\r\n## 1. Contrato\r\n- [ ] @yo 1.1 Revisar el contrato\r\n- [x] 1.2 Cliente\r\n\r\n```\r\n- [ ] no es tarea (va en un bloque)\r\n```\r\n';
    const tasksPath = () => join(dir, 'openspec', 'specs', 'auth', 'tasks.md');
    beforeEach(() => writeFileSync(tasksPath(), TASKS));

    it('marca solo la casilla de esa línea y respeta CRLF, el resto y el final', async () => {
      const groups = await service.setTaskChecked(dir, { capability: 'auth' }, 3, true, '1.1 Revisar el contrato');
      expect(readFileSync(tasksPath(), 'utf8')).toBe(TASKS.replace('- [ ] @yo 1.1', '- [x] @yo 1.1'));
      expect(groups[0].items[0]).toMatchObject({ checked: true, owner: 'yo' });
    });

    it('desmarca, y repetir el mismo estado no escribe nada (idempotente)', async () => {
      await service.setTaskChecked(dir, { capability: 'auth' }, 4, false, '1.2 Cliente');
      expect(readFileSync(tasksPath(), 'utf8')).toContain('- [ ] 1.2 Cliente');
      const before = readFileSync(tasksPath(), 'utf8');
      await service.setTaskChecked(dir, { capability: 'auth' }, 4, false, '1.2 Cliente');
      expect(readFileSync(tasksPath(), 'utf8')).toBe(before);
    });

    it('409 si el fichero cambió y esa línea ya no es la tarea; no escribe', async () => {
      writeFileSync(tasksPath(), TASKS.replace('1.1 Revisar el contrato', '1.1 Otra cosa'));
      await expect(service.setTaskChecked(dir, { capability: 'auth' }, 3, true, '1.1 Revisar el contrato')).rejects.toThrow(/cambiado en disco/);
      expect(readFileSync(tasksPath(), 'utf8')).toContain('- [ ] @yo 1.1 Otra cosa');
    });

    it('rechaza una línea que no es tarea (dentro de un bloque de código) y entradas inválidas', async () => {
      await expect(service.setTaskChecked(dir, { capability: 'auth' }, 7, true, 'no es tarea (va en un bloque)')).rejects.toThrow(/cambiado en disco/);
      await expect(service.setTaskChecked(dir, { capability: '../x' }, 3, true, 'a')).rejects.toThrow(/inválid/);
      await expect(service.setTaskChecked(dir, {}, 3, true, 'a')).rejects.toThrow(/capacidad o un cambio/);
      await expect(service.setTaskChecked(dir, { capability: 'auth' }, -1, true, 'a')).rejects.toThrow(/Línea/);
    });

    it('en un cambio ACTIVO sí; un archivado (o inexistente) → 404', async () => {
      const active = join(dir, 'openspec', 'changes', 'add-x');
      mkdirSync(active, { recursive: true });
      writeFileSync(join(active, 'tasks.md'), '## 1. Hacer\n- [ ] 1.1 Uno\n');
      await service.setTaskChecked(dir, { change: 'add-x' }, 1, true, '1.1 Uno');
      expect(readFileSync(join(active, 'tasks.md'), 'utf8')).toBe('## 1. Hacer\n- [x] 1.1 Uno\n');
      mkdirSync(join(dir, 'openspec', 'changes', 'archive', '2026-01-01-old'), { recursive: true });
      writeFileSync(join(dir, 'openspec', 'changes', 'archive', '2026-01-01-old', 'tasks.md'), '- [ ] 1 Viejo\n');
      await expect(service.setTaskChecked(dir, { change: '2026-01-01-old' }, 0, true, '1 Viejo')).rejects.toThrow(/solo lectura/);
      await expect(service.setTaskChecked(dir, { change: 'archive/2026-01-01-old' }, 0, true, '1 Viejo')).rejects.toThrow(/inválido/);
    });
  });

  describe('notas (readNote)', () => {
    beforeEach(() => {
      mkdirSync(join(dir, 'openspec', 'changes', 'activo'), { recursive: true });
      writeFileSync(join(dir, 'openspec', 'changes', 'activo', 'proposal.md'), '# Propuesta\n');
      writeFileSync(join(dir, 'openspec', 'changes', 'idea.md'), '# Idea suelta\n\nTexto de la nota.\n');
      writeFileSync(join(dir, 'openspec', 'changes', '.oculta.md'), 'oculta');
    });

    it('lee una nota suelta con su mtime, sin avisar de truncado', async () => {
      const n = await service.readNote(dir, 'openspec/changes/idea.md');
      expect(n).toMatchObject({ path: 'openspec/changes/idea.md', content: '# Idea suelta\n\nTexto de la nota.\n', truncated: false });
      expect(n.mtimeMs).toBeGreaterThan(0);
    });

    it('coincide con lo que lista el resumen como notas', async () => {
      const notes = (await service.overview(dir, true)).notes;
      expect(notes).toEqual(['openspec/changes/idea.md']);
      for (const n of notes) await expect(service.readNote(dir, n)).resolves.toBeDefined();
    });

    it('rechaza lo que no es una nota: traversal, rutas absolutas, ficheros de un cambio, de las specs y ocultos', async () => {
      for (const path of ['openspec/changes/../specs/auth/spec.md', '../../etc/passwd', '/etc/passwd', 'openspec/changes/activo/proposal.md',
        'openspec/specs/auth/spec.md', 'openspec/changes/.oculta.md', 'openspec/changes/', 'openspec/changes/..', '', undefined as any]) {
        await expect(service.readNote(dir, path)).rejects.toThrow(/no es una nota/);
      }
    });

    it('una nota que ya no existe es 404 con la pista de releer', async () => {
      await expect(service.readNote(dir, 'openspec/changes/borrada.md')).rejects.toThrow(/Releer/);
    });

    it('un fichero con bytes nulos no es texto, y uno enorme sale recortado y marcado', async () => {
      writeFileSync(join(dir, 'openspec', 'changes', 'raro.md'), 'a\0b');
      await expect(service.readNote(dir, 'openspec/changes/raro.md')).rejects.toThrow(/no es un fichero de texto/);
      writeFileSync(join(dir, 'openspec', 'changes', 'grande.md'), 'x'.repeat(600 * 1024));
      await service.overview(dir, true); // «Releer»: la foto en caché no conoce el fichero nuevo
      const n = await service.readNote(dir, 'openspec/changes/grande.md');
      expect(n.truncated).toBe(true);
      expect(Buffer.byteLength(n.content)).toBe(512 * 1024);
    });
  });

  describe('edición', () => {
    const specPath = () => join(dir, 'openspec', 'specs', 'auth', 'spec.md');

    it('guarda tal cual lo escrito y devuelve el mtime; con un mtime viejo → 409 y no escribe', async () => {
      const f = (await service.readSpecFile(dir, 'auth'))!;
      expect(f.content).toBe(GOOD_SPEC);
      const saved = await service.saveSpecFile(dir, 'auth', 'spec.md', f.content + '\nextra  \r\n', f.mtimeMs);
      expect(readFileSync(specPath(), 'utf8')).toBe(f.content + '\nextra  \r\n');
      expect(saved.mtimeMs).toBeGreaterThan(0);
      await expect(service.saveSpecFile(dir, 'auth', 'spec.md', 'otro', f.mtimeMs - 5000)).rejects.toThrow(/cambiado en disco/);
      expect(readFileSync(specPath(), 'utf8')).toBe(f.content + '\nextra  \r\n');
    });

    it('rechaza una spec vacía, un fichero que no es spec.md/tasks.md y una capacidad inexistente', async () => {
      await expect(service.saveSpecFile(dir, 'auth', 'spec.md', '   ')).rejects.toThrow(/vacía/);
      await expect(service.saveSpecFile(dir, 'auth', 'x.md' as any, 'a')).rejects.toThrow(/Solo spec.md/);
      await expect(service.saveSpecFile(dir, 'nada', 'spec.md', 'a')).rejects.toThrow(/ya no existe/);
    });

    it('un .md de un cambio ACTIVO se edita; archivado, otra extensión o salirse del cambio, no', async () => {
      const active = join(dir, 'openspec', 'changes', 'add-x', 'specs', 'auth');
      mkdirSync(active, { recursive: true });
      writeFileSync(join(active, 'spec.md'), '## ADDED Requirements\n');
      writeFileSync(join(dir, 'openspec', 'changes', 'add-x', 'proposal.md'), '## Why\nx\n');
      const r = await service.saveChangeFile(dir, 'add-x', 'specs/auth/spec.md', '## ADDED Requirements\nnuevo\n');
      expect(readFileSync(join(active, 'spec.md'), 'utf8')).toBe('## ADDED Requirements\nnuevo\n');
      expect(r.mtimeMs).toBeGreaterThan(0);
      await expect(service.saveChangeFile(dir, 'add-x', 'proposal.md', 'x', 1)).rejects.toThrow(/cambiado en disco/);
      for (const bad of ['../../auth/spec.md', '/etc/passwd', 'specs//x.md', 'notas.txt', '']) {
        await expect(service.saveChangeFile(dir, 'add-x', bad, 'x')).rejects.toThrow(/Ruta no válida/);
      }
      await expect(service.saveChangeFile(dir, 'archive', 'x.md', 'x')).rejects.toThrow();
      mkdirSync(join(dir, 'openspec', 'changes', 'archive', '2026-01-01-old'), { recursive: true });
      writeFileSync(join(dir, 'openspec', 'changes', 'archive', '2026-01-01-old', 'proposal.md'), 'x');
      await expect(service.saveChangeFile(dir, '2026-01-01-old', 'proposal.md', 'y')).rejects.toThrow(/solo lectura/);
      await expect(service.saveChangeFile(dir, '../x', 'proposal.md', 'y')).rejects.toThrow(/inválido/);
    });

    it('setStatus escribe la línea, la cambia y la quita; bulk-status informa de lo que falla', async () => {
      await service.setStatus(dir, 'auth', 'in-progress', 'a medias');
      expect(readFileSync(specPath(), 'utf8')).toMatch(/\*\*Status: in-progress\*\* \(\d{4}-\d{2}-\d{2}\): a medias/);
      await service.setStatus(dir, 'auth', 'implemented');
      expect(readFileSync(specPath(), 'utf8')).toMatch(/\*\*Status: implemented\*\* \(\d{4}-\d{2}-\d{2}\)\n/);
      await service.setStatus(dir, 'auth', null);
      expect(readFileSync(specPath(), 'utf8')).toBe(GOOD_SPEC);
      await expect(service.setStatus(dir, 'auth', 'wip' as any)).rejects.toThrow(/desconocido/);
      const r = await service.bulkStatus(dir, ['auth', 'nada'], 'implemented');
      expect(r.done).toEqual(['auth']);
      expect(r.failed).toEqual([{ capability: 'nada', error: expect.stringMatching(/No existe/) }]);
    });

    it('createSpec crea una spec mínima válida con estado proposed y no pisa una existente', async () => {
      const r = await service.createSpec(dir, 'orders', 'Gestiona pedidos.');
      const text = readFileSync(join(dir, 'openspec', 'specs', 'orders', 'spec.md'), 'utf8');
      expect(text).toContain('# orders Specification');
      expect(text).toContain('Gestiona pedidos.');
      expect(text).toMatch(/\*\*Status: proposed\*\* \(\d{4}-\d{2}-\d{2}\)/);
      expect(service.lint(text)).toEqual([]);
      expect(r.capability).toBe('orders');
      await expect(service.createSpec(dir, 'orders')).rejects.toThrow(/Ya existe/);
      await expect(service.createSpec(dir, '../x')).rejects.toThrow(/inválido/);
    });
  });

  describe('importar', () => {
    let src: string;
    beforeEach(() => {
      src = mkdtempSync(join(tmpdir(), 'specs-src-'));
      for (const id of ['add-a', 'add-b']) {
        mkdirSync(join(src, id, 'specs', 'auth'), { recursive: true });
        writeFileSync(join(src, id, 'proposal.md'), `## Why\n${id}\n`);
        writeFileSync(join(src, id, 'tasks.md'), '## 1. X\n- [ ] 1.1 Algo\n');
        writeFileSync(join(src, id, 'specs', 'auth', 'spec.md'), '## ADDED Requirements\n');
      }
      writeFileSync(join(src, 'README-vector.md'), 'plan');
      mkdirSync(join(src, 'carpeta-rara'));
      writeFileSync(join(src, 'carpeta-rara', 'x.txt'), 'x');
      symlinkSync('/etc/hosts', join(src, 'add-a', 'enlace.md'));
      writeFileSync(join(src, 'add-b', 'enorme.bin'), Buffer.alloc(3 * 1024 * 1024));
    });
    afterEach(() => rmSync(src, { recursive: true, force: true }));

    it('el escaneo lista los cambios, lo ignorado y los choques con lo que ya hay', async () => {
      mkdirSync(join(dir, 'openspec', 'changes', 'add-a'), { recursive: true });
      writeFileSync(join(dir, 'openspec', 'changes', 'add-a', 'proposal.md'), '## Why\nya\n');
      const r = await service.scanImport(dir, src);
      expect(r.single).toBe(false);
      expect(r.changes.map(c => [c.id, c.existsAs, c.files, c.skippedFiles])).toEqual([['add-a', 'active', 3, 0], ['add-b', null, 3, 1]]);
      expect(r.ignored).toEqual(['carpeta-rara']);
    });

    it('importa como activos sin tocar el origen; lo que existe se salta y se cuenta; no copia enlaces ni ficheros enormes', async () => {
      mkdirSync(join(dir, 'openspec', 'changes', 'add-a'), { recursive: true });
      writeFileSync(join(dir, 'openspec', 'changes', 'add-a', 'proposal.md'), 'LOCAL');
      const r = await service.importChanges(dir, src, undefined, 'active');
      expect(r.imported).toEqual(['add-b']);
      expect(r.skipped).toEqual([{ id: 'add-a', reason: expect.stringMatching(/activo/) }]);
      const dest = join(dir, 'openspec', 'changes', 'add-b');
      expect(readFileSync(join(dest, 'tasks.md'), 'utf8')).toBe('## 1. X\n- [ ] 1.1 Algo\n');
      expect(readFileSync(join(dest, 'specs', 'auth', 'spec.md'), 'utf8')).toBe('## ADDED Requirements\n');
      expect(existsSync(join(dest, 'enorme.bin'))).toBe(false);
      expect(readFileSync(join(dir, 'openspec', 'changes', 'add-a', 'proposal.md'), 'utf8')).toBe('LOCAL'); // no se sobrescribe
      expect(existsSync(join(src, 'add-b', 'proposal.md'))).toBe(true); // el origen sigue intacto
      expect((await service.importChanges(dir, src, undefined, 'active')).imported).toEqual([]); // repetir no duplica
    });

    it('"ya están hechos" los deja en archive/<id>, y un id elegido se respeta', async () => {
      const r = await service.importChanges(dir, src, ['add-a'], 'archive');
      expect(r.imported).toEqual(['add-a']);
      expect(existsSync(join(dir, 'openspec', 'changes', 'archive', 'add-a', 'proposal.md'))).toBe(true);
      expect(existsSync(join(dir, 'openspec', 'changes', 'archive', 'add-a', 'enlace.md'))).toBe(false);
      expect(existsSync(join(dir, 'openspec', 'changes', 'add-b'))).toBe(false);
      const again = await service.importChanges(dir, src, ['add-a', 'nada'], 'active');
      expect(again.skipped.map(s => s.id).sort()).toEqual(['add-a', 'nada']);
    });

    it('una carpeta que es UN cambio se importa con el nombre de la carpeta; rutas relativas o inexistentes se rechazan', async () => {
      const r = await service.importChanges(dir, join(src, 'add-b'), undefined, 'active');
      expect(r.imported).toEqual(['add-b']);
      await expect(service.scanImport(dir, 'relativa/x')).rejects.toThrow(/absoluta/);
      await expect(service.scanImport(dir, join(src, 'no-existe'))).rejects.toThrow(/no existe/);
      await expect(service.importChanges(dir, src, undefined, 'otro' as any)).rejects.toThrow(/target/);
    });

    it('importSpec guarda tal cual, 409 si existe sin overwrite, y el estado solo añade esa línea', async () => {
      const md = '# orders Specification\n\n## Purpose\nPedidos.\n\n## Requirements\n### Requirement: A\nSHALL.\n';
      await service.importSpec(dir, 'orders', md);
      expect(readFileSync(join(dir, 'openspec', 'specs', 'orders', 'spec.md'), 'utf8')).toBe(md);
      await expect(service.importSpec(dir, 'orders', 'otro')).rejects.toThrow(/Ya existe/);
      await service.importSpec(dir, 'orders', md, 'proposed', true);
      expect(readFileSync(join(dir, 'openspec', 'specs', 'orders', 'spec.md'), 'utf8')).toMatch(/Pedidos\.\n\n\*\*Status: proposed\*\* \(\d{4}-\d{2}-\d{2}\)\n\n## Requirements/);
      await expect(service.importSpec(dir, 'x', '   ')).rejects.toThrow(/vacío/);
      await expect(service.importSpec(dir, '../x', 'a')).rejects.toThrow(/inválido/);
      await expect(service.importSpec(dir, 'y', 'a', 'wip' as any)).rejects.toThrow(/desconocido/);
    });
  });
});
