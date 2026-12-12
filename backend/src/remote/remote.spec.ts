import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as request from 'supertest';
import { RemoteModule } from './remote.module';
import { SettingsService } from '../settings/settings.service';
import { RemoteService } from './remote.service';

/** El `ssh` del PATH es el falso de test/global-setup.js: deja los argumentos en ssh.log y responde con out.<cmd>. */
describe('RemoteModule (HTTP, ssh falso)', () => {
  let app: INestApplication;
  const fakeDir = join(tmpdir(), 'specui-fake-ssh');
  const set = (name: string, value = '1') => writeFileSync(join(fakeDir, name), value);
  const lastCall = () => readFileSync(join(fakeDir, 'ssh.log'), 'utf8').split('\n').filter(Boolean);
  const http = () => request(app.getHttpServer());
  let cfgDir: string;
  const originalCfg = process.env.SPECUI_SSH_CONFIG;

  beforeAll(async () => {
    cfgDir = mkdtempSync(join(tmpdir(), 'specui-remote-'));
    writeFileSync(join(cfgDir, 'config'), 'Host pi\n  HostName 192.0.2.20\n  User ana\nHost *\n  User nadie\n');
    process.env.SPECUI_SSH_CONFIG = join(cfgDir, 'config');
    const moduleRef = await Test.createTestingModule({ imports: [RemoteModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    rmSync(cfgDir, { recursive: true, force: true });
    if (originalCfg === undefined) delete process.env.SPECUI_SSH_CONFIG; else process.env.SPECUI_SSH_CONFIG = originalCfg;
  });

  afterEach(() => {
    for (const f of ['fail', 'sleep', 'out.pwd', 'out.ls', 'out.printenv', 'out.mkdir']) rmSync(join(fakeDir, f), { force: true });
  });

  it('GET ssh-hosts lista los alias del ~/.ssh/config, sin patrones ni hosts guardados', async () => {
    const { body } = await http().get('/api/remote/ssh-hosts').expect(200);
    expect(body).toEqual({ hosts: [{ alias: 'pi', hostName: '192.0.2.20', user: 'ana' }] });
  });

  describe('hosts guardados en los ajustes', () => {
    const originalSettings = process.env.SPECUI_SETTINGS_PATH;
    let settingsDir: string;

    beforeEach(() => {
      settingsDir = mkdtempSync(join(tmpdir(), 'specui-remote-settings-'));
      process.env.SPECUI_SETTINGS_PATH = join(settingsDir, 'settings.json');
    });
    afterEach(() => {
      rmSync(settingsDir, { recursive: true, force: true });
      process.env.SPECUI_SETTINGS_PATH = originalSettings;
    });

    const save = (sshHosts: { destination: string; label: string }[]) => app.get(SettingsService).update({ remote: { sshHosts } });

    it('se suman a los del config, con su etiqueta y marcados como guardados', async () => {
      save([{ destination: 'ana@192.0.2.10', label: 'Servidor' }, { destination: 'otro.example.lan:2222', label: '' }]);
      const { body } = await http().get('/api/remote/ssh-hosts').expect(200);
      expect(body.hosts).toEqual([
        { alias: 'pi', hostName: '192.0.2.20', user: 'ana' },
        { alias: 'ana@192.0.2.10', label: 'Servidor', source: 'saved' },
        { alias: 'otro.example.lan:2222', source: 'saved' },
      ]);
    });

    it('un guardado igual a un alias del config sale una sola vez, el del config', async () => {
      save([{ destination: 'pi', label: 'Mi Pi' }]);
      const { body } = await http().get('/api/remote/ssh-hosts').expect(200);
      expect(body.hosts).toEqual([{ alias: 'pi', hostName: '192.0.2.20', user: 'ana' }]);
    });

    it('un host guardado es un destino que browse acepta', async () => {
      save([{ destination: 'ana@192.0.2.10:2222', label: 'Servidor' }]);
      set('out.pwd', '/\n');
      await http().get('/api/remote/browse').query({ host: 'ana@192.0.2.10:2222', path: '/' }).expect(200);
    });

    it('con los ajustes ilegibles siguen saliendo los del config', async () => {
      writeFileSync(process.env.SPECUI_SETTINGS_PATH!, '{ roto');
      const { body } = await http().get('/api/remote/ssh-hosts').expect(200);
      expect(body.hosts).toEqual([{ alias: 'pi', hostName: '192.0.2.20', user: 'ana' }]);
    });
  });

  describe('test de conexión', () => {
    const noSshCall = () => rmSync(join(fakeDir, 'ssh.log'), { force: true });

    it('un host que responde da ok con el tiempo, sin conexión maestra persistente y sin cambiar nada (printenv HOME)', async () => {
      noSshCall();
      const { body } = await http().post('/api/remote/test').send({ destination: 'ana@pi:2222' }).expect(201);
      expect(body.ok).toBe(true);
      expect(body.ms).toEqual(expect.any(Number));
      const call = lastCall();
      expect(call).toEqual(expect.arrayContaining(['-p', '2222', 'ana@pi', 'BatchMode=yes', 'ControlMaster=no']));
      expect(call.pop()).toBe(`cd '/' && 'printenv' 'HOME'`);
    });

    it('un fallo sale como resultado (no como 4xx) con la primera línea de lo que dijo ssh', async () => {
      set('fail');
      const { body } = await http().post('/api/remote/test').send({ destination: 'pi' }).expect(201);
      expect(body).toEqual({ ok: false, reason: 'boom' });
    });

    it('un host que no responde a tiempo da el motivo de tiempo agotado', async () => {
      set('sleep', '5');
      const result = await app.get(RemoteService).test('pi', 300);
      expect(result).toEqual({ ok: false, reason: 'Sin respuesta en 0.3 s.' });
    });

    it('un destino no válido da ok:false sin lanzar ssh', async () => {
      for (const destination of ['-oProxyCommand=x', 'host name', 'pi;ls', '', 'pi:0']) {
        noSshCall();
        const { body } = await http().post('/api/remote/test').send({ destination }).expect(201);
        expect(body.ok).toBe(false);
        expect(body.reason).toMatch(/Destino no válido/);
        expect(existsSync(join(fakeDir, 'ssh.log'))).toBe(false);
      }
      const { body } = await http().post('/api/remote/test').send({}).expect(201);
      expect(body.ok).toBe(false);
    });
  });

  describe('browse', () => {
    it('lista solo las subcarpetas, ordenadas y sin ocultas, con la ruta ya resuelta', async () => {
      set('out.pwd', '/srv/app\n');
      set('out.ls', 'zeta/\nfichero.txt\nalfa/\n.oculta/\nenlace/\n');
      const { body } = await http().get('/api/remote/browse').query({ host: 'pi', path: '/srv/./app' }).expect(200);
      expect(body).toEqual({ path: '/srv/app', entries: ['alfa', 'enlace', 'zeta'] });
      expect(lastCall().pop()).toBe(`cd '/srv/app' && 'env' 'LC_ALL=C' 'ls' '-1pL'`);
    });

    it('sin path empieza por la carpeta personal del host', async () => {
      set('out.printenv', '/home/ana\n');
      set('out.pwd', '/home/ana\n');
      set('out.ls', 'proyectos/\n');
      const { body } = await http().get('/api/remote/browse').query({ host: 'ana@pi:2222' }).expect(200);
      expect(body).toEqual({ path: '/home/ana', entries: ['proyectos'] });
      expect(lastCall()).toEqual(expect.arrayContaining(['-p', '2222', 'ana@pi']));
    });

    it('una carpeta vacía devuelve la lista vacía', async () => {
      set('out.pwd', '/vacia\n');
      set('out.ls', '');
      expect((await http().get('/api/remote/browse').query({ host: 'pi', path: '/vacia' }).expect(200)).body).toEqual({ path: '/vacia', entries: [] });
    });

    it('rechaza un host que acabaría como opción de ssh o con caracteres de shell (400, sin llamar a ssh)', async () => {
      for (const host of ['-oProxyCommand=touch /tmp/x', '-F/etc/passwd', 'a b', 'pi;rm -rf /', '$(id)', '', 'pi:99999999', '`x`', 'pi\nx']) {
        await http().get('/api/remote/browse').query({ host, path: '/' }).expect(400);
      }
      await http().get('/api/remote/browse').expect(400);
    });

    it('acepta alias, DNS, IPv4, IPv6 entre corchetes y usuario@host:puerto', async () => {
      set('out.pwd', '/\n');
      for (const host of ['pi', 'pi.example.lan', '192.0.2.20', '[fe80::1]', 'ana@servidor:2222', 'mi_host']) {
        await http().get('/api/remote/browse').query({ host, path: '/' }).expect(200);
      }
    });

    it('rechaza rutas relativas o con saltos de línea', async () => {
      await http().get('/api/remote/browse').query({ host: 'pi', path: 'relativa' }).expect(400);
      await http().get('/api/remote/browse').query({ host: 'pi', path: '/a\n/b' }).expect(400);
    });

    it('un host que falla sale como 400 con el mensaje del remoto', async () => {
      set('fail');
      const res = await http().get('/api/remote/browse').query({ host: 'pi', path: '/' }).expect(400);
      expect(res.body.message).toBe('boom');
    });
  });

  describe('mkdir', () => {
    it('crea la carpeta en el host con un solo mkdir sin shell', async () => {
      await http().post('/api/remote/mkdir').send({ host: 'pi', path: '/srv/nueva' }).expect(201, { ok: true });
      expect(lastCall().pop()).toBe(`cd '/' && 'mkdir' '--' '/srv/nueva'`);
    });

    it('rechaza host o ruta no válidos y propaga el error del remoto', async () => {
      await http().post('/api/remote/mkdir').send({ host: '-oX=y', path: '/srv/x' }).expect(400);
      await http().post('/api/remote/mkdir').send({ host: 'pi', path: 'relativa' }).expect(400);
      await http().post('/api/remote/mkdir').send({}).expect(400);
      set('fail');
      await http().post('/api/remote/mkdir').send({ host: 'pi', path: '/srv/x' }).expect(400);
    });
  });
});
