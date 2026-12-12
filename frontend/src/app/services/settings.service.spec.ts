import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SettingsResponse } from '../shared/models';
import { SettingsService } from './settings.service';

const RESPONSE: SettingsResponse = {
  settings: { version: 1, server: { port: 4010 }, remote: { sshHosts: [] } },
  server: { port: { stored: 4010, effective: 4010, source: 'file' }, host: { effective: '127.0.0.1', source: 'default' } },
  path: '/home/ana/.specui/settings.json',
};

function create(): { service: SettingsService; http: HttpTestingController } {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { service: TestBed.inject(SettingsService), http: TestBed.inject(HttpTestingController) };
}

describe('SettingsService', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('carga los ajustes y deja de estar cargando', () => {
    const { service, http } = create();
    service.load();
    expect(service.loading()).toBe(true);
    http.expectOne('/api/settings').flush(RESPONSE);
    expect(service.loading()).toBe(false);
    expect(service.settings()).toEqual(RESPONSE);
    expect(service.loadError()).toBeNull();
  });

  it('un error de carga deja el motivo y ningún dato', () => {
    const { service, http } = create();
    service.load();
    http.expectOne('/api/settings').flush({ message: 'no se puede leer' }, { status: 500, statusText: 'Error' });
    expect(service.loading()).toBe(false);
    expect(service.loadError()).toBe('no se puede leer');
    expect(service.settings()).toBeNull();
  });

  it('sin servidor, el motivo lo dice', () => {
    const { service, http } = create();
    service.load();
    http.expectOne('/api/settings').flush(null, { status: 504, statusText: 'Gateway Timeout' });
    expect(service.loadError()).toMatch(/servidor en marcha/);
  });

  it('guardar envía el parche y deja lo que devuelve el servidor', () => {
    const { service, http } = create();
    const patch = { server: { port: 4010, host: null }, remote: { sshHosts: [] } };
    let got: SettingsResponse | undefined;
    service.save(patch).subscribe(r => (got = r));
    const req = http.expectOne('/api/settings');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(patch);
    req.flush(RESPONSE);
    expect(got).toEqual(RESPONSE);
    expect(service.settings()).toEqual(RESPONSE);
  });

  it('un 400 del servidor trae el campo afectado, y los ajustes anteriores se conservan', () => {
    const { service, http } = create();
    service.settings.set(RESPONSE);
    let error: HttpErrorResponse | undefined;
    service.save({ server: { port: 4010, host: null }, remote: { sshHosts: [] } }).subscribe({ error: e => (error = e) });
    http.expectOne('/api/settings').flush({ message: 'Puerto no válido', field: 'server.port' }, { status: 400, statusText: 'Bad Request' });
    expect(service.saveError(error!)).toEqual({ message: 'Puerto no válido', field: 'server.port' });
    expect(service.settings()).toEqual(RESPONSE);
  });
});
