import { spawn } from 'child_process';

export interface ExecAbortableOptions {
  cwd: string;
  timeout: number;
  signal?: AbortSignal;
  shell?: string;
}

export interface ExecAbortableResult {
  stdout: string;
  stderr: string;
}

/**
 * Como child_process.exec, pero mata el árbol de procesos completo (grupo
 * de procesos), no solo el proceso del shell, al abortar o al superar el
 * timeout. child_process.exec siempre pasa el comando por un shell
 * (`/bin/sh -c "..."`) — para un comando compuesto (`a && b`, `a || b`) el
 * shell crea un proceso hijo por cada parte, y matar solo el shell (lo que
 * hace la opción `signal` nativa de exec/execFile) no mata a esos hijos:
 * quedan huérfanos y siguen corriendo. Se descubrió así, probándolo en real
 * — cancelar una tarea `sleep 60 && echo done` mataba el `sh -c` pero
 * `sleep` seguía vivo.
 *
 * `detached: true` mete el proceso en su propio grupo; `process.kill(-pid, ...)`
 * (pid negativo) manda la señal a todo ese grupo de una vez.
 */
export function execAbortable(command: string, opts: ExecAbortableOptions): Promise<ExecAbortableResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, {
      cwd: opts.cwd,
      shell: opts.shell ?? true,
      detached: true,
    });

    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (d) => { stdout += d; });
    child.stderr?.on('data', (d) => { stderr += d; });

    let timedOut = false;
    const killGroup = () => {
      if (child.pid) {
        try { process.kill(-child.pid, 'SIGTERM'); } catch { /* el grupo ya terminó */ }
      }
    };

    const timeoutHandle = setTimeout(() => { timedOut = true; killGroup(); }, opts.timeout);
    const onAbort = () => killGroup();
    opts.signal?.addEventListener('abort', onAbort, { once: true });

    const cleanup = () => {
      clearTimeout(timeoutHandle);
      opts.signal?.removeEventListener('abort', onAbort);
    };

    child.on('error', (err) => { cleanup(); reject(err); });

    child.on('close', (code) => {
      cleanup();
      if (opts.signal?.aborted) {
        reject(Object.assign(new Error('Cancelado por el usuario'), { stdout, stderr, aborted: true }));
        return;
      }
      if (timedOut) {
        reject(Object.assign(new Error(`Comando superó el timeout de ${opts.timeout}ms`), { stdout, stderr, killed: true }));
        return;
      }
      if (code !== 0) {
        reject(Object.assign(new Error(stderr || stdout || `Comando terminó con código ${code}`), { stdout, stderr }));
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}
