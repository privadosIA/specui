// Geometría de los diálogos (funciones PURAS: se prueban sin DOM). Todo en píxeles de la ventana.

export interface Rect { x: number; y: number; w: number; h: number }
export interface Size { w: number; h: number }

/** Las ocho asas de redimensión: bordes (n, s, e, w) y esquinas. */
export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export const HANDLES: Handle[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

/** Tamaño mínimo que mantiene usables la cabecera y el pie. */
export const MIN_SIZE: Size = { w: 320, h: 220 };
/** Cuánto de la cabecera tiene que seguir dentro de la ventana para poder volver a agarrar el diálogo. */
export const GRAB = 96;
export const HEADER_HEIGHT = 56;
export const EXPANDED_MARGIN = 16;
/** Paso del teclado (Alt+flechas). */
export const KEY_STEP = 16;

export const clamp = (n: number, lo: number, hi: number): number => Math.min(Math.max(n, lo), Math.max(lo, hi));

/** Recorta tamaño (mínimo y ventana) y posición (la cabecera siempre a la vista). */
export function clampRect(r: Rect, vp: Size, min: Size = MIN_SIZE): Rect {
  const w = clamp(r.w, Math.min(min.w, vp.w), vp.w);
  const h = clamp(r.h, Math.min(min.h, vp.h), vp.h);
  return {
    w, h,
    x: clamp(r.x, GRAB - w, vp.w - GRAB),
    y: clamp(r.y, 0, vp.h - HEADER_HEIGHT),
  };
}

export function expandedRect(vp: Size, margin = EXPANDED_MARGIN): Rect {
  return { x: margin, y: margin, w: Math.max(0, vp.w - 2 * margin), h: Math.max(0, vp.h - 2 * margin) };
}

// ── Persistencia ──

export interface StoredGeometry { rect: Rect; maximized: boolean }

const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** Lo guardado en `localStorage`, validado; cualquier cosa rara es `null` (se usa el tamaño por defecto). */
export function parseStoredGeometry(raw: string | null | undefined): StoredGeometry | null {
  if (!raw) return null;
  let v: any;
  try { v = JSON.parse(raw); } catch { return null; }
  if (!v || typeof v !== 'object' || !isNum(v.x) || !isNum(v.y) || !isNum(v.w) || !isNum(v.h)) return null;
  if (v.w < 120 || v.h < 80 || v.w > 20_000 || v.h > 20_000 || Math.abs(v.x) > 20_000 || Math.abs(v.y) > 20_000) return null;
  return { rect: { x: v.x, y: v.y, w: v.w, h: v.h }, maximized: v.max === true };
}

export const dialogStorageKey = (id: string): string => `specui.dialog.${id}`;
