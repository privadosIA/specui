import * as fs from 'fs';
import * as path from 'path';
import { execCliCommand } from '../common/exec-cli';
import { parseTarget } from '../common/remote-target';

export type WorkdirRejection = 'empty' | 'relative' | 'not-found' | 'not-directory' | 'outside-root' | 'unreachable';

export type WorkdirCheck = { ok: true } | { ok: false; reason: WorkdirRejection };

/** Tiempo máximo para comprobar un workdir remoto (el `ConnectTimeout` de ssh es de 10 s). */
const REMOTE_CHECK_TIMEOUT_MS = 8_000;

export function isPathWithin(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/** Raíz opcional que restringe los workdirs LOCALES (`WORKDIR_ROOT`); sin ella no hay restricción. */
function workdirRoot(): string | undefined {
  const root = process.env.WORKDIR_ROOT?.trim();
  return root ? path.resolve(root) : undefined;
}

function checkLocal(workdir: string): WorkdirCheck {
  // Una ruta relativa ("proyecto", "../x") se resolvería contra el cwd del backend: no es lo que el usuario eligió.
  if (!path.isAbsolute(workdir)) return { ok: false, reason: 'relative' };

  let stat: fs.Stats;
  try {
    stat = fs.statSync(workdir);
  } catch {
    return { ok: false, reason: 'not-found' };
  }
  if (!stat.isDirectory()) return { ok: false, reason: 'not-directory' };

  const root = workdirRoot();
  if (root && !isPathWithin(path.resolve(workdir), root)) return { ok: false, reason: 'outside-root' };

  return { ok: true };
}

/**
 * Valida un `workdir`: ruta local absoluta que existe y es un directorio (y, si hay `WORKDIR_ROOT`, dentro de ella)
 * o URI `ssh://usuario@host[:puerto]/ruta` alcanzable cuya carpeta existe. `WORKDIR_ROOT` no aplica a remotos.
 *
 * En remoto basta con que el `cd` previo de `execFileRemote` funcione: falla si la ruta no existe o no es un directorio.
 */
export async function checkWorkdir(workdir: string): Promise<WorkdirCheck> {
  if (!workdir || typeof workdir !== 'string' || !workdir.trim()) return { ok: false, reason: 'empty' };

  const target = parseTarget(workdir);
  if (target.kind === 'local') return checkLocal(target.path);

  try {
    await execCliCommand('true', [], workdir, { timeout: REMOTE_CHECK_TIMEOUT_MS });
    return { ok: true };
  } catch {
    return { ok: false, reason: 'unreachable' };
  }
}

export async function isWorkdirAllowedAsync(workdir: string): Promise<boolean> {
  return (await checkWorkdir(workdir)).ok;
}
