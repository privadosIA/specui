import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DialogComponent } from './dialog.component';

@Component({
  selector: 'app-host',
  imports: [DialogComponent],
  template: `<app-dialog title="Prueba" dialogId="t" (closed)="closes = closes + 1"><p class="inner">contenido</p><button dialogFooter class="foot-btn">Hecho</button></app-dialog>`,
})
class HostComponent { closes = 0; }

const KEY = 'specui.dialog.t';
const stored = (g: object) => localStorage.setItem(KEY, JSON.stringify(g));

/** jsdom no tiene PointerEvent: un MouseEvent con otro nombre y `pointerId` sirve (el controlador solo lee eso). */
function pointer(type: string, target: Element, x: number, y: number): void {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  target.dispatchEvent(e);
}

async function open(): Promise<{ fixture: ComponentFixture<HostComponent>; el: HTMLElement; dialog: HTMLElement; host: HostComponent }> {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  await new Promise(r => setTimeout(r, 30)); // el controlador se carga con import()
  fixture.detectChanges();
  live = fixture;
  const el: HTMLElement = fixture.nativeElement;
  return { fixture, el, dialog: el.querySelector('dialog')!, host: fixture.componentInstance };
}

/** La última fixture abierta: en el navegador zone.js dispara la detección de cambios tras cada evento; aquí, antes de leer. */
let live: ComponentFixture<HostComponent>;
const px = (e: HTMLElement, p: 'left' | 'top' | 'width' | 'height') => { live.detectChanges(); return parseFloat(e.style[p]); };
const placed = (e: HTMLElement) => { live.detectChanges(); return e.classList.contains('placed'); };

describe('DialogComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 768, configurable: true });
    TestBed.configureTestingModule({ imports: [HostComponent] });
  });
  afterEach(() => { localStorage.clear(); jest.restoreAllMocks(); });

  it('sin nada guardado abre como siempre: sin posición propia (centrado por CSS)', async () => {
    const { dialog } = await open();
    expect(placed(dialog)).toBe(false);
    expect(dialog.style.left).toBe('');
  });

  it('con geometría guardada, abre ahí', async () => {
    stored({ x: 100, y: 80, w: 500, h: 400, max: false });
    const { dialog } = await open();
    expect([px(dialog, 'left'), px(dialog, 'top'), px(dialog, 'width'), px(dialog, 'height')]).toEqual([100, 80, 500, 400]);
  });

  it('una geometría guardada mayor que la ventana se recorta; la corrupta se ignora', async () => {
    stored({ x: 5000, y: 5000, w: 5000, h: 5000, max: false });
    let { dialog } = await open();
    expect(px(dialog, 'width')).toBe(1024);
    expect(px(dialog, 'height')).toBe(768);
    expect(px(dialog, 'left')).toBeLessThanOrEqual(1024 - 96);
    expect(px(dialog, 'top')).toBeLessThanOrEqual(768 - 56);

    TestBed.resetTestingModule(); TestBed.configureTestingModule({ imports: [HostComponent] });
    localStorage.setItem(KEY, '{ esto no es json');
    ({ dialog } = await open());
    expect(placed(dialog)).toBe(false);
  });

  describe('mover', () => {
    beforeEach(() => stored({ x: 100, y: 100, w: 500, h: 400, max: false }));

    it('arrastrando la cabecera se mueve sin cambiar de tamaño, y se recuerda', async () => {
      const { dialog, el } = await open();
      const head = el.querySelector('.head h2')!;
      pointer('pointerdown', head, 200, 120);
      pointer('pointermove', head, 260, 150);
      pointer('pointerup', head, 260, 150);
      expect([px(dialog, 'left'), px(dialog, 'top'), px(dialog, 'width'), px(dialog, 'height')]).toEqual([160, 130, 500, 400]);
      expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ x: 160, y: 130, w: 500, h: 400, max: false });
    });

    it('no se puede sacar la cabecera de la ventana', async () => {
      const { dialog, el } = await open();
      const head = el.querySelector('.head h2')!;
      pointer('pointerdown', head, 200, 120);
      pointer('pointermove', head, 9000, 9000);
      pointer('pointerup', head, 9000, 9000);
      expect(px(dialog, 'left')).toBe(1024 - 96);
      expect(px(dialog, 'top')).toBe(768 - 56);
    });

    it('un botón de la cabecera no inicia un arrastre', async () => {
      const { dialog, el } = await open();
      const close = el.querySelector('.close')!;
      pointer('pointerdown', close, 200, 120);
      pointer('pointermove', close, 300, 220);
      pointer('pointerup', close, 300, 220);
      expect([px(dialog, 'left'), px(dialog, 'top')]).toEqual([100, 100]);
    });

    it('arrastrar desde el contenido no mueve el diálogo', async () => {
      const { dialog, el } = await open();
      const inner = el.querySelector('.inner')!;
      pointer('pointerdown', inner, 200, 220);
      pointer('pointermove', inner, 300, 320);
      pointer('pointerup', inner, 300, 320);
      expect([px(dialog, 'left'), px(dialog, 'top')]).toEqual([100, 100]);
    });
  });

  describe('redimensionar', () => {
    beforeEach(() => stored({ x: 100, y: 100, w: 500, h: 400, max: false }));

    it('desde la esquina inferior derecha crece y se recuerda', async () => {
      const { dialog, el } = await open();
      const se = el.querySelector('[data-h="se"]')!;
      pointer('pointerdown', se, 600, 500);
      pointer('pointermove', se, 650, 540);
      pointer('pointerup', se, 650, 540);
      expect([px(dialog, 'left'), px(dialog, 'top'), px(dialog, 'width'), px(dialog, 'height')]).toEqual([100, 100, 550, 440]);
      expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ w: 550, h: 440 });
    });

    it('desde el borde izquierdo mueve también el origen, y no baja del mínimo', async () => {
      const { dialog, el } = await open();
      const w = el.querySelector('[data-h="w"]')!;
      pointer('pointerdown', w, 100, 300);
      pointer('pointermove', w, 700, 300);
      pointer('pointerup', w, 700, 300);
      expect(px(dialog, 'width')).toBe(320);
      expect(px(dialog, 'left') + px(dialog, 'width')).toBe(600);
    });

    it('hay ocho asas', async () => {
      const { el } = await open();
      expect(el.querySelectorAll('[data-h]').length).toBe(8);
    });
  });

  describe('expandir y restaurar', () => {
    beforeEach(() => stored({ x: 100, y: 100, w: 500, h: 400, max: false }));

    it('el botón con texto expande casi a pantalla completa y restaura lo anterior', async () => {
      const { dialog, el, fixture } = await open();
      const btn = el.querySelector<HTMLButtonElement>('.expand')!;
      expect(btn.textContent!.trim()).toBe('Expandir');
      btn.click(); fixture.detectChanges();
      expect(btn.textContent!.trim()).toBe('Restaurar');
      expect([px(dialog, 'left'), px(dialog, 'top'), px(dialog, 'width'), px(dialog, 'height')]).toEqual([16, 16, 992, 736]);
      expect(el.querySelectorAll('[data-h]').length).toBe(0);
      expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ x: 100, y: 100, w: 500, h: 400, max: true });
      btn.click(); fixture.detectChanges();
      expect(btn.textContent!.trim()).toBe('Expandir');
      expect([px(dialog, 'left'), px(dialog, 'top'), px(dialog, 'width'), px(dialog, 'height')]).toEqual([100, 100, 500, 400]);
      expect(JSON.parse(localStorage.getItem(KEY)!).max).toBe(false);
    });

    it('un doble clic en la cabecera hace lo mismo; en un botón de la cabecera, no', async () => {
      const { dialog, el, fixture } = await open();
      el.querySelector('.head h2')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      fixture.detectChanges();
      expect(px(dialog, 'width')).toBe(992);
      el.querySelector('.close')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      fixture.detectChanges();
      expect(px(dialog, 'width')).toBe(992);
      el.querySelector('.head h2')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      fixture.detectChanges();
      expect(px(dialog, 'width')).toBe(500);
    });

    it('un diálogo guardado como expandido reabre expandido y sigue restaurando a lo de antes', async () => {
      stored({ x: 100, y: 100, w: 500, h: 400, max: true });
      const { dialog, el, fixture } = await open();
      expect(px(dialog, 'width')).toBe(992);
      el.querySelector<HTMLButtonElement>('.expand')!.click(); fixture.detectChanges();
      expect(px(dialog, 'width')).toBe(500);
    });

    it('si la ventana cambia de tamaño, lo expandido la sigue y lo demás se recorta', async () => {
      const { dialog, el, fixture } = await open();
      Object.defineProperty(window, 'innerWidth', { value: 800, configurable: true });
      window.dispatchEvent(new Event('resize')); fixture.detectChanges();
      expect(px(dialog, 'width')).toBe(500);
      el.querySelector<HTMLButtonElement>('.expand')!.click(); fixture.detectChanges();
      Object.defineProperty(window, 'innerWidth', { value: 700, configurable: true });
      window.dispatchEvent(new Event('resize')); fixture.detectChanges();
      expect(px(dialog, 'width')).toBe(668);
    });
  });

  describe('teclado', () => {
    beforeEach(() => stored({ x: 100, y: 100, w: 500, h: 400, max: false }));
    const key = (head: Element, k: string, mods: KeyboardEventInit = {}) => head.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods }));

    it('Alt+flechas mueve 16 px y Alt+Mayús+flechas redimensiona, siempre dentro de la ventana', async () => {
      const { dialog, el } = await open();
      const head = el.querySelector('.head')!;
      key(head, 'ArrowRight', { altKey: true });
      key(head, 'ArrowDown', { altKey: true });
      expect([px(dialog, 'left'), px(dialog, 'top')]).toEqual([116, 116]);
      key(head, 'ArrowRight', { altKey: true, shiftKey: true });
      key(head, 'ArrowUp', { altKey: true, shiftKey: true });
      expect([px(dialog, 'width'), px(dialog, 'height')]).toEqual([516, 384]);
      for (let i = 0; i < 100; i++) key(head, 'ArrowRight', { altKey: true });
      expect(px(dialog, 'left')).toBe(1024 - 96);
    });

    it('sin Alt no hace nada, y desde un elemento hijo (p. ej. un botón) tampoco', async () => {
      const { dialog, el } = await open();
      const head = el.querySelector('.head')!;
      key(head, 'ArrowRight');
      key(el.querySelector('.expand')!, 'ArrowRight', { altKey: true });
      expect(px(dialog, 'left')).toBe(100);
    });
  });

  describe('cierre', () => {
    beforeEach(() => stored({ x: 100, y: 100, w: 500, h: 400, max: false }));

    it('Esc y el clic en el fondo siguen cerrando (y Esc no cierra solo el <dialog>) aunque esté movido', async () => {
      const { dialog, host } = await open();
      const cancel = new Event('cancel', { cancelable: true });
      dialog.dispatchEvent(cancel);
      expect(cancel.defaultPrevented).toBe(true);
      expect(host.closes).toBe(1);
      dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(host.closes).toBe(2);
    });

    it('un clic dentro (en el contenido o en un asa) no cierra', async () => {
      const { el, host } = await open();
      el.querySelector('.inner')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      el.querySelector('[data-h="se"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(host.closes).toBe(0);
    });

    it('la ✕ cierra', async () => {
      const { el, host } = await open();
      el.querySelector<HTMLButtonElement>('.close')!.click();
      expect(host.closes).toBe(1);
    });
  });

  describe('sin almacenamiento', () => {
    it('si el navegador lo bloquea, abre por defecto y se puede mover igualmente', async () => {
      jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado'); });
      jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('bloqueado'); });
      const { dialog, el } = await open();
      expect(placed(dialog)).toBe(false);
      const head = el.querySelector('.head h2')!;
      pointer('pointerdown', head, 200, 200);
      pointer('pointermove', head, 230, 230);
      pointer('pointerup', head, 230, 230);
      expect(placed(dialog)).toBe(true);
    });
  });
});
