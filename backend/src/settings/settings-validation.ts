import { parseSshDestination } from '../common/ssh-destination';
import { MAX_LABEL_LENGTH, MAX_SSH_HOSTS, SshHostSetting, StoredSettings } from './settings.types';

/** `ok` con el `value` ya normalizado, o no `ok` con el `field` afectado y el `message` para mostrarlo. */
export interface Validation<T> {
  ok: boolean;
  value?: T;
  field?: string;
  message?: string;
}

/** Nombre DNS/alias/IPv4 (sin empezar por `-`) o IPv6 sin corchetes: es lo que acepta `listen(port, host)`. */
const LISTEN_HOST_RE = /^(?:[A-Za-z0-9][A-Za-z0-9._-]*|[0-9A-Fa-f:.]*:[0-9A-Fa-f:.]*)$/;

const fail = (field: string, message: string): Validation<never> => ({ ok: false, field, message });
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `undefined`/`null`/vacío = sin valor (se usará el de por defecto). */
const isBlank = (v: unknown): boolean => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

export function validatePort(raw: unknown, field = 'server.port'): Validation<number | undefined> {
  if (isBlank(raw)) return { ok: true, value: undefined };
  const n = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : raw;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 65535) return fail(field, 'El puerto debe ser un entero entre 1 y 65535.');
  return { ok: true, value: n };
}

export function validateListenHost(raw: unknown, field = 'server.host'): Validation<string | undefined> {
  if (isBlank(raw)) return { ok: true, value: undefined };
  if (typeof raw !== 'string' || !LISTEN_HOST_RE.test(raw.trim())) return fail(field, 'La interfaz no es válida (una IP, p. ej. 127.0.0.1 o 0.0.0.0, o un nombre de host).');
  return { ok: true, value: raw.trim() };
}

export function validateSshHosts(raw: unknown, field = 'remote.sshHosts'): Validation<SshHostSetting[]> {
  if (!Array.isArray(raw)) return fail(field, 'Debe ser una lista de hosts.');
  if (raw.length > MAX_SSH_HOSTS) return fail(field, `Como máximo ${MAX_SSH_HOSTS} hosts guardados.`);
  const out: SshHostSetting[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    const at = `${field}[${i}]`;
    if (!isObject(row)) return fail(at, 'Host no válido.');
    const destination = typeof row.destination === 'string' ? row.destination.trim() : '';
    if (!destination) return fail(`${at}.destination`, 'El destino es obligatorio (usuario@host[:puerto]).');
    if (!parseSshDestination(destination)) return fail(`${at}.destination`, `Destino no válido: "${destination}". Usa usuario@host[:puerto], sin espacios ni símbolos.`);
    if (seen.has(destination.toLowerCase())) return fail(`${at}.destination`, `El destino "${destination}" está repetido.`);
    seen.add(destination.toLowerCase());
    const label = typeof row.label === 'string' ? row.label.trim() : '';
    if (label.length > MAX_LABEL_LENGTH) return fail(`${at}.label`, `La etiqueta admite como máximo ${MAX_LABEL_LENGTH} caracteres.`);
    if (/[\0\n\r]/.test(label)) return fail(`${at}.label`, 'La etiqueta no puede llevar saltos de línea.');
    out.push({ destination, label });
  }
  return { ok: true, value: out };
}

/**
 * Aplica un `PUT /api/settings` sobre lo guardado: cada sección presente se valida y reemplaza a la guardada, las ausentes
 * se conservan, y lo que no es un ajuste se descarta (el valor nuevo se construye campo a campo).
 */
export function validateSettings(input: unknown, current: StoredSettings): Validation<StoredSettings> {
  if (!isObject(input)) return fail('', 'El cuerpo debe ser un objeto con los ajustes.');
  const next: StoredSettings = { version: 1, server: { ...current.server }, remote: { sshHosts: [...current.remote.sshHosts] } };

  if (input.server !== undefined) {
    if (!isObject(input.server)) return fail('server', 'La sección del servidor no es válida.');
    const port = validatePort(input.server.port);
    if (!port.ok) return fail(port.field, port.message);
    const host = validateListenHost(input.server.host);
    if (!host.ok) return fail(host.field, host.message);
    next.server = {};
    if (port.value !== undefined) next.server.port = port.value;
    if (host.value !== undefined) next.server.host = host.value;
  }

  if (input.remote !== undefined) {
    if (!isObject(input.remote)) return fail('remote', 'La sección remota no es válida.');
    if (input.remote.sshHosts !== undefined) {
      const hosts = validateSshHosts(input.remote.sshHosts);
      if (!hosts.ok) return fail(hosts.field, hosts.message);
      next.remote = { sshHosts: hosts.value };
    }
  }
  return { ok: true, value: next };
}

/**
 * Lo que dice un fichero ya guardado, sin fallar: cada sección inválida cae a su valor por defecto y se anota en `problems`.
 * Un fichero editado a mano con un valor roto no debe impedir arrancar.
 */
export function normalizeStored(raw: unknown): { settings: StoredSettings; problems: string[] } {
  const settings: StoredSettings = { version: 1, server: {}, remote: { sshHosts: [] } };
  const problems: string[] = [];
  if (!isObject(raw)) return { settings, problems: ['el contenido no es un objeto'] };

  if (isObject(raw.server)) {
    const port = validatePort(raw.server.port);
    if (!port.ok) problems.push(port.message);
    else if (port.value !== undefined) settings.server.port = port.value;
    const host = validateListenHost(raw.server.host);
    if (!host.ok) problems.push(host.message);
    else if (host.value !== undefined) settings.server.host = host.value;
  }
  if (isObject(raw.remote) && raw.remote.sshHosts !== undefined) {
    const hosts = validateSshHosts(raw.remote.sshHosts);
    if (!hosts.ok) problems.push(hosts.message);
    else settings.remote.sshHosts = hosts.value;
  }
  return { settings, problems };
}
