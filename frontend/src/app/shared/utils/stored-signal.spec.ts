import { Injector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { parseFlags, storedSignal } from './stored-signal';

describe('storedSignal', () => {
  beforeEach(() => localStorage.clear());

  const create = <T>(key: string, fallback: T, parse: (v: unknown) => T | null) =>
    runInInjectionContext(TestBed.inject(Injector), () => storedSignal(key, fallback, parse));

  it('usa el valor por defecto si no hay nada guardado', () => {
    expect(create('k', { a: true }, parseFlags)()).toEqual({ a: true });
  });

  it('guarda cada cambio y lo recupera en la siguiente', () => {
    const s = create<Record<string, boolean>>('k', {}, parseFlags);
    s.set({ pending: true });
    TestBed.tick();
    expect(JSON.parse(localStorage.getItem('k')!)).toEqual({ pending: true });
    TestBed.resetTestingModule();
    expect(create<Record<string, boolean>>('k', {}, parseFlags)()).toEqual({ pending: true });
  });

  it('ignora lo guardado si está corrupto o no es válido', () => {
    localStorage.setItem('k', '{roto');
    expect(create('k', { x: false }, parseFlags)()).toEqual({ x: false });
    localStorage.setItem('k', '[1,2]');
    expect(create('k', { x: false }, parseFlags)()).toEqual({ x: false });
  });

  it('funciona aunque el almacenamiento falle', () => {
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
    const s = create<Record<string, boolean>>('k', {}, parseFlags);
    s.set({ a: true });
    expect(() => TestBed.tick()).not.toThrow();
    expect(s()).toEqual({ a: true });
    spy.mockRestore();
  });

  it('parseFlags se queda solo con los booleanos', () => {
    expect(parseFlags({ a: true, b: 'no', c: false })).toEqual({ a: true, c: false });
    expect(parseFlags(null)).toBeNull();
    expect(parseFlags('x')).toBeNull();
  });
});
