import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { listenAndAnnounce } from './listen';

describe('listenAndAnnounce', () => {
  beforeAll(() => Logger.overrideLogger(false));

  it('con puerto 0 el sistema elige uno libre y la línea anuncia ESE, no el 0', async () => {
    const app = await NestFactory.create(AppModule.register('/no/existe'), { logger: false });
    const lines: string[] = [];
    try {
      const port = await listenAndAnnounce(app, 0, '127.0.0.1', l => lines.push(l));
      expect(port).toBeGreaterThan(0);
      expect(lines.join('\n')).toContain(`http://127.0.0.1:${port}`);
      expect(lines).toContain(`SPECUI_PORT=${port}`);
      expect(lines.join('\n')).not.toContain('SPECUI_PORT=0');
      const res = await fetch(`http://127.0.0.1:${port}/api/workdir/check?workdir=relativa`);
      expect(await res.json()).toEqual({ ok: false, reason: 'relative' });
    } finally {
      await app.close();
    }
  });

  it('con un puerto concreto anuncia ese mismo', async () => {
    const probe = await NestFactory.create(AppModule.register('/no/existe'), { logger: false });
    await probe.listen(0, '127.0.0.1');
    const free = (probe.getHttpServer().address() as { port: number }).port;
    await probe.close();
    const app = await NestFactory.create(AppModule.register('/no/existe'), { logger: false });
    const lines: string[] = [];
    try {
      expect(await listenAndAnnounce(app, free, '127.0.0.1', l => lines.push(l))).toBe(free);
      expect(lines).toContain(`SPECUI_PORT=${free}`);
    } finally {
      await app.close();
    }
  });
});
