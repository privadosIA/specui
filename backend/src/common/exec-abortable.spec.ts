import { execAbortable } from './exec-abortable';

describe('execAbortable', () => {
  it('devuelve stdout y stderr', async () => {
    const r = await execAbortable('echo hola; echo adios 1>&2', { cwd: process.cwd(), timeout: 5_000 });
    expect(r.stdout.trim()).toBe('hola');
    expect(r.stderr.trim()).toBe('adios');
  });

  it('rechaza si el comando falla', async () => {
    await expect(execAbortable('exit 3', { cwd: process.cwd(), timeout: 5_000 })).rejects.toBeDefined();
  });

  it('mata el árbol de procesos al superar el timeout', async () => {
    const started = Date.now();
    await expect(execAbortable('sleep 30 && echo nunca', { cwd: process.cwd(), timeout: 300 })).rejects.toBeDefined();
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('aborta con la señal', async () => {
    const ctrl = new AbortController();
    const p = execAbortable('sleep 30', { cwd: process.cwd(), timeout: 20_000, signal: ctrl.signal });
    setTimeout(() => ctrl.abort(), 100);
    await expect(p).rejects.toBeDefined();
  });
});
