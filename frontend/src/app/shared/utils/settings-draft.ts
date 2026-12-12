import { SettingsDraft, SettingsDraftErrors, SettingsPatch, SshHostSetting, StoredSettings } from '../models/settings.models';

// Mismos límites que el servidor (`settings-validation.ts`); el servidor sigue siendo la autoridad.
export const MAX_SSH_HOSTS = 5;
export const MAX_LABEL_LENGTH = 40;

const DESTINATION_RE = /^(?:([A-Za-z0-9_][A-Za-z0-9._-]*)@)?([A-Za-z0-9_][A-Za-z0-9._-]*|\[[0-9A-Fa-f:.]+\])(?::(\d{1,5}))?$/;
const LISTEN_HOST_RE = /^(?:[A-Za-z0-9][A-Za-z0-9._-]*|[0-9A-Fa-f:.]*:[0-9A-Fa-f:.]*)$/;

export const DESTINATION_HINT = 'Usa usuario@host[:puerto], sin espacios ni símbolos.';

export function isSshDestination(raw: string): boolean {
  const m = DESTINATION_RE.exec(raw.trim());
  if (!m) return false;
  const port = m[3] ? Number(m[3]) : undefined;
  return port === undefined || (port >= 1 && port <= 65535);
}

export function isValidPort(raw: string): boolean {
  return /^\d+$/.test(raw.trim()) && Number(raw) >= 1 && Number(raw) <= 65535;
}

export function toDraft(settings: StoredSettings): SettingsDraft {
  return {
    server: { port: settings.server.port?.toString() ?? '', host: settings.server.host ?? '' },
    sshHosts: settings.remote.sshHosts.map(h => ({ ...h })),
  };
}

/** Una fila sin destino ni etiqueta es una fila vacía: no se guarda ni se valida. */
const isEmptyRow = (row: SshHostSetting): boolean => !row.destination.trim() && !row.label.trim();

export function draftErrors(draft: SettingsDraft): SettingsDraftErrors {
  const errors: SettingsDraftErrors = { hosts: [] };
  const port = draft.server.port.trim();
  if (port && !isValidPort(port)) errors.port = 'El puerto debe ser un entero entre 1 y 65535.';
  const host = draft.server.host.trim();
  if (host && !LISTEN_HOST_RE.test(host)) errors.host = 'La interfaz no es válida (una IP, p. ej. 127.0.0.1 o 0.0.0.0, o un nombre de host).';

  const rows = draft.sshHosts.filter(r => !isEmptyRow(r));
  if (rows.length > MAX_SSH_HOSTS) errors.hostsList = `Como máximo ${MAX_SSH_HOSTS} hosts guardados.`;
  const seen = new Set<string>();
  errors.hosts = draft.sshHosts.map(row => {
    const e: { destination?: string; label?: string } = {};
    if (isEmptyRow(row)) return e;
    const destination = row.destination.trim();
    if (!destination) e.destination = 'El destino es obligatorio.';
    else if (!isSshDestination(destination)) e.destination = DESTINATION_HINT;
    else if (seen.has(destination.toLowerCase())) e.destination = 'Este destino está repetido.';
    else seen.add(destination.toLowerCase());
    if (row.label.trim().length > MAX_LABEL_LENGTH) e.label = `Como máximo ${MAX_LABEL_LENGTH} caracteres.`;
    return e;
  });
  return errors;
}

export function hasDraftErrors(errors: SettingsDraftErrors): boolean {
  return !!(errors.port || errors.host || errors.hostsList || errors.hosts.some(e => e.destination || e.label));
}

/** Lo que se enviará al servidor: valores recortados, sin filas vacías, y vacío = «sin valor» (`null`). */
export function toPatch(draft: SettingsDraft): SettingsPatch {
  const port = draft.server.port.trim();
  return {
    server: { port: port ? Number(port) : null, host: draft.server.host.trim() || null },
    remote: {
      sshHosts: draft.sshHosts.filter(r => !isEmptyRow(r)).map(r => ({ destination: r.destination.trim(), label: r.label.trim() })),
    },
  };
}

/** ¿Hay algo distinto de lo guardado? Compara lo que se enviaría, así que espacios y filas vacías no cuentan. */
export function isDraftDirty(draft: SettingsDraft, saved: SettingsDraft): boolean {
  return JSON.stringify(toPatch(draft)) !== JSON.stringify(toPatch(saved));
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);

/** ¿Escuchar en esta interfaz deja la API al alcance de la red? Vacío = la de por defecto (127.0.0.1). */
export function isExposedHost(host: string): boolean {
  const h = host.trim().toLowerCase();
  return !!h && !LOOPBACK.has(h) && !h.startsWith('127.');
}
