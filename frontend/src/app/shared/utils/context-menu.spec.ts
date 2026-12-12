import { MenuItem, clampMenuPosition, firstEnabled, lastEnabled, nextEnabled, pickQuote } from './context-menu';

const vp = { w: 1000, h: 700 };
const size = { w: 200, h: 300 };
const item = (id: string, disabled = false): MenuItem => ({ id, label: id, run: () => undefined, disabled });

describe('context-menu', () => {
  describe('clampMenuPosition', () => {
    it('donde se pide, si cabe', () => {
      expect(clampMenuPosition(100, 100, size, vp)).toEqual({ x: 100, y: 100 });
    });

    it('cerca de la esquina inferior derecha abre hacia la izquierda y hacia arriba, entero dentro de la ventana', () => {
      expect(clampMenuPosition(980, 690, size, vp)).toEqual({ x: 780, y: 390 });
    });

    it('cerca de un solo borde solo cambia ese eje', () => {
      expect(clampMenuPosition(950, 100, size, vp)).toEqual({ x: 750, y: 100 });
      expect(clampMenuPosition(100, 650, size, vp)).toEqual({ x: 100, y: 350 });
    });

    it('si no cabe a ningún lado, queda pegado al borde con margen', () => {
      expect(clampMenuPosition(50, 50, { w: 200, h: 900 }, vp)).toEqual({ x: 50, y: 8 });
      const small = { w: 150, h: 100 };
      const r = clampMenuPosition(10, 10, { w: 400, h: 300 }, small);
      expect(r.x).toBeGreaterThanOrEqual(8);
      expect(r.y).toBeGreaterThanOrEqual(8);
    });

    it('nunca queda con coordenadas negativas', () => {
      for (const [x, y] of [[0, 0], [1000, 700], [-20, -20], [500, 350]]) {
        const p = clampMenuPosition(x, y, size, vp);
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeGreaterThanOrEqual(0);
      }
    });
  });

  describe('navegación', () => {
    const items = [item('a'), item('b', true), item('c'), item('d', true)];

    it('salta lo deshabilitado y da la vuelta', () => {
      expect(nextEnabled(items, 0, 1)).toBe(2);
      expect(nextEnabled(items, 2, 1)).toBe(0);
      expect(nextEnabled(items, 0, -1)).toBe(2);
      expect(nextEnabled(items, 2, -1)).toBe(0);
    });

    it('la primera y la última habilitadas', () => {
      expect(firstEnabled(items)).toBe(0);
      expect(lastEnabled(items)).toBe(2);
      expect(firstEnabled([item('x', true), item('y')])).toBe(1);
    });

    it('sin entradas habilitadas, -1', () => {
      expect(nextEnabled([], -1, 1)).toBe(-1);
      expect(firstEnabled([item('x', true)])).toBe(-1);
    });
  });

  describe('pickQuote', () => {
    const quotes = ['uno', 'dos', 'tres', 'cuatro'];

    it('elige según el número aleatorio, sin salirse de la lista', () => {
      expect(pickQuote(quotes, 0)).toBe('uno');
      expect(pickQuote(quotes, 0.26)).toBe('dos');
      expect(pickQuote(quotes, 0.999)).toBe('cuatro');
      expect(pickQuote(quotes, 1)).toBe('cuatro');
      expect(pickQuote(quotes, -3)).toBe('uno');
    });

    it('la lista vacía da una cadena vacía', () => {
      expect(pickQuote([], 0.5)).toBe('');
    });
  });
});
