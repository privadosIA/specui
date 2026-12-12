// Tamaño del panel «Detalle» del Grafo (funciones PURAS). El panel va a la derecha del lienzo; todo en píxeles.

export interface PanelPrefs { width: number | null; expanded: boolean }
export const DEFAULT_PANEL: PanelPrefs = { width: null, expanded: false };

/** Ancho mínimo del panel (22 rem) y del lienzo que debe quedar a su lado (18 rem). */
export const PANEL_MIN = 352;
export const CANVAS_MIN = 288;
export const PANEL_MAX_FRACTION = 0.75;
export const PANEL_KEY_STEP = 24;

/** Límites del ancho del panel para un área dada: nunca más del 75 % y siempre con lienzo usable al lado. */
export function panelBounds(area: number): { min: number; max: number } {
  const max = Math.max(0, Math.min(area * PANEL_MAX_FRACTION, area - CANVAS_MIN));
  return { min: Math.min(PANEL_MIN, max), max };
}

export function clampPanelWidth(width: number, area: number): number {
  const { min, max } = panelBounds(area);
  return Math.round(Math.min(Math.max(width, min), max));
}

/** Arrastrar el borde izquierdo: hacia la izquierda (`dx` negativo) el panel crece. */
export function widthFromDrag(startWidth: number, dx: number, area: number): number {
  return clampPanelWidth(startWidth - dx, area);
}

/** Flechas sobre el asa (el panel está a la derecha: ← crece, → encoge); `Home` el mínimo y `End` el máximo. `null` = otra tecla. */
export function widthFromKey(current: number, key: string, area: number): number | null {
  const { min, max } = panelBounds(area);
  switch (key) {
    case 'ArrowLeft': return clampPanelWidth(current + PANEL_KEY_STEP, area);
    case 'ArrowRight': return clampPanelWidth(current - PANEL_KEY_STEP, area);
    case 'Home': return Math.round(min);
    case 'End': return Math.round(max);
    default: return null;
  }
}

/** Lo guardado, validado; cualquier cosa rara es `null` (vale el tamaño por defecto). */
export function parsePanelPrefs(value: unknown): PanelPrefs | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  const width = typeof v['width'] === 'number' && Number.isFinite(v['width']) && v['width'] >= 120 && v['width'] <= 20_000 ? Math.round(v['width']) : null;
  return { width, expanded: v['expanded'] === true };
}
