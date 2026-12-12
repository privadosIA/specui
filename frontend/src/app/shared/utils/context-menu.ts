// Menú contextual: tipos y funciones PURAS (posición, navegación por teclado, cita). El DOM va en `ContextMenuHostComponent`.

/** Una entrada del menú. `run` hace lo mismo que el botón equivalente de la interfaz: nunca una copia con otro comportamiento. */
export interface MenuItem {
  id: string;
  label: string;
  run: () => void;
  disabled?: boolean;
  danger?: boolean;
  /** Una raya antes de esta entrada (separa grupos). */
  separatorBefore?: boolean;
  /** Atajo o aclaración en pequeño, a la derecha. */
  hint?: string;
}

export interface Size { w: number; h: number }

export const MENU_MARGIN = 8;

/** Coloca un menú de tamaño `size` junto a (`x`,`y`) sin que se salga de la ventana: si no cabe a la derecha/abajo, abre hacia el otro lado. */
export function clampMenuPosition(x: number, y: number, size: Size, viewport: Size, margin = MENU_MARGIN): { x: number; y: number } {
  const place = (point: number, extent: number, limit: number): number => {
    const at = Math.max(point, margin);                     // nunca fuera por el lado de origen
    if (at + extent + margin <= limit) return at;           // cabe tal cual
    if (at - extent >= margin) return at - extent;          // abre hacia el otro lado del puntero
    return Math.max(margin, limit - extent - margin);       // ni así: pegado al borde, lo más visible posible
  };
  return { x: place(x, size.w, viewport.w), y: place(y, size.h, viewport.h) };
}

/** La siguiente entrada habilitada partiendo de `from` (-1 = ninguna activa) en `dir` (1 o -1), dando la vuelta. `-1` si no hay ninguna. */
export function nextEnabled(items: MenuItem[], from: number, dir: 1 | -1): number {
  const n = items.length;
  if (n === 0) return -1;
  for (let step = 1; step <= n; step++) {
    const i = ((from + dir * step) % n + n) % n;
    if (!items[i].disabled) return i;
  }
  return -1;
}

export const firstEnabled = (items: MenuItem[]): number => nextEnabled(items, -1, 1);
export const lastEnabled = (items: MenuItem[]): number => nextEnabled(items, 0, -1);

/** Una cita de la lista, elegida con `random` (un número en [0, 1)); la lista vacía da `''`. Parametrizada para poder probarla. */
export function pickQuote(quotes: readonly string[], random: number): string {
  if (quotes.length === 0) return '';
  return quotes[Math.min(quotes.length - 1, Math.max(0, Math.floor(random * quotes.length)))];
}
