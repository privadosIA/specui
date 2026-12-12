import { execFile, spawn } from 'child_process';
import { createHash } from 'crypto';
import { mkdir, unlink } from 'fs/promises';
import { homedir } from 'os';
import { basename, join } from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

/**
 * `workdir` puede ser una ruta local real o un URI `ssh://usuario@host[:puerto]/ruta`
 * apuntando a otra máquina — ver "Carpetas remotas por SSH" en la documentación. La
 * autenticación se delega por completo en `~/.ssh/config` + ssh-agent del
 * sistema: aquí nunca se gestionan credenciales propias, solo se invoca el
 * binario `ssh` (nunca una librería tipo `ssh2`), así que se heredan gratis
 * alias de Host, ProxyJump, IdentityFile, ControlMaster, etc.
 */
export interface LocalTarget {
  kind: 'local';
  path: string;
}

export interface SshTarget {
  kind: 'ssh';
  user?: string;
  host: string;
  port?: number;
  path: string;
  /** El `workdir` original tal cual, para loguear/mostrar — nunca para volver a parsear. */
  raw: string;
}

export type RemoteTarget = LocalTarget | SshTarget;

/**
 * Si `workdir` no empieza por `ssh://` o el URI no es válido, se trata como
 * local sin más — un `isWorkdirAllowed()` posterior ya lo rechazará al no
 * ser un directorio real, así que no hace falta duplicar esa validación aquí.
 */
export function parseTarget(workdir: string): RemoteTarget {
  if (typeof workdir === 'string' && workdir.startsWith('ssh://')) {
    try {
      const url = new URL(workdir);
      if (url.hostname) {
        return {
          kind: 'ssh',
          user: url.username ? decodeURIComponent(url.username) : undefined,
          host: url.hostname,
          port: url.port ? Number(url.port) : undefined,
          path: decodeURIComponent(url.pathname) || '/',
          raw: workdir,
        };
      }
    } catch {
      // cae a 'local' abajo
    }
  }
  return { kind: 'local', path: workdir };
}

export function sshDestination(t: SshTarget): string {
  return t.user ? `${t.user}@${t.host}` : t.host;
}

export function sshPortArgs(t: SshTarget): string[] {
  return t.port ? ['-p', String(t.port)] : [];
}

/** Reconstruye un URI `ssh://...` a partir del target y una ruta absoluta
 *  remota distinta de `t.path` (p.ej. el resultado de `posixJoin`) — para
 *  mostrar/persistir un `saved_to` correcto sin depender de trocear `t.raw`,
 *  fràgil si la ruta original llevaba caracteres URL-encoded. */
export function formatSshUri(t: SshTarget, path: string): string {
  const auth = t.user ? `${t.user}@` : '';
  const port = t.port ? `:${t.port}` : '';
  return `ssh://${auth}${t.host}${port}${path}`;
}

/** Comillas simples POSIX seguras para interpolar en un comando de shell remoto. */
export function quotePosix(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** `cd '<path>' && <cmd>` — el `cd` se ejecuta en el shell remoto que arranca `ssh`. */
export function remoteCd(t: SshTarget, cmd: string): string {
  return `cd ${quotePosix(t.path)} && ${cmd}`;
}

/**
 * IMPORTANTE — el shell que interpreta el string que le pasamos a `ssh` es
 * el shell de **login** del usuario remoto (lo decide `sshd`, no algo que
 * podamos elegir desde aquí), que no tiene por qué ser POSIX: bug real
 * encontrado probando la lectura remota contra una Raspberry Pi CachyOS, cuyo
 * shell de login es `fish` — no entiende `if/then/elif/fi`. `&&`/`;`/`||`/
 * comillas simples sí funcionan igual en fish y en POSIX sh (de ahí que el
 * resto del código remoto no lo notara antes), así que todo comando remoto
 * nuevo debe construirse solo con eso, nunca con keywords de control de
 * flujo POSIX (`if`, `case`, `for`...). Se probó envolver todo en `sh -c
 * '<cmd>'` para esquivar esto, pero las reglas de escapado de comillas
 * simples de fish NO son idénticas a las de POSIX (fish interpreta `\'`
 * dentro de comillas simples; POSIX no interpreta nada ahí) — cualquier
 * ruta con el técnica de escapado `'\''` que ya usa `quotePosix` para anidar
 * comillas se corrompía al pasar primero por el parser de fish. Se descartó
 * esa vía tras confirmarlo en real, no es una opción viable sin reescribir
 * el transporte para evitar por completo que fish reparse el comando.
 */
export interface ExecRemoteOptions {
  timeout?: number;
  maxBuffer?: number;
  signal?: AbortSignal;
  closeStdin?: boolean; // `ssh -n` — ver execCliCommand() en exec-cli.ts
  /** Sin conexión maestra persistente: para probar un destino que aún no se usa sin dejar un socket vivo diez minutos. */
  noControl?: boolean;
}

const SSH_BASE_ARGS = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10'];

/**
 * Multiplexado de conexión SSH por destino (`user@host:puerto`) — sin esto,
 * cada llamada (`ls`, `cat`, una tarea, un commit git...) renegocia TCP+auth
 * desde cero, que es imperceptible para una sola tarea puntual pero
 * inaceptable para el gestor de archivos remoto (varias llamadas por
 * segundo al expandir el árbol). Usa el propio `ControlMaster` de OpenSSH
 * (uno de los beneficios "gratis" de delegar la
 * autenticación en el binario `ssh` del sistema) en vez de una librería o un
 * canal propio: la primera llamada a un destino deja una conexión maestra
 * viva (socket unix en `~/.specui/ssh-ctl/`), y el resto la reutilizan
 * con `-o ControlMaster=auto -S <socket>` — sin handshake nuevo.
 *
 * Cacheado en memoria por destino, no por llamada: `ControlPersist=600`
 * dentro de la propia conexión maestra la mantiene viva 10 min desde el
 * último uso sin que este proceso tenga que llevar un timer, y sobrevive a
 * un reinicio del backend (el master corre `-f` en segundo plano,
 * independiente del proceso Node que lo lanzó) — de ahí que antes de crear
 * uno nuevo se compruebe con `ssh -O check` si ya hay uno vivo del arranque
 * anterior, en vez de asumir que hace falta crearlo.
 */
const controlMasters = new Map<string, Promise<string | null>>();
/** Cooldown tras un fallo de ControlMaster (host no soporta unix sockets,
 *  entorno restringido, etc.) — evita reintentar en cada llamada, pero sin
 *  descartar el destino para siempre (un fallo puede ser transitorio). */
const CONTROL_MASTER_RETRY_COOLDOWN_MS = 60_000;
const controlMasterFailures = new Map<string, number>();

function controlDir(): string {
  return process.env.SPECUI_SSH_CONTROL_DIR ?? join(homedir(), '.specui', 'ssh-ctl');
}

function controlSocketPath(target: SshTarget): string {
  const key = `${sshDestination(target)}:${target.port ?? 22}`;
  const hash = createHash('sha1').update(key).digest('hex').slice(0, 16);
  return join(controlDir(), `${hash}.sock`);
}

/**
 * Asegura una conexión maestra para `target` y devuelve su `ControlPath`, o
 * `null` si no se pudo establecer (se sigue funcionando, solo sin la mejora
 * de latencia — nunca bloquea la llamada real). Deduplicado por destino: N
 * llamadas concurrentes al mismo host mientras se establece comparten la
 * misma promesa, así que nunca compiten por crear dos masters a la vez.
 */
async function ensureControlMaster(target: SshTarget): Promise<string | null> {
  const key = `${sshDestination(target)}:${target.port ?? 22}`;
  const lastFailure = controlMasterFailures.get(key);
  if (lastFailure !== undefined && Date.now() - lastFailure < CONTROL_MASTER_RETRY_COOLDOWN_MS) {
    return null;
  }
  const cached = controlMasters.get(key);
  if (cached) return cached;

  const promise = (async () => {
    const socketPath = controlSocketPath(target);
    await mkdir(controlDir(), { recursive: true, mode: 0o700 });

    try {
      await execFileAsync('ssh', ['-S', socketPath, '-O', 'check', sshDestination(target)], { timeout: 5_000 });
      return socketPath; // master ya vivo (p.ej. de un arranque anterior del backend)
    } catch {
      // no hay master vivo en ese socket — sigue abajo para crear uno nuevo
    }

    await unlink(socketPath).catch(() => {}); // limpia un socket obsoleto antes de reusar la ruta
    try {
      await execFileAsync('ssh', [
        ...SSH_BASE_ARGS, ...sshPortArgs(target), '-M', '-N', '-f',
        '-o', 'ControlPersist=600', '-S', socketPath, sshDestination(target),
      ], { timeout: 15_000 });
      return socketPath;
    } catch {
      controlMasterFailures.set(key, Date.now());
      controlMasters.delete(key); // permite reintentar tras el cooldown
      return null;
    }
  })();

  controlMasters.set(key, promise);
  return promise;
}

/** Exportada para los puntos que invocan `ssh` directamente en vez de pasar
 *  por `execFileRemote`/`execRemoteShell` (p.ej. `isWorkdirAllowedAsync`). */
export async function controlArgsFor(target: SshTarget): Promise<string[]> {
  const socketPath = await ensureControlMaster(target);
  if (!socketPath) return [];
  return ['-o', 'ControlMaster=auto', '-o', 'ControlPersist=600', '-S', socketPath];
}

/**
 * Ejecuta `bin` con `args` en la máquina remota: `bin` se pasa por
 * `basename()` (una ruta local absoluta no significa nada en la máquina remota,
 * se resuelve por su propio PATH) y `args` se citan con `quotePosix`. Sin
 * `-tt`: importa conservar `stdout`/`stderr` separados (mensajes de error de
 * `git`, `find`...); con un pty ambos se fusionan en un único stream. Trade-off
 * documentado: la cancelación depende de que el sshd remoto note el cierre
 * del canal.
 */
export async function execFileRemote(
  target: SshTarget, bin: string, args: string[], opts: ExecRemoteOptions = {},
): Promise<{ stdout: string; stderr: string }> {
  const inner = [basename(bin), ...args].map(quotePosix).join(' ');
  const ctrlArgs = opts.noControl ? ['-o', 'ControlMaster=no', '-o', 'ControlPersist=no'] : await controlArgsFor(target);
  const { closeStdin, noControl, ...execOpts } = opts;
  return execFileAsync('ssh', [
    ...ctrlArgs, ...SSH_BASE_ARGS, ...(closeStdin ? ['-n'] : []), ...sshPortArgs(target), sshDestination(target), remoteCd(target, inner),
  ], execOpts);
}

/**
 * Igual que `execFileRemote`, pero `command` es una cadena de shell ya
 * compuesta (una tarea `shell`, un comando de validación...) que el shell
 * remoto debe interpretar entera (`&&`, `|`, variables...) — mismo nivel de
 * confianza que ya tiene ese texto al correr localmente con `shell: true`
 * (ver `common/exec-abortable.ts`), no se cita como un único argumento.
 */
export async function execRemoteShell(
  target: SshTarget, command: string, opts: ExecRemoteOptions = {},
): Promise<{ stdout: string; stderr: string }> {
  const ctrlArgs = await controlArgsFor(target);
  return execFileAsync('ssh', [
    ...ctrlArgs, ...SSH_BASE_ARGS, ...sshPortArgs(target), sshDestination(target), remoteCd(target, command),
  ], opts);
}

/**
 * Igual que `execRemoteShell`, pero devuelve `stdout`/`stderr` como `Buffer`
 * — necesario para leer contenido binario-seguro (el gestor de archivos
 * remoto hace el mismo sniffing de byte nulo que ya hace la versión local
 * sobre el fichero completo, no solo sobre texto). `promisify(execFile)`
 * resuelve su overload de tipos en tiempo de compilación, así que pasarle
 * `encoding: 'buffer'` en runtime vía `execFileAsync` seguiría tipando el
 * resultado como `string` — de ahí que aquí se envuelva `execFile` a mano
 * en vez de reusar `execFileAsync`.
 */
export async function execRemoteShellBuffer(
  target: SshTarget, command: string, opts: ExecRemoteOptions = {},
): Promise<{ stdout: Buffer; stderr: Buffer }> {
  const ctrlArgs = await controlArgsFor(target);
  return new Promise((resolvePromise, reject) => {
    execFile('ssh', [
      ...ctrlArgs, ...SSH_BASE_ARGS, ...sshPortArgs(target), sshDestination(target), remoteCd(target, command),
    ], { encoding: 'buffer', timeout: opts.timeout, maxBuffer: opts.maxBuffer, signal: opts.signal }, (err, stdout, stderr) => {
      if (err) { reject(Object.assign(err, { stderr })); return; }
      resolvePromise({ stdout, stderr });
    });
  });
}

/** Concatenación POSIX simple — a diferencia de `path.resolve()`, que asume
 *  rutas del sistema de ficheros local. */
export function posixJoin(base: string, rel: string): string {
  return `${base.replace(/\/+$/, '')}/${rel.replace(/^\/+/, '')}`;
}

export async function remoteFileExists(target: SshTarget, path: string): Promise<boolean> {
  try {
    const ctrlArgs = await controlArgsFor(target);
    await execFileAsync('ssh', [
      ...ctrlArgs, ...SSH_BASE_ARGS, ...sshPortArgs(target), sshDestination(target), `test -e ${quotePosix(path)}`,
    ], { timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Escribe `content` en `path` en la máquina remota — usa `spawn` (no
 * `execFile`) para poder escribir por el stdin del `cat > ruta` remoto:
 * binario-seguro y sin el límite de tamaño de un argumento de línea de
 * comandos (a diferencia de pasar el contenido citado como argv, que sí lo
 * tendría). Crea los directorios padre que falten.
 */
export async function writeRemoteFile(target: SshTarget, path: string, content: string): Promise<void> {
  const ctrlArgs = await controlArgsFor(target);
  return new Promise((resolvePromise, reject) => {
    const remoteCmd = `mkdir -p -- "$(dirname ${quotePosix(path)})" && cat > ${quotePosix(path)}`;
    const child = spawn('ssh', [
      ...ctrlArgs, ...SSH_BASE_ARGS, ...sshPortArgs(target), sshDestination(target), remoteCd(target, remoteCmd),
    ]);
    let stderr = '';
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(stderr.trim() || `ssh salió con código ${code}`));
    });
    child.stdin.write(content);
    child.stdin.end();
  });
}
