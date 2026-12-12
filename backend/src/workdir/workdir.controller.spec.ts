import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, realpathSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as request from 'supertest';
import { WorkdirModule } from './workdir.module';

describe('GET /api/workdir/check', () => {
  let app: INestApplication;
  let dir: string;

  beforeAll(async () => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'specui-ctl-')));
    const moduleRef = await Test.createTestingModule({ imports: [WorkdirModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('ok para un directorio válido', async () => {
    await request(app.getHttpServer()).get('/api/workdir/check').query({ workdir: dir }).expect(200, { ok: true });
  });

  it('explica el motivo si no es válido, sin 4xx', async () => {
    await request(app.getHttpServer()).get('/api/workdir/check').query({ workdir: join(dir, 'x') }).expect(200, { ok: false, reason: 'not-found' });
    await request(app.getHttpServer()).get('/api/workdir/check').query({ workdir: 'relativa' }).expect(200, { ok: false, reason: 'relative' });
    await request(app.getHttpServer()).get('/api/workdir/check').expect(200, { ok: false, reason: 'empty' });
  });
});
