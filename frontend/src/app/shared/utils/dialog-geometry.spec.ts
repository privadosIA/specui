import {
  HANDLES, GRAB, HEADER_HEIGHT, MIN_SIZE, Rect, clampRect, dialogStorageKey, expandedRect, parseStoredGeometry,
} from './dialog-geometry';
import { arrowDelta, centeredRect, moveRect, resizeByKey, resizeRect, serializeGeometry } from './dialog-resize';

const vp = { w: 1000, h: 700 };
const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

describe('dialog-geometry', () => {
  describe('clampRect', () => {
    it('deja como está lo que cabe', () => {
      expect(clampRect(r(100, 80, 500, 400), vp)).toEqual(r(100, 80, 500, 400));
    });

    it('la cabecera nunca sale de la ventana: se puede sacar casi todo menos un asidero', () => {
      const out = clampRect(r(5000, 5000, 500, 400), vp);
      expect(out.x).toBe(vp.w - GRAB);
      expect(out.y).toBe(vp.h - HEADER_HEIGHT);
      const left = clampRect(r(-5000, -50, 500, 400), vp);
      expect(left.x).toBe(GRAB - 500);
      expect(left.y).toBe(0);
    });

    it('respeta el mínimo y el máximo de la ventana', () => {
      expect(clampRect(r(0, 0, 50, 50), vp)).toMatchObject({ w: MIN_SIZE.w, h: MIN_SIZE.h });
      expect(clampRect(r(0, 0, 5000, 5000), vp)).toMatchObject({ w: vp.w, h: vp.h });
    });

    it('con una ventana menor que el mínimo, el diálogo cabe en ella', () => {
      expect(clampRect(r(0, 0, 400, 300), { w: 280, h: 180 })).toMatchObject({ w: 280, h: 180 });
    });
  });

  describe('moveRect', () => {
    it('mueve y recorta; el tamaño no cambia', () => {
      expect(moveRect(r(100, 100, 400, 300), 50, -200, vp)).toEqual(r(150, 0, 400, 300));
      expect(moveRect(r(100, 100, 400, 300), 5000, 0, vp)).toMatchObject({ w: 400, h: 300, x: vp.w - GRAB });
    });
  });

  describe('resizeRect', () => {
    const start = r(200, 100, 400, 300);

    it('esquina inferior derecha: crece y el origen se queda', () => {
      expect(resizeRect(start, 'se', 50, 40, vp)).toEqual(r(200, 100, 450, 340));
    });

    it('lado izquierdo y superior: mueven el origen y el lado opuesto se queda quieto', () => {
      expect(resizeRect(start, 'w', -60, 0, vp)).toEqual(r(140, 100, 460, 300));
      expect(resizeRect(start, 'n', 0, -40, vp)).toEqual(r(200, 60, 400, 340));
      expect(resizeRect(start, 'nw', -20, -10, vp)).toEqual(r(180, 90, 420, 310));
    });

    it('los bordes solo cambian una dimensión', () => {
      expect(resizeRect(start, 'e', 30, 999, vp)).toEqual(r(200, 100, 430, 300));
      expect(resizeRect(start, 's', 999, 30, vp)).toEqual(r(200, 100, 400, 330));
    });

    it('no baja del mínimo: el lado fijo no se mueve', () => {
      const out = resizeRect(start, 'w', 500, 0, vp);
      expect(out.w).toBe(MIN_SIZE.w);
      expect(out.x + out.w).toBe(600);
      const up = resizeRect(start, 's', 0, -500, vp);
      expect(up.h).toBe(MIN_SIZE.h);
      expect(up.y).toBe(100);
    });

    it('no sale de la ventana', () => {
      expect(resizeRect(start, 'se', 5000, 5000, vp)).toEqual(r(200, 100, 800, 600));
      expect(resizeRect(start, 'nw', -5000, -5000, vp)).toEqual(r(0, 0, 600, 400));
    });

    it('las ocho asas devuelven siempre un rectángulo válido', () => {
      for (const h of HANDLES) {
        for (const [dx, dy] of [[-9999, -9999], [9999, 9999], [-300, 300], [0, 0]]) {
          const o = resizeRect(start, h, dx, dy, vp);
          expect(o.w).toBeGreaterThanOrEqual(MIN_SIZE.w);
          expect(o.h).toBeGreaterThanOrEqual(MIN_SIZE.h);
          expect(o.x).toBeGreaterThanOrEqual(0);
          expect(o.y).toBeGreaterThanOrEqual(0);
          expect(o.x + o.w).toBeLessThanOrEqual(vp.w);
          expect(o.y + o.h).toBeLessThanOrEqual(vp.h);
        }
      }
    });
  });

  it('expandir deja un margen por los cuatro lados', () => {
    expect(expandedRect(vp, 16)).toEqual(r(16, 16, 968, 668));
    expect(expandedRect({ w: 10, h: 10 }, 16).w).toBe(0);
  });

  it('centrar un tamaño', () => {
    expect(centeredRect({ w: 400, h: 300 }, vp)).toEqual(r(300, 200, 400, 300));
  });

  describe('teclado', () => {
    it('las flechas dan una dirección y el resto de teclas, nada', () => {
      expect(arrowDelta('ArrowRight')).toEqual({ dx: 16, dy: 0 });
      expect(arrowDelta('ArrowUp', 8)).toEqual({ dx: 0, dy: -8 });
      expect(arrowDelta('a')).toBeNull();
    });

    it('Alt+Mayús+flechas redimensiona con los mismos límites', () => {
      expect(resizeByKey(r(100, 100, 400, 300), 16, 0, vp)).toEqual(r(100, 100, 416, 300));
      expect(resizeByKey(r(100, 100, 330, 300), -64, 0, vp).w).toBe(MIN_SIZE.w);
    });
  });

  describe('persistencia', () => {
    it('ida y vuelta, redondeando', () => {
      const raw = serializeGeometry(r(10.4, 20.6, 500.2, 400.9), true);
      expect(parseStoredGeometry(raw)).toEqual({ rect: r(10, 21, 500, 401), maximized: true });
      expect(parseStoredGeometry(serializeGeometry(r(1, 2, 300, 200), false))?.maximized).toBe(false);
    });

    it('lo corrupto, incompleto o absurdo es null', () => {
      for (const raw of [null, undefined, '', 'no json', '[]', '{}', '{"x":1,"y":2,"w":"3","h":4}', '{"x":1,"y":2,"w":NaN,"h":4}',
        '{"x":1,"y":2,"w":10,"h":10}', '{"x":1,"y":2,"w":99999,"h":300}', '{"x":99999,"y":2,"w":300,"h":300}', 'null']) {
        expect(parseStoredGeometry(raw)).toBeNull();
      }
    });

    it('la clave lleva el id del diálogo', () => {
      expect(dialogStorageKey('file-history')).toBe('specui.dialog.file-history');
    });
  });
});
