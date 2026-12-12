import { WritableSignal, effect, signal } from '@angular/core';

/**
 * Una señal que se recuerda en el navegador (`localStorage`). Hay que crearla en un contexto de inyección (un campo de
 * componente o servicio). Si el almacenamiento falla o lo guardado no es válido para `parse`, vale el valor de por defecto.
 *
 * `parse` recibe lo guardado ya leído como JSON y devuelve el valor bueno o `null` si no sirve.
 */
export function storedSignal<T>(key: string, fallback: T, parse: (value: unknown) => T | null): WritableSignal<T> {
  const state = signal<T>(read(key, fallback, parse));
  effect(() => {
    const value = state();
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* solo esta sesión */ }
  });
  return state;
}

function read<T>(key: string, fallback: T, parse: (value: unknown) => T | null): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (parse(JSON.parse(raw)) ?? fallback);
  } catch { return fallback; }
}

/** `parse` de un diccionario `{ clave: boolean }`. */
export function parseFlags(value: unknown): Record<string, boolean> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(value)) if (typeof v === 'boolean') out[k] = v;
  return out;
}
