import { readFileSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { execCliCommand } from './exec-cli';

/**
 * El `ssh` del PATH es un script falso (instalado por test/global-setup.js) que apunta sus argumentos, uno por
 * línea, en `ssh.log` y responde "ok": se prueba la composición REAL del comando remoto sin red ni mocks.
 */
describe('execCliCommand', () => {
  const fakeDir = join(tmpdir(), 'specui-fake-ssh');
  const log = join(fakeDir, 'ssh.log');
  const signal = (name: 'sleep' | 'fail', value = '1') => writeFileSync(join(fakeDir, name), value);

  afterEach(() => {
    rmSync(join(fakeDir, 'sleep'), { force: true });
    rmSync(join(fakeDir, 'fail'), { force: true });
  });

  describe('local', () => {
    it('ejecuta en la carpeta indicada sin pasar por un shell', async () => {
      const r = await execCliCommand('pwd', [], fakeDir, { timeout: 5_000 });
      expect(r.stdout.trim()).toBe(realpathSync(fakeDir));
    });

    it('no reinterpreta los argumentos', async () => {
      const r = await execCliCommand('echo', ['$HOME;', '&&', 'x'], fakeDir, { timeout: 5_000 });
      expect(r.stdout.trim()).toBe('$HOME; && x');
    });

    it('rechaza con stdout, stderr y code si el proceso falla', async () => {
      await expect(execCliCommand('ls', ['no-existe-xyz'], fakeDir, { timeout: 5_000 })).rejects.toMatchObject({
        code: expect.anything(),
        stderr: expect.stringContaining('no-existe-xyz'),
      });
    });

    it('rechaza si se supera el timeout', async () => {
      await expect(execCliCommand('sleep', ['5'], fakeDir, { timeout: 200 })).rejects.toBeDefined();
    });
  });

  describe('ssh://', () => {
    const uri = 'ssh://ana@servidor:2222/srv/mi app';

    const loggedArgs = (): string[] => readFileSync(log, 'utf8').split('\n').filter(Boolean);

    it('compone destino, puerto, modo no interactivo y comando entrecomillado', async () => {
      const r = await execCliCommand('env', ['cat', '--', "/srv/it's"], uri, { timeout: 5_000 });
      expect(r.stdout.trim()).toBe('ok');

      const args = loggedArgs();
      expect(args).toEqual(expect.arrayContaining(['-o', 'BatchMode=yes', '-n', '-p', '2222', 'ana@servidor']));
      // El último argumento es el comando remoto: un solo `&&`, todo entrecomillado.
      expect(args[args.length - 1]).toBe(`cd '/srv/mi app' && 'env' 'cat' '--' '/srv/it'\\''s'`);
    });

    it('el comando remoto no usa control de flujo POSIX ni más de un && (compatible con fish)', async () => {
      await execCliCommand('find', ['.', '-type', 'f'], uri, { timeout: 5_000 });
      const remote = loggedArgs().pop() as string;
      expect(remote).not.toMatch(/\b(if|then|fi|case|esac|for|done)\b/);
      expect(remote.split('&&').length - 1).toBeLessThanOrEqual(1);
    });

    it('usa basename del binario (una ruta local no vale en el remoto)', async () => {
      await execCliCommand('/usr/bin/git', ['status'], uri, { timeout: 5_000 });
      expect(loggedArgs().pop()).toBe(`cd '/srv/mi app' && 'git' 'status'`);
    });

    it('rechaza con stdout y stderr cuando el remoto falla', async () => {
      signal('fail');
      await expect(execCliCommand('ls', [], uri, { timeout: 5_000 })).rejects.toMatchObject({ stdout: 'parcial\n', stderr: 'boom\n' });
    });

    it('rechaza si el remoto no responde dentro del timeout', async () => {
      signal('sleep', '5');
      const started = Date.now();
      await expect(execCliCommand('ls', [], uri, { timeout: 300 })).rejects.toBeDefined();
      expect(Date.now() - started).toBeLessThan(4_000);
    });
  });
});
