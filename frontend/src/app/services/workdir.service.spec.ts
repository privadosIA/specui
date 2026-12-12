import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MAX_RECENTS, WorkdirService } from './workdir.service';

function create(): { service: WorkdirService; http: HttpTestingController } {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { service: TestBed.inject(WorkdirService), http: TestBed.inject(HttpTestingController) };
}

describe('WorkdirService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => { TestBed.inject(HttpTestingController).verify(); localStorage.clear(); });

  it('recuerda el último workdir y lo olvida si se vacía', () => {
    const { service } = create();
    expect(service.getInitial()).toBe('');
    service.set('/home/ana/proyecto');
    expect(service.getInitial()).toBe('/home/ana/proyecto');
    service.set('');
    expect(service.getInitial()).toBe('');
  });

  it('los recientes salen el último primero, sin repetir y con un máximo', () => {
    const { service } = create();
    for (let i = 0; i < MAX_RECENTS + 3; i++) service.remember(`/p/${i}`);
    expect(service.recents()).toHaveLength(MAX_RECENTS);
    expect(service.recents()[0]).toBe(`/p/${MAX_RECENTS + 2}`);
    service.remember('/p/5');
    expect(service.recents()[0]).toBe('/p/5');
    expect(service.recents().filter(x => x === '/p/5')).toHaveLength(1);
  });

  it('los recientes sobreviven a una nueva instancia', () => {
    create().service.remember('/a');
    TestBed.resetTestingModule();
    expect(create().service.recents()).toEqual(['/a']);
  });

  it('un valor guardado corrupto se ignora', () => {
    localStorage.setItem('specui:recents', '{no es json');
    expect(create().service.recents()).toEqual([]);
    TestBed.resetTestingModule();
    localStorage.setItem('specui:recents', JSON.stringify([1, '/ok', null]));
    expect(create().service.recents()).toEqual(['/ok']);
  });

  it('sigue funcionando si el almacenamiento falla', () => {
    const { service } = create();
    const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
    expect(() => { service.set('/x'); service.remember('/x'); }).not.toThrow();
    expect(service.recents()).toEqual(['/x']);
    spy.mockRestore();
  });

  it('isPartial distingue una ruta completa de un nombre suelto', () => {
    const { service } = create();
    for (const ok of ['', '/srv/app', 'ssh://ana@host/srv', 'C:\\proyectos', 'D:/x']) expect(service.isPartial(ok)).toBe(false);
    for (const partial of ['proyecto', '../x', 'carpeta/sub']) expect(service.isPartial(partial)).toBe(true);
  });

  it('check llama al backend con el workdir', () => {
    const { service, http } = create();
    let result: unknown;
    service.check('/srv/app').subscribe(r => (result = r));
    const req = http.expectOne(r => r.url === '/api/workdir/check' && r.params.get('workdir') === '/srv/app');
    req.flush({ ok: false, reason: 'not-found' });
    expect(result).toEqual({ ok: false, reason: 'not-found' });
  });
});
