import { TestBed } from '@angular/core/testing';
import { ContextMenuService } from './context-menu.service';

describe('ContextMenuService', () => {
  let service: ContextMenuService;
  beforeEach(() => { TestBed.configureTestingModule({}); service = TestBed.inject(ContextMenuService); });
  afterEach(() => jest.restoreAllMocks());

  it('abre con entradas y cierra; sin entradas no abre nada', () => {
    service.open(1, 2, []);
    expect(service.state()).toBeNull();
    service.open(10, 20, [{ id: 'a', label: 'A', run: () => undefined }]);
    expect(service.state()).toMatchObject({ x: 10, y: 20, origin: null });
    service.close();
    expect(service.state()).toBeNull();
  });

  it('copiar usa el portapapeles y lo dice; si falla, lo dice también', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await service.copy('auth', 'Nombre');
    expect(writeText).toHaveBeenCalledWith('auth');
    expect(service.notice()).toBe('Copiado: nombre');

    writeText.mockRejectedValue(new Error('denegado'));
    document.execCommand = jest.fn().mockReturnValue(false);
    await service.copy('auth', 'Nombre');
    expect(service.notice()).toBe('No se pudo copiar');
  });

  it('sin navigator.clipboard cae al método antiguo', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    document.execCommand = jest.fn().mockReturnValue(true);
    await service.copy('x', 'Ruta');
    expect(document.execCommand).toHaveBeenCalledWith('copy');
    expect(service.notice()).toBe('Copiado: ruta');
  });
});
