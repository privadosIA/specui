import { PassThrough, Readable } from 'stream';
import { watchParent } from './parent-watchdog';

describe('watchParent', () => {
  it('sin SPECUI_DESKTOP=1 no hace nada: ni escucha ni sale', () => {
    const stdin = new PassThrough();
    const exit = jest.fn();
    expect(watchParent({}, stdin, exit)).toBe(false);
    expect(watchParent({ SPECUI_DESKTOP: '0' }, stdin, exit)).toBe(false);
    stdin.end();
    expect(stdin.listenerCount('end')).toBe(0);
    expect(exit).not.toHaveBeenCalled();
  });

  it('con SPECUI_DESKTOP=1 se queda activo y sale (0) cuando la entrada se cierra', async () => {
    const stdin = new PassThrough();
    const exit = jest.fn();
    expect(watchParent({ SPECUI_DESKTOP: '1' }, stdin, exit)).toBe(true);
    expect(exit).not.toHaveBeenCalled();
    stdin.write('algo que el backend ignora');
    expect(exit).not.toHaveBeenCalled();
    stdin.end();
    await new Promise(r => setImmediate(r));
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('un flujo que ya termina (la tubería se cierra) también cuenta, y solo sale una vez aunque lleguen end y close', async () => {
    const exit = jest.fn();
    const stdin = Readable.from(['x']);
    watchParent({ SPECUI_DESKTOP: '1' }, stdin, exit);
    await new Promise(r => setTimeout(r, 20));
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('un error del flujo también apaga el proceso', async () => {
    const stdin = new PassThrough();
    const exit = jest.fn();
    watchParent({ SPECUI_DESKTOP: '1' }, stdin, exit);
    stdin.emit('error', new Error('EPIPE'));
    expect(exit).toHaveBeenCalledWith(0);
  });
});
