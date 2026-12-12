import { animate, stagger } from 'motion';

/** ¿Pide el usuario menos movimiento? */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Entrada escalonada de varios elementos: aparecen con un fundido y un pequeño ascenso con resorte, uno tras otro.
 * Sin movimiento (o sin elementos) no hace nada.
 */
export function staggerFadeUp(elements: Iterable<Element> | ArrayLike<Element>, opts: { delay?: number; distance?: number } = {}): void {
  const list = Array.from(elements);
  if (!list.length || prefersReducedMotion()) return;
  animate(list, { opacity: [0, 1], transform: [`translateY(${opts.distance ?? 10}px)`, 'translateY(0px)'] },
    { delay: stagger(opts.delay ?? 0.045), type: 'spring', bounce: 0, duration: 0.55 });
}
