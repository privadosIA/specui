/** Un destino SSH ya troceado: `[usuario@]host[:puerto]`. */
export interface SshDestination {
  user?: string;
  host: string;
  port?: number;
}

/**
 * `[usuario@]host[:puerto]`, donde `host` es un alias de `~/.ssh/config`, un nombre DNS, una IPv4 o una IPv6 entre corchetes.
 * Es estricto a propósito: el valor acaba como argumento del binario `ssh`, así que no puede empezar por `-`
 * (`-oProxyCommand=…`) ni llevar espacios ni caracteres de shell.
 */
const DESTINATION_RE = /^(?:([A-Za-z0-9_][A-Za-z0-9._-]*)@)?([A-Za-z0-9_][A-Za-z0-9._-]*|\[[0-9A-Fa-f:.]+\])(?::(\d{1,5}))?$/;

/** El destino troceado, o `null` si no es válido (formato o puerto fuera de 1–65535). Única definición de «destino válido». */
export function parseSshDestination(raw: unknown): SshDestination | null {
  if (typeof raw !== 'string') return null;
  const m = DESTINATION_RE.exec(raw.trim());
  if (!m) return null;
  const port = m[3] ? Number(m[3]) : undefined;
  if (port !== undefined && (port < 1 || port > 65535)) return null;
  return { user: m[1], host: m[2], port };
}
