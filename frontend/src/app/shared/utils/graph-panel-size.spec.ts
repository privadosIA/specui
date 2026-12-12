import { CANVAS_MIN, PANEL_KEY_STEP, PANEL_MIN, clampPanelWidth, panelBounds, parsePanelPrefs, widthFromDrag, widthFromKey } from './graph-panel-size';

describe('graph-panel-size', () => {
  describe('panelBounds', () => {
    it('en un área ancha: mínimo 22 rem y máximo el 75 %', () => {
      expect(panelBounds(1200)).toEqual({ min: PANEL_MIN, max: 900 });
    });

    it('siempre deja lienzo usable al lado', () => {
      const { max } = panelBounds(600);
      expect(600 - max).toBeGreaterThanOrEqual(CANVAS_MIN);
      expect(max).toBe(312);
    });

    it('en un área diminuta no se rompe: el mínimo cede ante el máximo', () => {
      expect(panelBounds(200)).toEqual({ min: 0, max: 0 });
      expect(panelBounds(0)).toEqual({ min: 0, max: 0 });
    });
  });

  it('clampPanelWidth respeta mínimo y máximo', () => {
    expect(clampPanelWidth(100, 1200)).toBe(PANEL_MIN);
    expect(clampPanelWidth(5000, 1200)).toBe(900);
    expect(clampPanelWidth(500.4, 1200)).toBe(500);
  });

  it('arrastrar a la izquierda hace crecer el panel, a la derecha encoger, con los mismos límites', () => {
    expect(widthFromDrag(480, -100, 1200)).toBe(580);
    expect(widthFromDrag(480, 100, 1200)).toBe(380);
    expect(widthFromDrag(480, 9999, 1200)).toBe(PANEL_MIN);
    expect(widthFromDrag(480, -9999, 1200)).toBe(900);
  });

  describe('teclado', () => {
    it('← crece, → encoge, Home mínimo y End máximo', () => {
      expect(widthFromKey(480, 'ArrowLeft', 1200)).toBe(480 + PANEL_KEY_STEP);
      expect(widthFromKey(480, 'ArrowRight', 1200)).toBe(480 - PANEL_KEY_STEP);
      expect(widthFromKey(480, 'Home', 1200)).toBe(PANEL_MIN);
      expect(widthFromKey(480, 'End', 1200)).toBe(900);
    });

    it('las flechas no pasan de los límites y otras teclas no hacen nada', () => {
      expect(widthFromKey(PANEL_MIN, 'ArrowRight', 1200)).toBe(PANEL_MIN);
      expect(widthFromKey(900, 'ArrowLeft', 1200)).toBe(900);
      expect(widthFromKey(480, 'a', 1200)).toBeNull();
    });
  });

  describe('parsePanelPrefs', () => {
    it('lee lo válido', () => {
      expect(parsePanelPrefs({ width: 520.4, expanded: true })).toEqual({ width: 520, expanded: true });
      expect(parsePanelPrefs({ width: null, expanded: false })).toEqual({ width: null, expanded: false });
    });

    it('un ancho absurdo cae a null y lo que no es un objeto es null', () => {
      expect(parsePanelPrefs({ width: 5, expanded: false })).toEqual({ width: null, expanded: false });
      expect(parsePanelPrefs({ width: 'ancho' })).toEqual({ width: null, expanded: false });
      for (const v of [null, undefined, 'x', 3, [], true]) expect(parsePanelPrefs(v)).toBeNull();
    });
  });
});
