// Mover y redimensionar un diálogo (funciones PURAS). Aparte de `dialog-geometry` para cargarse solo cuando se usa.
import { Handle, KEY_STEP, MIN_SIZE, Rect, Size, clamp, clampRect } from './dialog-geometry';

export function moveRect(r: Rect, dx: number, dy: number, vp: Size, min: Size = MIN_SIZE): Rect {
  return clampRect({ ...r, x: r.x + dx, y: r.y + dy }, vp, min);
}

/**
 * Arrastre desde un asa: los lados que mueve cambian de sitio (`w`/`n` mueven también el origen). El resultado queda dentro
 * de la ventana y no baja del mínimo (el lado opuesto al arrastrado es el que se queda quieto).
 */
export function resizeRect(start: Rect, handle: Handle, dx: number, dy: number, vp: Size, min: Size = MIN_SIZE): Rect {
  let left = start.x, top = start.y, right = start.x + start.w, bottom = start.y + start.h;
  if (handle.includes('w')) left += dx;
  if (handle.includes('e')) right += dx;
  if (handle.includes('n')) top += dy;
  if (handle.includes('s')) bottom += dy;

  const minW = Math.min(min.w, vp.w), minH = Math.min(min.h, vp.h);
  left = clamp(left, 0, vp.w); right = clamp(right, 0, vp.w);
  top = clamp(top, 0, vp.h); bottom = clamp(bottom, 0, vp.h);
  if (right - left < minW) { if (handle.includes('w')) left = right - minW; else right = left + minW; }
  if (bottom - top < minH) { if (handle.includes('n')) top = bottom - minH; else bottom = top + minH; }
  // Si el mínimo empujó un lado fuera de la ventana, se vuelve a meter conservando el tamaño.
  if (left < 0) { right -= left; left = 0; }
  if (right > vp.w) { left -= right - vp.w; right = vp.w; }
  if (top < 0) { bottom -= top; top = 0; }
  if (bottom > vp.h) { top -= bottom - vp.h; bottom = vp.h; }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Dirección de una flecha, o `null` si la tecla no es una flecha. */
export function arrowDelta(key: string, step = KEY_STEP): { dx: number; dy: number } | null {
  switch (key) {
    case 'ArrowLeft': return { dx: -step, dy: 0 };
    case 'ArrowRight': return { dx: step, dy: 0 };
    case 'ArrowUp': return { dx: 0, dy: -step };
    case 'ArrowDown': return { dx: 0, dy: step };
    default: return null;
  }
}

/** Alt+Mayús+flechas: crecer a la derecha/abajo y encoger por el mismo lado. */
export function resizeByKey(r: Rect, dx: number, dy: number, vp: Size, min: Size = MIN_SIZE): Rect {
  return resizeRect(r, 'se', dx, dy, vp, min);
}

/** Un rectángulo del tamaño dado, centrado (para pasar de «centrado por CSS» a píxeles). */
export function centeredRect(size: Size, vp: Size): Rect {
  return { x: Math.round((vp.w - size.w) / 2), y: Math.round((vp.h - size.h) / 2), w: size.w, h: size.h };
}

export function serializeGeometry(rect: Rect, maximized: boolean): string {
  return JSON.stringify({ x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h), max: maximized });
}
