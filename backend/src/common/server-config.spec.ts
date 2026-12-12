import { readFileSync } from 'fs';
import { join } from 'path';
import { DEFAULT_HOST, DEFAULT_PORT, portAnnouncement, resolveHost, resolveHostWithSource, resolvePort, resolvePortWithSource } from './server-config';

describe('server-config', () => {
  it('usa 3001 y 127.0.0.1 por defecto', () => {
    expect(resolvePort({})).toBe(3001);
    expect(resolveHost({})).toBe('127.0.0.1');
  });

  it('respeta PORT y HOST válidos', () => {
    expect(resolvePort({ PORT: '4000' })).toBe(4000);
    expect(resolveHost({ HOST: '0.0.0.0' })).toBe('0.0.0.0');
  });

  it('ignora un PORT inválido', () => {
    expect(resolvePort({ PORT: 'abc' })).toBe(DEFAULT_PORT);
    expect(resolvePort({ PORT: '70000' })).toBe(DEFAULT_PORT);
    expect(resolveHost({ HOST: '  ' })).toBe(DEFAULT_HOST);
  });

  describe('PORT=0 (puerto libre del sistema)', () => {
    it('es válido desde el entorno y gana a lo guardado', () => {
      expect(resolvePortWithSource({ PORT: '0' }, {})).toEqual({ value: 0, source: 'env' });
      expect(resolvePortWithSource({ PORT: ' 0 ' }, { port: 4010 })).toEqual({ value: 0, source: 'env' });
    });

    it('lo que solo se parece al 0 no vale: sigue cayendo al fichero o al defecto', () => {
      for (const PORT of ['', '  ', '0x0', '00', '0.0', '-0', 'cero']) expect(resolvePort({ PORT }, { port: 4010 })).toBe(4010);
      expect(resolvePort({ PORT: '0x0' })).toBe(DEFAULT_PORT);
    });

    it('un 0 en los ajustes guardados NO vale (el contrato de los ajustes sigue siendo 1–65535)', () => {
      expect(resolvePortWithSource({}, { port: 0 })).toEqual({ value: DEFAULT_PORT, source: 'default' });
    });
  });

  it('la línea de anuncio lleva el puerto real', () => {
    expect(portAnnouncement(4010)).toBe('SPECUI_PORT=4010');
    expect(portAnnouncement(54321)).toMatch(/^SPECUI_PORT=\d+$/);
  });

  describe('con los ajustes guardados', () => {
    it('el entorno manda sobre el fichero, y el fichero sobre el valor por defecto', () => {
      expect(resolvePortWithSource({ PORT: '5000' }, { port: 4010 })).toEqual({ value: 5000, source: 'env' });
      expect(resolvePortWithSource({}, { port: 4010 })).toEqual({ value: 4010, source: 'file' });
      expect(resolvePortWithSource({}, {})).toEqual({ value: DEFAULT_PORT, source: 'default' });
      expect(resolveHostWithSource({ HOST: '0.0.0.0' }, { host: '::1' })).toEqual({ value: '0.0.0.0', source: 'env' });
      expect(resolveHostWithSource({}, { host: '::1' })).toEqual({ value: '::1', source: 'file' });
      expect(resolveHostWithSource({}, {})).toEqual({ value: DEFAULT_HOST, source: 'default' });
    });

    it('un PORT inválido en el entorno cede ante el fichero; un puerto guardado fuera de rango se ignora', () => {
      expect(resolvePort({ PORT: 'abc' }, { port: 4010 })).toBe(4010);
      expect(resolvePort({}, { port: 70000 })).toBe(DEFAULT_PORT);
      expect(resolveHost({ HOST: '  ' }, { host: '  ' })).toBe(DEFAULT_HOST);
    });
  });

  it('el puerto por defecto coincide con el proxy del frontend', () => {
    const proxy = JSON.parse(readFileSync(join(__dirname, '../../../frontend/proxy.conf.json'), 'utf8'));
    expect(proxy['/api'].target).toBe(`http://localhost:${DEFAULT_PORT}`);
  });
});
