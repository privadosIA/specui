import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ContextMenuService } from '../../services/context-menu.service';
import { MenuItem } from '../utils/context-menu';
import { ContextMenuDirective, ContextMenuRequest } from './context-menu.directive';

@Component({
  selector: 'app-host',
  imports: [ContextMenuDirective],
  template: `<div class="outer" (contextmenu)="outer = outer + 1"><button class="row" (appContextMenu)="onRequest($event)">fila</button><span class="plain">sin menú</span></div>`,
})
class HostComponent {
  outer = 0;
  items: MenuItem[] = [{ id: 'a', label: 'A', run: () => undefined }];
  requests: ContextMenuRequest[] = [];
  onRequest(r: ContextMenuRequest): void { this.requests.push(r); r.show(this.items); }
}

function setup(): { fixture: ComponentFixture<HostComponent>; host: HostComponent; menu: ContextMenuService; row: HTMLButtonElement } {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  return { fixture, host: fixture.componentInstance, menu: TestBed.inject(ContextMenuService), row: fixture.nativeElement.querySelector('.row') };
}

const right = (el: Element, x = 120, y = 80) => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }); el.dispatchEvent(e); return e; };
const key = (el: Element, k: string, shift = false) => { const e = new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e; };

describe('ContextMenuDirective', () => {
  it('con entradas: abre el menú en el puntero, impide el del navegador y corta la propagación', () => {
    const { host, menu, row } = setup();
    const e = right(row, 120, 80);
    expect(e.defaultPrevented).toBe(true);
    expect(host.outer).toBe(0);
    expect(menu.state()).toMatchObject({ x: 120, y: 80, origin: row });
    expect(menu.state()!.items.map(i => i.id)).toEqual(['a']);
  });

  it('sin entradas: no hace nada, deja el menú del navegador y la propagación sigue', () => {
    const { host, menu, row } = setup();
    host.items = [];
    const e = right(row);
    expect(e.defaultPrevented).toBe(false);
    expect(host.outer).toBe(1);
    expect(menu.state()).toBeNull();
  });

  it('fuera de un elemento con la directiva, el menú del navegador sigue', () => {
    const { fixture, host, menu } = setup();
    const e = right(fixture.nativeElement.querySelector('.plain'));
    expect(e.defaultPrevented).toBe(false);
    expect(host.requests).toHaveLength(0);
    expect(menu.state()).toBeNull();
  });

  it('Shift+F10 y la tecla de menú abren el menú junto al elemento y devuelven el foco a él', () => {
    const { menu, row } = setup();
    expect(key(row, 'F10', true).defaultPrevented).toBe(true);
    expect(menu.state()?.origin).toBe(row);
    menu.close();
    key(row, 'ContextMenu');
    expect(menu.state()?.origin).toBe(row);
  });

  it('F10 sin Mayús y otras teclas no abren nada', () => {
    const { host, menu, row } = setup();
    expect(key(row, 'F10').defaultPrevented).toBe(false);
    key(row, 'a'); key(row, 'Enter');
    expect(host.requests).toHaveLength(0);
    expect(menu.state()).toBeNull();
  });

  it('un clic derecho sobre un hijo enfocable usa ese hijo como origen', () => {
    const { menu, row } = setup();
    const inner = document.createElement('button');
    row.appendChild(inner);
    right(inner);
    expect(menu.state()?.origin).toBe(inner);
  });
});
