import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import * as request from 'supertest';
import { SettingsModule } from './settings.module';

describe('SettingsModule (HTTP, fichero temporal)', () => {
  let app: INestApplication;
  let dir: string;
  let file: string;
  const original = { path: process.env.SPECUI_SETTINGS_PATH, port: process.env.PORT, host: process.env.HOST };
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [SettingsModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'specui-settings-'));
    file = join(dir, 'nueva', 'settings.json'); // la carpeta no existe: la crea el guardado
    process.env.SPECUI_SETTINGS_PATH = file;
    delete process.env.PORT;
    delete process.env.HOST;
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    for (const [key, value] of [['SPECUI_SETTINGS_PATH', original.path], ['PORT', original.port], ['HOST', original.host]] as const) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });

  it('primer arranque: devuelve los valores por defecto y no crea ningún fichero', async () => {
    const { body } = await http().get('/api/settings').expect(200);
    expect(body.settings).toEqual({ version: 1, server: {}, remote: { sshHosts: [] } });
    expect(body.server.port).toEqual({ effective: 3001, source: 'default' });
    expect(body.server.host).toEqual({ effective: '127.0.0.1', source: 'default' });
    expect(body.path).toBe(file);
    expect(body.warning).toBeUndefined();
    expect(existsSync(file)).toBe(false);
  });

  it('guarda, relee, y el fichero queda legible solo por su dueño (carpeta 0700, fichero 0600) y sin restos temporales', async () => {
    const saved = { server: { port: 4010 }, remote: { sshHosts: [{ destination: 'ana@192.0.2.10', label: 'Servidor' }] } };
    const put = await http().put('/api/settings').send(saved).expect(200);
    expect(put.body.server.port).toEqual({ stored: 4010, effective: 4010, source: 'file' });

    const onDisk = JSON.parse(readFileSync(file, 'utf8'));
    expect(onDisk).toEqual({ version: 1, server: { port: 4010 }, remote: { sshHosts: [{ destination: 'ana@192.0.2.10', label: 'Servidor' }] } });
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(statSync(dirname(file)).mode & 0o777).toBe(0o700);
    expect(readdirSync(dirname(file))).toEqual(['settings.json']);

    const { body } = await http().get('/api/settings').expect(200);
    expect(body.settings.remote.sshHosts).toHaveLength(1);
  });

  it('guardar una sección deja la otra como estaba', async () => {
    await http().put('/api/settings').send({ server: { port: 4010 }, remote: { sshHosts: [{ destination: 'pi', label: 'Pi' }] } }).expect(200);
    await http().put('/api/settings').send({ remote: { sshHosts: [] } }).expect(200);
    const { body } = await http().get('/api/settings').expect(200);
    expect(body.settings).toEqual({ version: 1, server: { port: 4010 }, remote: { sshHosts: [] } });
  });

  it('un valor inválido es 400 con el campo, y el fichero no cambia', async () => {
    await http().put('/api/settings').send({ server: { port: 4010 } }).expect(200);
    const before = readFileSync(file, 'utf8');
    const res = await http().put('/api/settings').send({ server: { port: 70000 }, remote: { sshHosts: [{ destination: 'pi', label: '' }] } }).expect(400);
    expect(res.body.field).toBe('server.port');
    const bad = await http().put('/api/settings').send({ remote: { sshHosts: [{ destination: '-oProxyCommand=x', label: '' }] } }).expect(400);
    expect(bad.body.field).toBe('remote.sshHosts[0].destination');
    expect(readFileSync(file, 'utf8')).toBe(before);
  });

  it('ignora lo que no es un ajuste: no guarda contraseñas ni campos desconocidos', async () => {
    await http().put('/api/settings').send({ server: { port: 4010, password: 'x' }, secret: 'y', remote: { sshHosts: [{ destination: 'pi', label: '', password: 'z' }] } }).expect(200);
    const text = readFileSync(file, 'utf8');
    expect(text).not.toMatch(/password|secret|"x"|"y"|"z"/);
  });

  it('el entorno manda sobre lo guardado y la respuesta lo dice', async () => {
    await http().put('/api/settings').send({ server: { port: 4010, host: '0.0.0.0' } }).expect(200);
    process.env.PORT = '5000';
    process.env.HOST = '127.0.0.1';
    const { body } = await http().get('/api/settings').expect(200);
    expect(body.server.port).toEqual({ stored: 4010, effective: 5000, source: 'env' });
    expect(body.server.host).toEqual({ stored: '0.0.0.0', effective: '127.0.0.1', source: 'env' });
  });
});

describe('SettingsModule con un fichero ya existente y roto', () => {
  let app: INestApplication;
  let dir: string;
  const original = process.env.SPECUI_SETTINGS_PATH;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [SettingsModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });
  afterAll(async () => { await app.close(); });
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'specui-settings-')); process.env.SPECUI_SETTINGS_PATH = join(dir, 'settings.json'); });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    if (original === undefined) delete process.env.SPECUI_SETTINGS_PATH; else process.env.SPECUI_SETTINGS_PATH = original;
  });

  it('JSON corrupto: valores por defecto con aviso, y el fichero no se toca hasta que se guarda', async () => {
    const file = join(dir, 'settings.json');
    writeFileSync(file, '{ esto no es json');
    const { body } = await request(app.getHttpServer()).get('/api/settings').expect(200);
    expect(body.settings).toEqual({ version: 1, server: {}, remote: { sshHosts: [] } });
    expect(body.warning).toMatch(/no es un JSON válido/);
    expect(readFileSync(file, 'utf8')).toBe('{ esto no es json');

    await request(app.getHttpServer()).put('/api/settings').send({ server: { port: 4010 } }).expect(200);
    expect(JSON.parse(readFileSync(file, 'utf8')).server.port).toBe(4010);
  });

  it('un valor roto dentro de un JSON válido: aprovecha el resto y avisa', async () => {
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ server: { port: 99999 }, remote: { sshHosts: [{ destination: 'pi', label: 'Pi' }] } }));
    const { body } = await request(app.getHttpServer()).get('/api/settings').expect(200);
    expect(body.settings.server).toEqual({});
    expect(body.settings.remote.sshHosts).toHaveLength(1);
    expect(body.warning).toMatch(/valores no válidos/);
  });
});
