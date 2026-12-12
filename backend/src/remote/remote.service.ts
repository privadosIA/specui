import { BadRequestException, Injectable } from '@nestjs/common';
import { execFileRemote, SshTarget } from '../common/remote-target';
import { parseSshDestination } from '../common/ssh-destination';
import { SettingsService } from '../settings/settings.service';
import { readSshHosts, SshConfigHost } from './ssh-config';

export interface BrowseDirResponse {
  /** Ruta absoluta ya resuelta (sin `..` ni enlaces) de la carpeta listada */
  path: string;
  /** Nombres de subcarpetas (sin barra final, sin las ocultas) en orden alfabético */
  entries: string[];
}

const TIMEOUT_MS = 15_000;

/** Navegación por carpetas de un host SSH, con el binario `ssh` del sistema (ver `remote-target`). */
@Injectable()
export class RemoteService {
  constructor(private readonly settings: SettingsService) {}

  /**
   * Hosts del `~/.ssh/config` con alias explícito, más los guardados en los ajustes (con su etiqueta). Un guardado igual a un
   * alias del config no se repite (gana el config, que lleva más datos). Si los ajustes no se pueden leer, solo salen los del config.
   */
  sshHosts(): { hosts: SshConfigHost[] } {
    const fromConfig = readSshHosts();
    let saved: SshConfigHost[] = [];
    try {
      const known = new Set(fromConfig.map(h => h.alias));
      saved = this.settings.stored().remote.sshHosts
        .filter(h => !known.has(h.destination))
        .map(h => ({ alias: h.destination, ...(h.label ? { label: h.label } : {}), source: 'saved' as const }));
    } catch {
      // un fallo de los ajustes no debe romper el explorador remoto
    }
    return { hosts: [...fromConfig, ...saved] };
  }

  /**
   * Prueba un destino: `printenv HOME` (solo lectura, no cambia nada en el remoto) con el `ssh` no interactivo de siempre.
   * Devuelve el resultado o el motivo exacto del fallo —nunca un error HTTP— para que el diálogo pueda explicarlo.
   */
  async test(destination: string, timeoutMs = TIMEOUT_MS): Promise<{ ok: true; ms: number } | { ok: false; reason: string }> {
    const parsed = parseSshDestination(destination);
    if (!parsed) return { ok: false, reason: `Destino no válido: "${destination}". Usa usuario@host[:puerto].` };
    const target = this.target(destination, '/');
    const started = Date.now();
    try {
      await execFileRemote(target, 'printenv', ['HOME'], { timeout: timeoutMs, closeStdin: true, noControl: true });
      return { ok: true, ms: Date.now() - started };
    } catch (err: any) {
      if (err?.killed || err?.signal === 'SIGTERM') return { ok: false, reason: `Sin respuesta en ${timeoutMs / 1000} s.` };
      return { ok: false, reason: String(err?.stderr || err?.message || 'Error de ssh').trim().split('\n')[0] };
    }
  }

  async browse(host: string, path?: string): Promise<BrowseDirResponse> {
    const target = this.target(host, '/');
    const start = path ? this.absolutePath(path) : await this.home(target);

    const resolved = (await this.run({ ...target, path: start }, 'pwd', ['-P'])).trim();
    if (!resolved.startsWith('/')) throw new BadRequestException(`No se pudo resolver la carpeta: ${start}`);

    // `env` esquiva alias del shell de login remoto (fish, `ls` → `eza`…); `LC_ALL=C` fija el orden y el formato.
    // `-p` marca las carpetas con `/`, `-L` hace que un enlace a carpeta cuente como carpeta; sin `-A` no salen las ocultas.
    const out = await this.run({ ...target, path: resolved }, 'env', ['LC_ALL=C', 'ls', '-1pL'], true);
    const entries = out.split('\n').filter(l => l.endsWith('/') && l.length > 1 && !l.startsWith('.')).map(l => l.slice(0, -1)).sort();
    return { path: resolved, entries };
  }

  async mkdir(host: string, path: string): Promise<{ ok: true }> {
    const target = this.target(host, '/');
    await this.run(target, 'mkdir', ['--', this.absolutePath(path)]);
    return { ok: true };
  }

  private target(host: string, path: string): SshTarget {
    const d = parseSshDestination(host);
    if (!d) throw new BadRequestException(`Host no válido: "${host}"`);
    return { kind: 'ssh', user: d.user, host: d.host, port: d.port, path, raw: `ssh://${host.trim()}${path}` };
  }

  private absolutePath(path: string): string {
    if (typeof path !== 'string' || !path.startsWith('/') || /[\0\n\r]/.test(path)) throw new BadRequestException(`Ruta no válida: "${path}" (debe ser absoluta)`);
    return path;
  }

  private async home(target: SshTarget): Promise<string> {
    const home = (await this.run(target, 'printenv', ['HOME'])).trim();
    return home.startsWith('/') ? home : '/';
  }

  /** Ejecuta en el host; un fallo sale como 400 con lo que dijo el remoto (o `ssh`). `tolerant`: usa la salida parcial de un comando que falla. */
  private async run(target: SshTarget, bin: string, args: string[], tolerant = false): Promise<string> {
    try {
      return (await execFileRemote(target, bin, args, { timeout: TIMEOUT_MS, closeStdin: true })).stdout;
    } catch (err: any) {
      if (tolerant && typeof err?.stdout === 'string' && err.stdout) return err.stdout;
      throw new BadRequestException(String(err?.stderr || err?.message || 'Error de ssh').trim().split('\n')[0]);
    }
  }
}
