import type { SettingSource } from '../settings/settings.types';

/** Puerto por defecto del backend; `frontend/proxy.conf.json` apunta a este mismo puerto. */
export const DEFAULT_PORT = 3001;

/** Interfaz de escucha por defecto: solo la máquina local (ver web-app-shell, "Local-only access"). */
export const DEFAULT_HOST = '127.0.0.1';

/** Lo guardado en los ajustes (`server`); ausente = sin valor. */
export interface StoredServer {
  port?: number;
  host?: string;
}

export interface ResolvedValue<T> {
  value: T;
  source: SettingSource;
}

const validPort = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0 && n < 65536;

/**
 * Precedencia: variable de entorno explícita (`PORT`) > ajuste guardado > por defecto. Un `PORT` inválido se ignora.
 * `PORT=0` es válido SOLO desde el entorno: pide un puerto libre al sistema (la app de escritorio y las pruebas lo usan). Los
 * ajustes guardados siguen siendo de 1 a 65535, así que un 0 guardado se rechaza y no puede quedarse como preferencia.
 */
export function resolvePortWithSource(env: NodeJS.ProcessEnv = process.env, stored: StoredServer = {}): ResolvedValue<number> {
  const fromEnv = Number(env.PORT);
  if (env.PORT?.trim() === '0') return { value: 0, source: 'env' };
  if (env.PORT?.trim() && validPort(fromEnv)) return { value: fromEnv, source: 'env' };
  if (validPort(stored.port)) return { value: stored.port, source: 'file' };
  return { value: DEFAULT_PORT, source: 'default' };
}

/** Precedencia: variable de entorno explícita (`HOST`) > ajuste guardado > por defecto. */
export function resolveHostWithSource(env: NodeJS.ProcessEnv = process.env, stored: StoredServer = {}): ResolvedValue<string> {
  const fromEnv = env.HOST?.trim();
  if (fromEnv) return { value: fromEnv, source: 'env' };
  const fromFile = stored.host?.trim();
  if (fromFile) return { value: fromFile, source: 'file' };
  return { value: DEFAULT_HOST, source: 'default' };
}

export function resolvePort(env: NodeJS.ProcessEnv = process.env, stored: StoredServer = {}): number {
  return resolvePortWithSource(env, stored).value;
}

export function resolveHost(env: NodeJS.ProcessEnv = process.env, stored: StoredServer = {}): string {
  return resolveHostWithSource(env, stored).value;
}

/** La línea que anuncia el puerto REAL por la salida estándar (la lee la app de escritorio): `SPECUI_PORT=<puerto>`. */
export function portAnnouncement(port: number): string {
  return `SPECUI_PORT=${port}`;
}
