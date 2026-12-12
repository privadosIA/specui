import { prefersReducedMotion, staggerFadeUp } from './motion';

describe('motion', () => {
  const original = window.matchMedia;
  afterEach(() => { window.matchMedia = original; });

  it('prefersReducedMotion lee la preferencia del sistema', () => {
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce') })) as typeof window.matchMedia;
    expect(prefersReducedMotion()).toBe(true);
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
    expect(prefersReducedMotion()).toBe(false);
  });

  it('staggerFadeUp no hace nada sin elementos ni con movimiento reducido', () => {
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce') })) as typeof window.matchMedia;
    const el = document.createElement('div');
    expect(() => staggerFadeUp([el])).not.toThrow();
    expect(() => staggerFadeUp([])).not.toThrow();
    expect(el.style.opacity).toBe('');
  });
});
