import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { homedir } from 'os';
import { basename, dirname, isAbsolute, join } from 'path';

/** Un host del `~/.ssh/config` con alias explícito (los patrones `*`, `?`, `!` no son destinos). */
export interface SshConfigHost {
  alias: string;
  /** Solo en los hosts guardados en los ajustes: la etiqueta que se muestra en el selector. */
  label?: string;
  /** Solo en los guardados: `saved`. Los de `~/.ssh/config` no llevan campo. */
  source?: 'saved';
  hostName?: string;
  user?: string;
  port?: number;
}

const MAX_INCLUDE_DEPTH = 3;

/** `Key value`, `Key=value` o `Key "value con espacios"` → [clave en minúsculas, valor] */
function splitDirective(line: string): [string, string] | null {
  const m = line.match(/^([A-Za-z]+)\s*(?:=\s*|\s+)(.+)$/);
  if (!m) return null;
  let value = m[2].trim();
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
  return [m[1].toLowerCase(), value];
}

const isPattern = (alias: string): boolean => /[*?!]/.test(alias);

/** Hosts de un texto de `ssh_config`, sin resolver `Include` (ver `readSshHosts`). Un `Host a b` aporta dos alias. */
export function parseSshConfig(text: string): { hosts: SshConfigHost[]; includes: string[] } {
  const hosts: SshConfigHost[] = [];
  const includes: string[] = [];
  let current: SshConfigHost[] = [];

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const directive = splitDirective(line);
    if (!directive) continue;
    const [key, value] = directive;

    if (key === 'include') {
      includes.push(...value.split(/\s+/).filter(Boolean));
    } else if (key === 'host') {
      current = value.split(/\s+/).filter(a => a && !isPattern(a)).map(alias => ({ alias }));
      hosts.push(...current);
    } else if (key === 'match') {
      current = [];
    } else if (current.length) {
      for (const h of current) {
        if (key === 'hostname') h.hostName = value;
        else if (key === 'user') h.user = value;
        else if (key === 'port' && /^\d{1,5}$/.test(value)) h.port = Number(value);
      }
    }
  }
  return { hosts, includes };
}

/** Un patrón de `Include` solo admite comodines en el último segmento (`conf.d/*`, `~/.ssh/hosts-*.conf`). */
function expandInclude(pattern: string, sshDir: string, home: string): string[] {
  const full = pattern.startsWith('~') ? join(home, pattern.slice(1)) : isAbsolute(pattern) ? pattern : join(sshDir, pattern);
  const dir = dirname(full);
  const name = basename(full);
  if (!/[*?]/.test(name)) return existsSync(full) ? [full] : [];
  if (!existsSync(dir)) return [];
  const re = new RegExp('^' + name.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
  return readdirSync(dir).filter(f => re.test(f)).sort().map(f => join(dir, f)).filter(f => statSync(f).isFile());
}

/**
 * Hosts del fichero de configuración de ssh (`~/.ssh/config` o `SPECUI_SSH_CONFIG`) y de sus `Include`.
 * Solo lectura: SpecUI no guarda hosts ni credenciales, solo los lista para elegir uno.
 */
export function readSshHosts(file = process.env.SPECUI_SSH_CONFIG || join(homedir(), '.ssh', 'config'), depth = 0): SshConfigHost[] {
  if (depth > MAX_INCLUDE_DEPTH || !existsSync(file)) return [];
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  const { hosts, includes } = parseSshConfig(text);
  const sshDir = dirname(file);
  const fromIncludes = includes.flatMap(inc => expandInclude(inc, sshDir, homedir()).flatMap(f => readSshHosts(f, depth + 1)));
  const seen = new Set<string>();
  return [...hosts, ...fromIncludes].filter(h => !seen.has(h.alias) && !!seen.add(h.alias));
}
