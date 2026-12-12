import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SpecsManagerService } from './specs-manager.service';

describe('SpecsManagerService', () => {
  let service: SpecsManagerService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(SpecsManagerService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('overview pide fresh=1 solo cuando se pide releer', () => {
    service.overview('/p').subscribe();
    expect(http.expectOne(r => r.url === '/api/specs/overview').request.params.has('fresh')).toBe(false);
    service.overview('/p', true).subscribe();
    expect(http.expectOne(r => r.url === '/api/specs/overview').request.params.get('fresh')).toBe('1');
  });

  it('note pide la ruta de la nota y devuelve su texto, solo con GET (una nota no se guarda)', () => {
    let got: unknown;
    service.note('/p', 'openspec/changes/idea.md').subscribe(n => (got = n));
    const req = http.expectOne(r => r.url === '/api/specs/note');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('workdir')).toBe('/p');
    expect(req.request.params.get('path')).toBe('openspec/changes/idea.md');
    req.flush({ path: 'openspec/changes/idea.md', content: '# Idea', mtimeMs: 1, truncated: false });
    expect(got).toEqual({ path: 'openspec/changes/idea.md', content: '# Idea', mtimeMs: 1, truncated: false });
  });

  it('change manda id y si está archivado', () => {
    service.change('/p', '2026-01-01-x', true).subscribe();
    const req = http.expectOne(r => r.url === '/api/specs/change');
    expect(req.request.params.get('id')).toBe('2026-01-01-x');
    expect(req.request.params.get('archived')).toBe('true');
  });

  it('setTask identifica la tarea por línea y texto (no por mtime)', () => {
    service.setTask('/p', { capability: 'auth' }, { line: 3, text: '1.1 Revisar' }, true).subscribe();
    const req = http.expectOne('/api/specs/tasks');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ workdir: '/p', capability: 'auth', line: 3, text: '1.1 Revisar', checked: true });
  });

  it('search manda la consulta y el ámbito', () => {
    service.search('/p', 'model', 'archive').subscribe();
    const req = http.expectOne(r => r.url === '/api/specs/search');
    expect(req.request.params.get('q')).toBe('model');
    expect(req.request.params.get('scope')).toBe('archive');
  });
});
