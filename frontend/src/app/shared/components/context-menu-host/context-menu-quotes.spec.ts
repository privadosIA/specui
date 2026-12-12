import { CONTEXT_MENU_QUOTES } from './context-menu-quotes';

describe('CONTEXT_MENU_QUOTES', () => {
  it('hay variedad: al menos diez, todas distintas', () => {
    expect(CONTEXT_MENU_QUOTES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(CONTEXT_MENU_QUOTES).size).toBe(CONTEXT_MENU_QUOTES.length);
  });

  it('son cortas, de una línea, con punto final y sin nada que no sea texto', () => {
    for (const q of CONTEXT_MENU_QUOTES) {
      expect(q.length).toBeGreaterThan(15);
      expect(q.length).toBeLessThanOrEqual(90);
      expect(q).not.toMatch(/[\n\r<>]/);
      expect(q).toMatch(/[.»!?]$/);
    }
  });
});
