import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { checkWorkdir, isPathWithin, isWorkdirAllowedAsync } from './workdir-guard';

describe('workdir-guard', () => {
  let dir: string;
  const fakeSshDir = join(tmpdir(), 'specui-fake-ssh');

  beforeAll(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'specui-workdir-')));
    mkdirSync(join(dir, 'proyecto'));
    writeFileSync(join(dir, 'fichero.txt'), 'x');
  });

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  afterEach(() => {
    delete process.env.WORKDIR_ROOT;
    rmSync(join(fakeSshDir, 'fail'), { force: true });
  });

  describe('local', () => {
    it('acepta un directorio absoluto existente', async () => {
      expect(await checkWorkdir(join(dir, 'proyecto'))).toEqual({ ok: true });
    });

    it('rechaza vacío', async () => {
      expect(await checkWorkdir('')).toEqual({ ok: false, reason: 'empty' });
      expect(await checkWorkdir('   ')).toEqual({ ok: false, reason: 'empty' });
    });

    it('rechaza una ruta relativa o parcial, aunque exista respecto al cwd', async () => {
      expect(await checkWorkdir('src')).toEqual({ ok: false, reason: 'relative' });
      expect(await checkWorkdir('../backend')).toEqual({ ok: false, reason: 'relative' });
    });

    it('rechaza una ruta que no existe', async () => {
      expect(await checkWorkdir(join(dir, 'no-existe'))).toEqual({ ok: false, reason: 'not-found' });
    });

    it('rechaza un fichero', async () => {
      expect(await checkWorkdir(join(dir, 'fichero.txt'))).toEqual({ ok: false, reason: 'not-directory' });
    });

    it('con WORKDIR_ROOT solo acepta lo que está dentro', async () => {
      process.env.WORKDIR_ROOT = join(dir, 'proyecto');
      expect(await checkWorkdir(join(dir, 'proyecto'))).toEqual({ ok: true });
      expect(await checkWorkdir(dir)).toEqual({ ok: false, reason: 'outside-root' });
    });

    it('sin WORKDIR_ROOT no hay restricción', async () => {
      expect(await isWorkdirAllowedAsync(dir)).toBe(true);
    });

    it('no se deja engañar por un prefijo parecido ni por ..', async () => {
      process.env.WORKDIR_ROOT = join(dir, 'proyecto');
      mkdirSync(join(dir, 'proyecto-otro'), { recursive: true });
      expect(await checkWorkdir(join(dir, 'proyecto-otro'))).toEqual({ ok: false, reason: 'outside-root' });
      expect(await checkWorkdir(join(dir, 'proyecto', '..'))).toEqual({ ok: false, reason: 'outside-root' });
    });
  });

  describe('ssh://', () => {
    it('acepta un remoto alcanzable (ssh falso responde bien)', async () => {
      expect(await checkWorkdir('ssh://ana@servidor/srv/app')).toEqual({ ok: true });
    });

    it('marca como inalcanzable un remoto que falla', async () => {
      writeFileSync(join(fakeSshDir, 'fail'), '1');
      expect(await checkWorkdir('ssh://ana@servidor/srv/app')).toEqual({ ok: false, reason: 'unreachable' });
    });

    it('WORKDIR_ROOT no aplica a un remoto', async () => {
      process.env.WORKDIR_ROOT = join(dir, 'proyecto');
      expect(await checkWorkdir('ssh://ana@servidor/otra/ruta')).toEqual({ ok: true });
    });
  });

  describe('isPathWithin', () => {
    it('detecta contención y escapes', () => {
      expect(isPathWithin('/a/b/c', '/a/b')).toBe(true);
      expect(isPathWithin('/a/b', '/a/b')).toBe(true);
      expect(isPathWithin('/a/bc', '/a/b')).toBe(false);
      expect(isPathWithin('/a/b/../c', '/a/b')).toBe(false);
    });
  });
});
