import { execFile } from 'child_process';
import { promisify } from 'util';
import { execFileRemote, parseTarget } from './remote-target';

const execFileAsync = promisify(execFile);

export interface ExecCliOptions {
  timeout?: number;
  maxBuffer?: number;
  signal?: AbortSignal;
}

export interface ExecCliResult {
  stdout: string;
  stderr: string;
}

/** Límite de salida por defecto (el de Node, 1 MB, se queda corto con `find` sobre un proyecto grande). */
const DEFAULT_MAX_BUFFER = 8 * 1024 * 1024;

/**
 * Ejecuta `bin args…` en `workdir`, que es una ruta local o un URI `ssh://usuario@host[:puerto]/ruta`.
 *
 * - Local: `execFile` con `cwd` en la carpeta, sin shell (los argumentos no se reinterpretan).
 * - Remoto: el binario `ssh` del sistema (ver `execFileRemote`): `cd '<ruta>' && '<bin>' '<arg>'…`,
 *   con stdin cerrado (`ssh -n`) porque nunca se le envía nada.
 *
 * Si el proceso falla, la promesa se rechaza con el error de Node, que lleva `stdout`, `stderr` y `code`.
 */
export async function execCliCommand(
  bin: string,
  args: string[],
  workdir: string,
  opts: ExecCliOptions = {},
): Promise<ExecCliResult> {
  const target = parseTarget(workdir);
  const options = { timeout: opts.timeout, maxBuffer: opts.maxBuffer ?? DEFAULT_MAX_BUFFER, signal: opts.signal };

  if (target.kind === 'ssh') {
    return execFileRemote(target, bin, args, { ...options, closeStdin: true });
  }
  const { stdout, stderr } = await execFileAsync(bin, args, { ...options, cwd: target.path, encoding: 'utf8' });
  return { stdout, stderr };
}
