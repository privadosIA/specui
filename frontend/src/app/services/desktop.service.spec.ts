import { TestBed } from '@angular/core/testing';
import { DesktopService } from './desktop.service';

const open = jest.fn();
jest.mock('@tauri-apps/plugin-dialog', () => ({ open: (...args: unknown[]) => open(...args) }));

const setTauri = (value: boolean | undefined) => { (window as unknown as { isTauri?: boolean }).isTauri = value; };

describe('DesktopService', () => {
  let service: DesktopService;
  beforeEach(() => { open.mockReset(); setTauri(undefined); service = TestBed.inject(DesktopService); });
  afterEach(() => setTauri(undefined));

  it('en un navegador normal no es escritorio', () => {
    expect(service.isDesktop()).toBe(false);
  });

  it('dentro de la app (window.isTauri) sí, y se evalúa en cada llamada', () => {
    setTauri(true);
    expect(service.isDesktop()).toBe(true);
    setTauri(false);
    expect(service.isDesktop()).toBe(false);
  });

  it('fuera de la app, pickFolder no abre nada ni descarga el plugin', async () => {
    expect(await service.pickFolder()).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });

  it('dentro de la app, pickFolder abre el diálogo de CARPETAS (una sola) y devuelve la ruta absoluta', async () => {
    setTauri(true);
    open.mockResolvedValue('/Users/ana/proyecto');
    expect(await service.pickFolder()).toBe('/Users/ana/proyecto');
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ directory: true, multiple: false }));
  });

  it('cancelar el diálogo da null', async () => {
    setTauri(true);
    open.mockResolvedValue(null);
    expect(await service.pickFolder()).toBeNull();
  });

  it('lo que no es una cadena con contenido también es null (p. ej. una lista, o vacío)', async () => {
    setTauri(true);
    for (const value of [['/a'], '', undefined, 3]) {
      open.mockResolvedValue(value);
      expect(await service.pickFolder()).toBeNull();
    }
  });
});
