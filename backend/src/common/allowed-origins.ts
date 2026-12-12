import type { NextFunction, Request, Response } from 'express';

/**
 * Orígenes permitidos para hablar con la API (web-app-shell, "Local-only access").
 *
 * - Siempre: `localhost`, `127.0.0.1` y `[::1]` en cualquier puerto (el `ng serve` de desarrollo y el modo todo-en-uno).
 * - Configurables: `ALLOWED_ORIGINS`, lista separada por comas con orígenes completos (`http://mi-equipo:3001`).
 * - Mismo origen: un navegador sirviendo la app desde el propio backend manda un `Origin` cuyo host coincide con el
 *   `Host` de la petición; se acepta aunque no sea local (p. ej. con `HOST=0.0.0.0` en una red de confianza).
 *
 * Una petición SIN cabecera `Origin` (curl, el proxy de `ng serve`, navegación directa) no se bloquea: no la manda
 * una página web de otro sitio.
 */
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export function extraOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.ALLOWED_ORIGINS ?? '').split(',').map(o => o.trim().replace(/\/+$/, '')).filter(Boolean);
}

export function isOriginAllowed(origin: string | undefined, requestHost?: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!origin) return false;
  if (LOCAL_ORIGIN.test(origin)) return true;
  if (extraOrigins(env).includes(origin)) return true;
  if (!requestHost) return false;
  try {
    return new URL(origin).host === requestHost;
  } catch {
    return false;
  }
}

/** Para `enableCors`: deja pasar lo que no trae `Origin` y los orígenes permitidos; el resto, sin cabeceras CORS. */
export function corsOrigin(origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void): void {
  callback(null, !origin || isOriginAllowed(origin));
}

/**
 * Rechaza con 403 cualquier petición cuyo `Origin` no esté permitido. CORS por sí solo no basta: una página ajena
 * puede lanzar un POST "simple" que el servidor ejecutaría aunque el navegador no deje leer la respuesta.
 */
export function originGuard(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (origin && !isOriginAllowed(origin, req.headers.host)) {
    res.status(403).json({ statusCode: 403, message: 'Origen no permitido' });
    return;
  }
  next();
}
