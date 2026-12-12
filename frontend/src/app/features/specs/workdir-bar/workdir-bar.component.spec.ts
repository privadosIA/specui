import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { DesktopService } from '../../../services/desktop.service';
import { WorkdirBarComponent } from './workdir-bar.component';

@Component({
  selector: 'app-host',
  imports: [WorkdirBarComponent],
  template: `<app-workdir-bar workdir="/p" state="valid" (workdirChange)="chosen.push($event)" (browseRemote)="remote = remote + 1" />`,
})
class HostComponent { chosen: string[] = []; remote = 0; }

const setTauri = (value: boolean | undefined) => { (window as unknown as { isTauri?: boolean }).isTauri = value; };

function render(): { fixture: ComponentFixture<HostComponent>; el: HTMLElement; host: HostComponent } {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement, host: fixture.componentInstance };
}
const buttons = (el: HTMLElement) => [...el.querySelectorAll('button')].map(b => b.textContent!.trim());

describe('WorkdirBarComponent: «Carpeta local»', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });
  afterEach(() => { setTauri(undefined); jest.restoreAllMocks(); });

  it('en un navegador normal no hay botón de carpeta local (solo «Carpeta remota»)', () => {
    setTauri(undefined);
    const { el } = render();
    expect(buttons(el)).not.toContain('Carpeta local');
    expect(buttons(el)).toContain('Carpeta remota');
  });

  it('dentro de la app aparece, con texto y con icono de carpeta, antes de «Carpeta remota»', () => {
    setTauri(true);
    const { el } = render();
    const labels = buttons(el);
    expect(labels).toContain('Carpeta local');
    expect(labels.indexOf('Carpeta local')).toBeLessThan(labels.indexOf('Carpeta remota'));
    const button = [...el.querySelectorAll('button')].find(b => b.textContent!.includes('Carpeta local'))!;
    expect(button.querySelector('svg')).toBeTruthy();
  });

  it('al pulsarlo, la carpeta elegida sale como cambio de proyecto', async () => {
    setTauri(true);
    jest.spyOn(TestBed.inject(DesktopService), 'pickFolder').mockResolvedValue('/Users/ana/proyecto');
    const { el, host } = render();
    [...el.querySelectorAll('button')].find(b => b.textContent!.includes('Carpeta local'))!.click();
    await Promise.resolve(); await Promise.resolve();
    expect(host.chosen).toEqual(['/Users/ana/proyecto']);
  });

  it('cancelar el diálogo no cambia nada', async () => {
    setTauri(true);
    jest.spyOn(TestBed.inject(DesktopService), 'pickFolder').mockResolvedValue(null);
    const { el, host } = render();
    [...el.querySelectorAll('button')].find(b => b.textContent!.includes('Carpeta local'))!.click();
    await Promise.resolve(); await Promise.resolve();
    expect(host.chosen).toEqual([]);
  });

  it('«Carpeta remota» sigue funcionando igual en la app', () => {
    setTauri(true);
    const { el, host } = render();
    [...el.querySelectorAll('button')].find(b => b.textContent!.includes('Carpeta remota'))!.click();
    expect(host.remote).toBe(1);
  });
});
