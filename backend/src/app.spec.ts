import { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as request from 'supertest';
import { AppModule, defaultFrontendDist } from './app.module';
import { configureApp } from './app.setup';

async function createApp(frontendDist: string): Promise<INestApplication> {
  // NestFactory (como main.ts), no Test.createTestingModule: ServeStaticModule elige su loader según el adaptador HTTP
  // y en el módulo de test todavía no está asignado al compilar.
  const app = await NestFactory.create(AppModule.register(frontendDist), { logger: false });
  configureApp(app);
  await app.init();
  return app;
}

describe('AppModule (servidor completo)', () => {
  let root: string;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'specui-app-'));
    mkdirSync(join(root, 'dist'));
    writeFileSync(join(root, 'dist', 'index.html'), '<!doctype html><title>SpecUI</title>');
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('el build por defecto es el de frontend/dist/specui-frontend, y FRONTEND_DIST lo sustituye', () => {
    expect(defaultFrontendDist({})).toMatch(/frontend\/dist\/specui-frontend\/browser$/);
    expect(defaultFrontendDist({ FRONTEND_DIST: '/x/y' })).toBe('/x/y');
  });

  describe('con build del frontend', () => {
    let app: INestApplication;
    beforeAll(async () => { app = await createApp(join(root, 'dist')); });
    afterAll(() => app.close());

    it('sirve la aplicación en la raíz', async () => {
      const res = await request(app.getHttpServer()).get('/').expect(200);
      expect(res.text).toContain('<title>SpecUI</title>');
    });

    it('cualquier ruta que no es de la API cae al index.html de la SPA', async () => {
      const res = await request(app.getHttpServer()).get('/specs/algo').expect(200);
      expect(res.text).toContain('<title>SpecUI</title>');
    });

    it('una ruta de API desconocida responde error HTTP, no el HTML', async () => {
      const res = await request(app.getHttpServer()).get('/api/inexistente').expect(404);
      expect(res.text).not.toContain('<title>SpecUI</title>');
      expect(res.headers['content-type']).toMatch(/json/);
    });

    it('todos los módulos de la API están registrados (400 por falta de parámetros, no 404)', async () => {
      await request(app.getHttpServer()).get('/api/specs/overview').expect(400);
      await request(app.getHttpServer()).get('/api/git/file-history').expect(400);
      await request(app.getHttpServer()).get('/api/remote/browse').expect(400);
      await request(app.getHttpServer()).get('/api/remote/ssh-hosts').expect(200);
      await request(app.getHttpServer()).get('/api/workdir/check').expect(200);
    });

    it('la API responde desde el mismo puerto', async () => {
      await request(app.getHttpServer()).get('/api/workdir/check').query({ workdir: root }).expect(200, { ok: true });
    });

    it('rechaza con 403 una petición con Origin ajeno, también POST simple', async () => {
      await request(app.getHttpServer()).get('/api/workdir/check').set('Origin', 'http://evil.example').expect(403);
      await request(app.getHttpServer()).post('/api/workdir/check').set('Origin', 'http://evil.example').type('text/plain').send('x').expect(403);
    });

    it('acepta el Origin del servidor de desarrollo y devuelve cabeceras CORS', async () => {
      const res = await request(app.getHttpServer()).get('/api/workdir/check').query({ workdir: root }).set('Origin', 'http://localhost:4200').expect(200);
      expect(res.headers['access-control-allow-origin']).toBe('http://localhost:4200');
    });

    it('no devuelve cabeceras CORS a quien no manda Origin', async () => {
      const res = await request(app.getHttpServer()).get('/api/workdir/check').query({ workdir: root }).expect(200);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('sin build del frontend', () => {
    let app: INestApplication;
    beforeAll(async () => { app = await createApp(join(root, 'no-existe')); });
    afterAll(() => app.close());

    it('solo sirve la API', async () => {
      await request(app.getHttpServer()).get('/api/workdir/check').query({ workdir: root }).expect(200, { ok: true });
      await request(app.getHttpServer()).get('/').expect(404);
    });
  });
});
