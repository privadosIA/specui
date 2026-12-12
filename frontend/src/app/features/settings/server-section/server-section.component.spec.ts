import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SettingsDraft, SettingsDraftErrors, SettingsResponse } from '../../../shared/models';
import { ServerSectionComponent } from './server-section.component';

const INFO: SettingsResponse['server'] = {
  port: { stored: 4010, effective: 4010, source: 'file' },
  host: { effective: '127.0.0.1', source: 'default' },
};

@Component({
  selector: 'app-host',
  imports: [ServerSectionComponent],
  template: `<app-server-section [server]="server" [info]="info" [errors]="errors" [desktop]="desktop()" (serverChange)="changes.push($event)" />`,
})
class HostComponent {
  server: SettingsDraft['server'] = { port: '4010', host: '' };
  info = INFO;
  errors: SettingsDraftErrors = { hosts: [] };
  desktop = signal(false);
  changes: SettingsDraft['server'][] = [];
}

describe('ServerSectionComponent: dentro de la app de escritorio', () => {
  function render(desktop: boolean) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.desktop.set(desktop);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('en el navegador los campos se pueden editar y avisa de que se aplican al reiniciar', () => {
    const { el } = render(false);
    expect(el.querySelector<HTMLInputElement>('#srv-port')!.disabled).toBe(false);
    expect(el.querySelector<HTMLInputElement>('#srv-host')!.disabled).toBe(false);
    expect(el.textContent).toContain('al reiniciar el backend');
    expect(el.textContent).not.toContain('aplicación de escritorio');
  });

  it('en la app explica que la gestiona ella y bloquea puerto e interfaz, sin tocar lo guardado', () => {
    const { fixture, el } = render(true);
    expect(el.textContent).toContain('aplicación de escritorio');
    expect(el.textContent).toContain('gestiona el puerto y la interfaz');
    expect(el.querySelector<HTMLInputElement>('#srv-port')!.disabled).toBe(true);
    expect(el.querySelector<HTMLInputElement>('#srv-host')!.disabled).toBe(true);
    expect(el.querySelector<HTMLInputElement>('#srv-port')!.value).toBe('4010');
    expect(el.textContent).not.toContain('Al reiniciar:');
    expect(el.textContent).not.toContain('variable de entorno');
    expect(fixture.componentInstance.changes).toEqual([]);
  });
});
