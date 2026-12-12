import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ContextMenuService } from '../../../services/context-menu.service';
import { MenuItem } from '../../utils/context-menu';
import { CONTEXT_MENU_QUOTES } from './context-menu-quotes';
import { ContextMenuHostComponent } from './context-menu-host.component';

const calls: string[] = [];
const item = (id: string, over: Partial<MenuItem> = {}): MenuItem => ({ id, label: id.toUpperCase(), run: () => { calls.push(id); }, ...over });

async function open(items: MenuItem[], origin: HTMLElement | null = null): Promise<{ fixture: ComponentFixture<ContextMenuHostComponent>; el: HTMLElement; menu: ContextMenuService }> {
  const fixture = TestBed.createComponent(ContextMenuHostComponent);
  const menu = TestBed.inject(ContextMenuService);
  fixture.detectChanges();
  menu.open(100, 100, items, origin);
  fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); await fixture.whenStable();
  return { fixture, el: fixture.nativeElement, menu };
}

const entries = (el: HTMLElement) => [...el.querySelectorAll<HTMLButtonElement>('[role=menuitem]')];
const key = (el: Element, k: string) => { const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e; };

describe('ContextMenuHostComponent', () => {
  beforeEach(() => { calls.length = 0; });

  it('pinta un menú accesible: role="menu", entradas habilitadas y raya donde se pide', async () => {
    const { el } = await open([item('a'), item('b', { separatorBefore: true }), item('c', { disabled: true, hint: 'actual' })]);
    expect(el.querySelector('[role=menu]')).toBeTruthy();
    expect(entries(el).map(e => e.querySelector('.label')!.textContent)).toEqual(['A', 'B', 'C']);
    expect(el.querySelectorAll('[role=separator]')).toHaveLength(1);
    expect(entries(el)[2].disabled).toBe(true);
    expect(entries(el)[2].textContent).toContain('actual');
  });

  it('la primera entrada habilitada recibe el foco y es la única en el orden de tabulación', async () => {
    const { el } = await open([item('a', { disabled: true }), item('b'), item('c')]);
    expect(document.activeElement).toBe(entries(el)[1]);
    expect(entries(el).map(e => e.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('acaba con una cita no interactiva: oculta a los lectores, sin foco, de la lista cerrada y ni un menuitem', async () => {
    const { el } = await open([item('a')]);
    const quote = el.querySelector<HTMLElement>('.quote')!;
    expect(quote.getAttribute('aria-hidden')).toBe('true');
    expect(quote.tabIndex).toBe(-1);
    expect(quote.getAttribute('role')).toBeNull();
    expect(CONTEXT_MENU_QUOTES).toContain(quote.textContent!.trim());
    expect(entries(el)).toHaveLength(1);
  });

  it('las flechas recorren las entradas (saltan lo deshabilitado y dan la vuelta); Inicio y Fin van a los extremos', async () => {
    const { el } = await open([item('a'), item('b', { disabled: true }), item('c')]);
    const panel = el.querySelector('[role=menu]')!;
    key(panel, 'ArrowDown'); expect(document.activeElement).toBe(entries(el)[2]);
    key(panel, 'ArrowDown'); expect(document.activeElement).toBe(entries(el)[0]);
    key(panel, 'ArrowUp'); expect(document.activeElement).toBe(entries(el)[2]);
    key(panel, 'Home'); expect(document.activeElement).toBe(entries(el)[0]);
    key(panel, 'End'); expect(document.activeElement).toBe(entries(el)[2]);
  });

  it('Intro ejecuta la entrada activa y cierra el menú', async () => {
    const { fixture, el, menu } = await open([item('a'), item('b')]);
    const panel = el.querySelector('[role=menu]')!;
    key(panel, 'ArrowDown');
    key(panel, 'Enter');
    fixture.detectChanges();
    expect(calls).toEqual(['b']);
    expect(menu.state()).toBeNull();
    expect(el.querySelector('[role=menu]')).toBeNull();
  });

  it('un clic en una entrada la ejecuta; una deshabilitada no hace nada', async () => {
    const { el, menu } = await open([item('a', { disabled: true }), item('b')]);
    entries(el)[0].click();
    expect(calls).toEqual([]);
    expect(menu.state()).not.toBeNull();
    entries(el)[1].click();
    expect(calls).toEqual(['b']);
  });

  it('Esc cierra y devuelve el foco al elemento que lo abrió', async () => {
    const origin = document.createElement('button'); document.body.appendChild(origin);
    const { fixture, el, menu } = await open([item('a')], origin);
    key(el.querySelector('[role=menu]')!, 'Escape');
    fixture.detectChanges();
    expect(menu.state()).toBeNull();
    expect(document.activeElement).toBe(origin);
    origin.remove();
  });

  it('Tab cierra el menú (no deja el foco atrapado)', async () => {
    const { el, menu } = await open([item('a')]);
    key(el.querySelector('[role=menu]')!, 'Tab');
    expect(menu.state()).toBeNull();
  });

  it('un clic fuera lo cierra; uno dentro, no', async () => {
    const { fixture, el, menu } = await open([item('a')]);
    el.querySelector('[role=menu]')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(menu.state()).not.toBeNull();
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(menu.state()).toBeNull();
  });

  it('hacer scroll (también en un contenedor interno) y cambiar el tamaño de la ventana lo cierran', async () => {
    let r = await open([item('a')]);
    document.dispatchEvent(new Event('scroll'));
    expect(r.menu.state()).toBeNull();
    r.fixture.destroy();
    r = await open([item('a')]);
    window.dispatchEvent(new Event('resize'));
    expect(r.menu.state()).toBeNull();
  });

  it('el aviso es una región aria-live y muestra el mensaje tras copiar', async () => {
    const { fixture, el, menu } = await open([item('a')]);
    const toast = el.querySelector<HTMLElement>('.toast')!;
    expect(toast.getAttribute('aria-live')).toBe('polite');
    expect(toast.classList.contains('shown')).toBe(false);
    menu.notify('Nombre copiado');
    fixture.detectChanges();
    expect(toast.textContent!.trim()).toBe('Nombre copiado');
    expect(toast.classList.contains('shown')).toBe(true);
  });

  it('el menú nuevo reemplaza al anterior: otra cita puede salir y la primera habilitada vuelve a ser la activa', async () => {
    const { fixture, el, menu } = await open([item('a'), item('b')]);
    key(el.querySelector('[role=menu]')!, 'ArrowDown');
    menu.open(10, 10, [item('x'), item('y')]);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(entries(el).map(e => e.tabIndex)).toEqual([0, -1]);
  });
});
