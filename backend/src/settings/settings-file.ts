import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { dirname, join } from 'path';
import { normalizeStored } from './settings-validation';
import { defaultSettings, StoredSettings } from './settings.types';

/** Fichero de ajustes: `~/.specui/settings.json`, o `SPECUI_SETTINGS_PATH` (los tests no deben tocar el real). */
export function settingsPath(env: NodeJS.ProcessEnv = process.env): string {
  return env.SPECUI_SETTINGS_PATH || join(homedir(), '.specui', 'settings.json');
}

export interface ReadSettingsResult {
  settings: StoredSettings;
  /** Fichero ilegible o con valores inválidos: se usan los valores por defecto (en lo roto) y se avisa. */
  warning?: string;
}

/**
 * Lee los ajustes sin fallar nunca: sin fichero, los de por defecto; con un fichero corrupto o con valores inválidos,
 * lo que se pueda aprovechar más un aviso. Es síncrono a propósito: `main.ts` lo necesita antes de abrir el puerto.
 * Nunca escribe: un fichero roto no se sobrescribe hasta que la persona guarde.
 */
export function readSettingsFile(path = settingsPath()): ReadSettingsResult {
  if (!existsSync(path)) return { settings: defaultSettings() };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return { settings: defaultSettings(), warning: `${path} no es un JSON válido; se usan los valores por defecto hasta que guardes los ajustes.` };
  }
  const { settings, problems } = normalizeStored(raw);
  return problems.length
    ? { settings, warning: `${path} tiene valores no válidos (${problems.join(' ')}); se usan los de por defecto en lo que falla.` }
    : { settings };
}

/**
 * Escribe de forma atómica: fichero temporal en la misma carpeta y `rename`, así un fallo a medias no deja un JSON partido.
 * Carpeta `0700` (solo si la crea esta llamada: no se cambian los permisos de una existente) y fichero `0600`.
 */
export function writeSettingsFile(settings: StoredSettings, path = settingsPath()): void {
  const dir = dirname(path);
  const existed = existsSync(dir);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!existed) chmodSync(dir, 0o700);
  const tmp = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, path);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}
