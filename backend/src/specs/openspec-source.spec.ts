import { mkdtemp, mkdir, rm, utimes, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { MAX_FILE_BYTES, loadOpenspecSnapshot, parseRemoteBulk, rootsOf } from './openspec-source';

describe('loadOpenspecSnapshot (local)', () => {
  let dir: string;
  const put = async (rel: string, content: string, mtimeSec?: number) => {
    const p = join(dir, rel);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, content);
    if (mtimeSec) await utimes(p, mtimeSec, mtimeSec);
  };
  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'openspec-src-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('lee .md, .yaml y .json de openspec/ con rutas relativas al proyecto y mtime', async () => {
    await put('openspec/specs/a/spec.md', '## Purpose\nx', 1_700_000_000);
    await put('openspec/changes/archive/2026-01-01-c/proposal.md', '# P');
    await put('openspec/changes/archive/2026-01-01-c/.openspec.yaml', 'created: 2026-01-01');
    await put('openspec/config.json', '{}');
    const s = await loadOpenspecSnapshot(dir);
    expect(s.files.map(f => f.path)).toEqual([
      'openspec/changes/archive/2026-01-01-c/.openspec.yaml',
      'openspec/changes/archive/2026-01-01-c/proposal.md',
      'openspec/config.json',
      'openspec/specs/a/spec.md',
    ]);
    expect(s.files.find(f => f.path.endsWith('a/spec.md'))).toMatchObject({ content: '## Purpose\nx', mtimeMs: 1_700_000_000_000 });
  });

  it('ignora lo que no es texto de OpenSpec y las carpetas node_modules y .git', async () => {
    await put('openspec/specs/a/spec.md', 'x');
    await put('openspec/specs/a/diagrama.png', 'binario');
    await put('openspec/node_modules/pkg/README.md', 'x');
    await put('openspec/.git/HEAD.md', 'x');
    expect((await loadOpenspecSnapshot(dir)).files.map(f => f.path)).toEqual(['openspec/specs/a/spec.md']);
  });

  it('trunca un fichero enorme al tope en vez de rechazarlo', async () => {
    await put('openspec/specs/a/spec.md', 'x'.repeat(MAX_FILE_BYTES + 1000));
    const [f] = (await loadOpenspecSnapshot(dir)).files;
    expect(f.content.length).toBe(MAX_FILE_BYTES);
  });

  it('respeta las carpetas de config.json', async () => {
    await put('openspec/config.json', '{"specs_dir":"openspec/especificaciones","changes_dir":"openspec/cambios"}');
    const s = await loadOpenspecSnapshot(dir);
    expect(s.dirs).toEqual({ specsDir: 'openspec/especificaciones', changesDir: 'openspec/cambios' });
  });

  it('un config.json con rutas peligrosas no saca la lectura de openspec/', async () => {
    await put('openspec/config.json', '{"specs_dir":"../../etc","changes_dir":"/etc"}');
    await put('openspec/specs/a/spec.md', 'x');
    const s = await loadOpenspecSnapshot(dir);
    expect(s.dirs).toEqual({ specsDir: 'openspec/specs', changesDir: 'openspec/changes' });
    expect(s.files.every(f => f.path.startsWith('openspec/'))).toBe(true);
  });

  it('un proyecto sin openspec/ da una foto vacía, sin error', async () => {
    expect((await loadOpenspecSnapshot(dir)).files).toEqual([]);
  });
});

describe('parseRemoteBulk (salida del find remoto)', () => {
  const M = '@@OPENSPEC-FILE@@ ';
  it('parte los ficheros, quita el prefijo del proyecto y conserva el contenido exacto', () => {
    const out = [
      `${M}1700000000 /home/u/p/openspec/specs/a/spec.md`, '## Purpose', 'x', '',          // acababa en \n → cat + echo = línea en blanco
      `${M}1700000500 /home/u/p/openspec/specs/b/spec.md`, 'sin salto final',              // no acababa en \n → solo el echo
      `${M}1700000600 /home/u/p/openspec/specs/vacio/spec.md`,                              // fichero vacío: solo el echo
      '',
    ].join('\n') + '\n';
    const files = parseRemoteBulk(out, '/home/u/p');
    expect(files.map(f => f.path)).toEqual(['openspec/specs/a/spec.md', 'openspec/specs/b/spec.md', 'openspec/specs/vacio/spec.md']);
    expect(files[0]).toMatchObject({ content: '## Purpose\nx\n', mtimeMs: 1_700_000_000_000 });
    expect(files[1].content).toBe('sin salto final');
    expect(files[2].content).toBe('');
  });

  it('rutas con espacios', () => {
    const f = parseRemoteBulk(`${M}1 /r/p/openspec/specs/mi spec/spec.md\ncuerpo\n\n`, '/r/p');
    expect(f[0].path).toBe('openspec/specs/mi spec/spec.md');
  });

  it('una línea del contenido que se parece a la marca pero no lo es, sigue siendo contenido', () => {
    const f = parseRemoteBulk(`${M}1 /r/p/openspec/a.md\n@@OPENSPEC-FILE@@ no-es-un-número\nfin\n\n`, '/r/p');
    expect(f).toHaveLength(1);
    expect(f[0].content).toBe('@@OPENSPEC-FILE@@ no-es-un-número\nfin\n');
  });

  it('salida vacía (sin openspec/) → ningún fichero', () => {
    expect(parseRemoteBulk('', '/r/p')).toEqual([]);
  });
});

describe('rootsOf', () => {
  it('una sola raíz cuando las dos carpetas cuelgan de openspec/', () => {
    expect(rootsOf({ specsDir: 'openspec/specs', changesDir: 'openspec/changes' })).toEqual(['openspec']);
    expect(rootsOf({ specsDir: 'openspec/specs', changesDir: 'docs/cambios' })).toEqual(['openspec', 'docs']);
  });
});
