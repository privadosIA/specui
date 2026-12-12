import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => { localStorage.clear(); document.documentElement.removeAttribute('data-theme'); });

  function create(): ThemeService {
    TestBed.resetTestingModule();
    const service = TestBed.inject(ThemeService);
    TestBed.tick();
    return service;
  }

  it('por defecto sigue al sistema: sin data-theme', () => {
    const service = create();
    expect(service.mode()).toBe('system');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('cycle recorre sistema → claro → oscuro → sistema y lo refleja en <html>', () => {
    const service = create();
    service.cycle(); TestBed.tick();
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    service.cycle(); TestBed.tick();
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    service.cycle(); TestBed.tick();
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('recuerda la elección en el navegador', () => {
    const service = create();
    service.cycle(); TestBed.tick();
    expect(localStorage.getItem('specui:theme')).toBe('light');
    expect(create().mode()).toBe('light');
  });

  it('un valor guardado no válido se ignora', () => {
    localStorage.setItem('specui:theme', 'fucsia');
    expect(create().mode()).toBe('system');
  });

  it('resolved da claro u oscuro, siguiendo al sistema con `system`', () => {
    const service = create();
    expect(service.resolved()).toBe('light');
    service.mode.set('dark');
    expect(service.resolved()).toBe('dark');
    service.mode.set('light');
    expect(service.resolved()).toBe('light');
  });
});
