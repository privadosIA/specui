import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as request from 'supertest';
import { GitInspectService } from './git-inspect.service';
import { GitModule } from './git.module';

const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Ana', GIT_AUTHOR_EMAIL: 'ana@example.com',
  GIT_COMMITTER_NAME: 'Ana', GIT_COMMITTER_EMAIL: 'ana@example.com',
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null',
};

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd, env: ENV, encoding: 'utf8' });
}

describe('git (historial de un fichero)', () => {
  let app: INestApplication;
  let repo: string;
  let plain: string;
  const service = new GitInspectService();
  const http = () => request(app.getHttpServer());
  const hashes: Record<string, string> = {};

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [GitModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();

    // Repo: spec creada → modificada → renombrada → modificada; más un binario y un workdir en subcarpeta.
    repo = realpathSync(mkdtempSync(join(tmpdir(), 'specui-git-')));
    git(repo, 'init');
    mkdirSync(join(repo, 'proj', 'openspec'), { recursive: true });
    const a = join(repo, 'proj', 'openspec', 'a.md');
    writeFileSync(a, 'uno\n');
    git(repo, 'add', '.'); git(repo, 'commit', '-m', 'crea a');
    hashes.create = git(repo, 'rev-parse', 'HEAD').trim();
    writeFileSync(a, 'uno\ndos\n');
    git(repo, 'commit', '-am', 'edita a');
    hashes.edit = git(repo, 'rev-parse', 'HEAD').trim();
    git(repo, 'mv', 'proj/openspec/a.md', 'proj/openspec/b.md');
    git(repo, 'commit', '-m', 'renombra a→b');
    hashes.rename = git(repo, 'rev-parse', 'HEAD').trim();
    writeFileSync(join(repo, 'proj', 'openspec', 'b.md'), 'uno\ndos\ntres\n');
    git(repo, 'commit', '-am', 'edita b');
    hashes.editB = git(repo, 'rev-parse', 'HEAD').trim();
    writeFileSync(join(repo, 'proj', 'bin.dat'), Buffer.from([0, 1, 2, 0, 255]));
    git(repo, 'add', '.'); git(repo, 'commit', '-m', 'binario');
    hashes.bin = git(repo, 'rev-parse', 'HEAD').trim();

    plain = realpathSync(mkdtempSync(join(tmpdir(), 'specui-nogit-')));
    writeFileSync(join(plain, 'x.md'), 'x');
  });

  afterAll(async () => {
    await app.close();
    rmSync(repo, { recursive: true, force: true });
    rmSync(plain, { recursive: true, force: true });
  });

  describe('fileHistory', () => {
    it('lista los commits del fichero, el más reciente primero, siguiendo el renombrado', async () => {
      const h = await service.fileHistory(join(repo, 'proj'), 'openspec/b.md');
      expect(h.isRepo).toBe(true);
      expect(h.commits.map(c => c.subject)).toEqual(['edita b', 'renombra a→b', 'edita a', 'crea a']);
      expect(h.commits[0]).toMatchObject({ author: 'Ana', fullHash: hashes.editB, hash: hashes.editB.slice(0, 7) });
      expect(h.commits[0].date).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it('devuelve la ruta relativa a la raíz del repo cuando el workdir es una subcarpeta', async () => {
      expect((await service.fileHistory(join(repo, 'proj'), 'openspec/b.md')).repoPath).toBe('proj/openspec/b.md');
      expect((await service.fileHistory(repo, 'proj/openspec/b.md')).repoPath).toBe('proj/openspec/b.md');
    });

    it('un fichero sin historial devuelve la lista vacía', async () => {
      const h = await service.fileHistory(repo, 'proj/no-existe.md');
      expect(h).toMatchObject({ isRepo: true, commits: [] });
    });

    it('respeta el límite', async () => {
      expect((await service.fileHistory(join(repo, 'proj'), 'openspec/b.md', 2)).commits).toHaveLength(2);
    });

    it('un workdir que no es repositorio no es un error', async () => {
      expect(await service.fileHistory(plain, 'x.md')).toEqual({ isRepo: false, repoPath: 'x.md', commits: [] });
    });

    it('rechaza rutas absolutas, con .. o con NUL', async () => {
      for (const bad of ['/etc/passwd', '../x.md', 'a/../../x.md', 'a\0b', '']) {
        await expect(service.fileHistory(repo, bad)).rejects.toThrow(/Ruta no válida/);
      }
    });
  });

  describe('fileDiff', () => {
    const wd = () => join(repo, 'proj');

    it('antes y después de un commit que modifica el fichero', async () => {
      const d = await service.fileDiff(wd(), hashes.edit, 'proj/openspec/a.md');
      expect(d).toEqual({ original: 'uno\n', modified: 'uno\ndos\n' });
    });

    it('si el commit crea el fichero, el "antes" está vacío', async () => {
      const d = await service.fileDiff(wd(), hashes.create, 'proj/openspec/a.md');
      expect(d).toEqual({ original: '', modified: 'uno\n' });
    });

    it('en el commit que renombra, el "antes" sale del nombre anterior sin que el cliente lo diga', async () => {
      const d = await service.fileDiff(wd(), hashes.rename, 'proj/openspec/b.md');
      expect(d).toEqual({ original: 'uno\ndos\n', modified: 'uno\ndos\n' });
    });

    it('acepta un oldPath explícito', async () => {
      const d = await service.fileDiff(wd(), hashes.rename, 'proj/openspec/b.md', 'proj/openspec/a.md');
      expect(d.original).toBe('uno\ndos\n');
    });

    it('WORKTREE compara HEAD con el disco', async () => {
      writeFileSync(join(repo, 'proj', 'openspec', 'b.md'), 'uno\ndos\ntres\ncuatro\n');
      try {
        const d = await service.fileDiff(wd(), 'WORKTREE', 'proj/openspec/b.md');
        expect(d).toEqual({ original: 'uno\ndos\ntres\n', modified: 'uno\ndos\ntres\ncuatro\n' });
      } finally {
        git(repo, 'checkout', '--', 'proj/openspec/b.md');
      }
    });

    it('un fichero binario se marca como tal', async () => {
      expect(await service.fileDiff(wd(), hashes.bin, 'proj/bin.dat')).toEqual({ original: '', modified: '', binary: true });
    });

    it('rechaza refs que no son un hash y rutas peligrosas', async () => {
      await expect(service.fileDiff(wd(), 'main; rm -rf /', 'proj/openspec/b.md')).rejects.toThrow(/Commit no válido/);
      await expect(service.fileDiff(wd(), '--output=/tmp/x', 'proj/openspec/b.md')).rejects.toThrow(/Commit no válido/);
      await expect(service.fileDiff(wd(), hashes.edit, '../../etc/passwd')).rejects.toThrow(/Ruta no válida/);
      await expect(service.fileDiff(wd(), hashes.edit, 'a.md', '/etc/passwd')).rejects.toThrow(/Ruta no válida/);
    });
  });

  describe('HTTP', () => {
    it('GET file-history', async () => {
      const { body } = await http().get('/api/git/file-history').query({ workdir: join(repo, 'proj'), path: 'openspec/b.md' }).expect(200);
      expect(body.isRepo).toBe(true);
      expect(body.commits).toHaveLength(4);
    });

    it('GET file-history en una carpeta sin git responde 200 con isRepo false', async () => {
      await http().get('/api/git/file-history').query({ workdir: plain, path: 'x.md' }).expect(200, { isRepo: false, repoPath: 'x.md', commits: [] });
    });

    it('GET diff', async () => {
      const { body } = await http().get('/api/git/diff').query({ workdir: join(repo, 'proj'), ref: hashes.edit, path: 'proj/openspec/a.md' }).expect(200);
      expect(body).toEqual({ original: 'uno\n', modified: 'uno\ndos\n' });
    });

    it('400 con workdir inválido, ruta fuera del workdir o parámetros que faltan', async () => {
      await http().get('/api/git/file-history').query({ path: 'x.md' }).expect(400);
      await http().get('/api/git/file-history').query({ workdir: 'relativa', path: 'x.md' }).expect(400);
      await http().get('/api/git/file-history').query({ workdir: repo, path: '../../etc/passwd' }).expect(400);
      await http().get('/api/git/diff').query({ workdir: repo, ref: hashes.edit }).expect(400);
      await http().get('/api/git/diff').query({ workdir: repo, ref: 'HEAD~1', path: 'x' }).expect(400);
    });

    it('no existe ningún endpoint de escritura de git', async () => {
      for (const route of ['commit', 'push', 'pull', 'fetch', 'checkout', 'merge-to-base', 'discard']) {
        await http().post(`/api/git/${route}`).send({ workdir: repo, message: 'x', branch: 'main', base: 'main' }).expect(404);
      }
      await http().get('/api/git/overview').query({ workdir: repo }).expect(404);
    });
  });
});
