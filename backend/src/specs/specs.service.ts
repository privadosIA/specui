import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { existsSync } from 'fs';
import { mkdir, readFile, stat, writeFile } from 'fs/promises';
import { isAbsolute, join } from 'path';
import { execCliCommand } from '../common/exec-cli';
import { formatSshUri, parseTarget, posixJoin, writeRemoteFile } from '../common/remote-target';
import { isWorkdirAllowedAsync } from '../workdir/workdir-guard';
import { CHANGE_ID_RE, ScanResult, ScannedChange, copyChange, scanSource } from './specs-import';
import { loadOpenspecSnapshot, MAX_FILE_BYTES, OpenspecSnapshot } from './openspec-source';
import { SPEC_STATUSES, SpecStatus, TaskGroup, lintDelta, parseTasks, rewriteStatusLine } from './openspec-parse';
import {
  ChangeDetail, MIN_QUERY_LENGTH, SearchMatch, SearchScope, SpecsOverview,
  buildChangeDetail, buildOverview, isNotePath, searchSnapshot,
} from './openspec-overview';
import { CAPABILITY_NAME_RE, lintSpec } from './spec-text';

/**
 * Gestor de specs: lee (`overview`, `changeDetail`, `search`) y escribe (`save*`, `setStatus`, `importChanges`…)
 * `openspec/` de un proyecto local o `ssh://`. Nunca aplica deltas ni archiva: eso lo hace el CLI de OpenSpec.
 */
@Injectable()
export class SpecsService {
  private readonly logger = new Logger(SpecsService.name);

  // ── Lectura ───────────────────────────────────────────────────────────────

  /**
   * Foto de `openspec/` del proyecto, con una caché corta por workdir: el
   * resumen, el detalle de un cambio y la búsqueda salen de la misma lectura,
   * y en `ssh://` leerlo cuesta una llamada. `fresh` la salta (botón 🔃).
   */
  private readonly snapshots = new Map<string, { at: number; value: Promise<OpenspecSnapshot> }>();
  private static readonly SNAPSHOT_TTL_MS = 3000;

  private snapshot(workdir: string, fresh = false): Promise<OpenspecSnapshot> {
    const hit = this.snapshots.get(workdir);
    if (!fresh && hit && Date.now() - hit.at < SpecsService.SNAPSHOT_TTL_MS) return hit.value;
    const value = loadOpenspecSnapshot(workdir);
    this.snapshots.set(workdir, { at: Date.now(), value });
    value.catch(() => this.snapshots.delete(workdir));   // un fallo no se queda en caché
    return value;
  }

  /** Para las escrituras: tras guardar, lo siguiente que se lea ya es lo escrito. */
  invalidateSnapshot(workdir: string): void {
    this.snapshots.delete(workdir);
  }

  async overview(workdir: string, fresh = false): Promise<SpecsOverview> {
    const s = await this.snapshot(workdir, fresh);
    return buildOverview(s.files, s.dirs);
  }

  async changeDetail(workdir: string, id: string, archived: boolean): Promise<ChangeDetail | null> {
    // El id llega del cliente: solo se usa para buscar en la foto, nunca para formar una ruta de disco,
    // pero se rechaza igualmente lo que no puede ser el nombre de una carpeta.
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id ?? '')) throw new Error(`Id de cambio inválido: "${id}"`);
    const s = await this.snapshot(workdir);
    return buildChangeDetail(s.files, s.dirs, id, archived);
  }

  /** `tasks.md` lateral de una spec (la convención "Status line"), ya parseado; `null` si no tiene. */
  async capabilityTasks(workdir: string, capability: string): Promise<TaskGroup[] | null> {
    this.assertCapability(capability);
    const s = await this.snapshot(workdir);
    const f = s.files.find(x => x.path === `${s.dirs.specsDir}/${capability}/tasks.md`);
    return f ? parseTasks(f.content) : null;
  }

  async search(workdir: string, query: string, scope: SearchScope): Promise<SearchMatch[]> {
    if ((query ?? '').trim().length < MIN_QUERY_LENGTH) throw new Error(`La búsqueda necesita al menos ${MIN_QUERY_LENGTH} caracteres`);
    const s = await this.snapshot(workdir);
    return searchSnapshot(s.files, s.dirs, query.trim(), scope);
  }

  // ── Lectura / escritura ───────────────────────────────────────────────────

  private specPath(workdir: string, capability: string): string {
    const base = parseTarget(workdir).path;
    return parseTarget(workdir).kind === 'local'
      ? join(base, 'openspec', 'specs', capability, 'spec.md')
      : posixJoin(base, `openspec/specs/${capability}/spec.md`);
  }

  private async readText(workdir: string, path: string): Promise<string | null> {
    if (parseTarget(workdir).kind === 'local') {
      return existsSync(path) ? (await readFile(path, 'utf8')).trim() || null : null;
    }
    // `env`: esquiva alias del shell de login remoto (fish, `cat` → `bat`...)
    const out = await execCliCommand('env', ['cat', '--', path], workdir, { timeout: 15_000 }).then(r => r.stdout, () => '');
    return out.trim() || null;
  }

  private async writeText(workdir: string, path: string, content: string): Promise<void> {
    const target = parseTarget(workdir);
    if (target.kind === 'local') {
      await mkdir(join(path, '..'), { recursive: true });
      await writeFile(path, content, 'utf8');
    } else {
      await writeRemoteFile(target, path, content);
    }
  }

  /** Contenido EXACTO de un fichero (sin recortar: se va a reescribir), o `null` si no existe. */
  private async readRaw(workdir: string, path: string): Promise<string | null> {
    if (parseTarget(workdir).kind === 'local') {
      return existsSync(path) ? readFile(path, 'utf8') : null;
    }
    const probe = await execCliCommand('env', ['test', '-f', path], workdir, { timeout: 15_000 }).then(() => true, () => false);
    if (!probe) return null;
    return execCliCommand('env', ['cat', '--', path], workdir, { timeout: 15_000 }).then(r => r.stdout);
  }

  /**
   * Marca o desmarca UNA tarea de un `tasks.md` — el de una spec (`capability`) o el de un cambio ACTIVO (`change`);
   * los archivados son de solo lectura (no tienen `tasks.md` en esta ruta). Solo se toca la casilla de esa línea.
   * Se identifica por línea + texto: si lo que hay en disco ya no es esa tarea (alguien editó el fichero) → 409 y no
   * se escribe nada. Devuelve las tareas ya releídas.
   */
  async setTaskChecked(
    workdir: string,
    target: { capability?: string; change?: string },
    line: number,
    checked: boolean,
    text: string,
  ): Promise<TaskGroup[]> {
    if (!!target.capability === !!target.change) throw new BadRequestException('Indica una capacidad o un cambio, no ambos');
    if (!Number.isInteger(line) || line < 0) throw new BadRequestException('Línea inválida');
    if (typeof checked !== 'boolean') throw new BadRequestException('"checked" debe ser true o false');
    const { dirs } = await this.snapshot(workdir);
    let rel: string;
    if (target.capability) {
      this.assertCapability(target.capability);
      rel = `${dirs.specsDir}/${target.capability}/tasks.md`;
    } else {
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(target.change ?? '')) throw new BadRequestException(`Id de cambio inválido: "${target.change}"`);
      rel = `${dirs.changesDir}/${target.change}/tasks.md`;
    }
    const t = parseTarget(workdir);
    const abs = t.kind === 'local' ? join(t.path, rel) : posixJoin(t.path, rel);
    const raw = await this.readRaw(workdir, abs);
    if (raw === null) throw new NotFoundException(`No hay ${rel} (los cambios archivados son de solo lectura)`);
    const item = parseTasks(raw).flatMap(g => g.items).find(i => i.line === line);
    if (!item || item.text !== text) throw new ConflictException('La tarea ha cambiado en disco; recarga para verla como está ahora');
    let updated = raw;
    if (item.checked !== checked) {
      const lines = raw.split('\n');
      lines[line] = lines[line].replace(/^(\s*[-*]\s+\[)[ xX](\])/, (_m, a, b) => `${a}${checked ? 'x' : ' '}${b}`);
      updated = lines.join('\n');
      await this.writeText(workdir, abs, updated);
      this.invalidateSnapshot(workdir);
    }
    return parseTasks(updated);
  }

  // ── Edición ───────────────────────────────────────────────────────────────

  /** mtime en ms (en remoto, segundos × 1000: la misma precisión que la foto de `openspec/`), o `null` si no existe. */
  private async statMtime(workdir: string, path: string): Promise<number | null> {
    if (parseTarget(workdir).kind === 'local') return stat(path).then(s => s.mtimeMs, () => null);
    const out = await execCliCommand('env', ['stat', '-c', '%Y', '--', path], workdir, { timeout: 15_000 }).then(r => r.stdout.trim(), () => '');
    return /^\d+$/.test(out) ? Number(out) * 1000 : null;
  }

  private async absPath(workdir: string, rel: string): Promise<string> {
    const t = parseTarget(workdir);
    return t.kind === 'local' ? join(t.path, rel) : posixJoin(t.path, rel);
  }

  /** Escribe EXACTAMENTE `content` si el fichero sigue como lo leyó el cliente (`expectedMtimeMs`); 409 si cambió. Devuelve el mtime nuevo. */
  private async writeIfUnchanged(workdir: string, abs: string, content: string, expectedMtimeMs?: number): Promise<number> {
    const current = await this.statMtime(workdir, abs);
    if (current === null) throw new NotFoundException('El fichero ya no existe');
    if (typeof expectedMtimeMs === 'number' && current !== expectedMtimeMs) {
      this.invalidateSnapshot(workdir); // el "Recargar" que sigue tiene que leer lo que hay ahora, no la foto en caché
      throw new ConflictException('El fichero ha cambiado en disco desde que lo abriste');
    }
    await this.writeText(workdir, abs, content);
    this.invalidateSnapshot(workdir);
    return (await this.statMtime(workdir, abs)) ?? Date.now();
  }

  /**
   * Una nota (fichero suelto de la carpeta de cambios), de solo lectura. Sale de la foto de `openspec/` que ya se leyó
   * (una sola llamada SSH en remoto), así que no hay ninguna lectura más; y como la ruta tiene que ser una de las notas que
   * la propia foto lista, no hay forma de pedir `../` ni nada fuera de la carpeta de cambios. `truncated` = pasaba del tope.
   */
  async readNote(workdir: string, path: string): Promise<{ path: string; content: string; mtimeMs: number; truncated: boolean }> {
    const s = await this.snapshot(workdir);
    if (!isNotePath(path, s.dirs)) throw new BadRequestException(`"${path}" no es una nota de ${s.dirs.changesDir}/`);
    const file = s.files.find(f => f.path === path);
    if (!file) throw new NotFoundException('La nota ya no existe (usa «Releer»)');
    if (file.content.includes('\0')) throw new BadRequestException('La nota no es un fichero de texto');
    return { path, content: file.content, mtimeMs: file.mtimeMs, truncated: Buffer.byteLength(file.content) >= MAX_FILE_BYTES };
  }

  /** Texto exacto (sin recortar) y mtime de `spec.md` o del `tasks.md` lateral de una capacidad. */
  async readSpecFile(workdir: string, capability: string, file: 'spec.md' | 'tasks.md' = 'spec.md'): Promise<{ content: string; mtimeMs: number } | null> {
    this.assertCapability(capability);
    const { dirs } = await this.snapshot(workdir);
    const abs = await this.absPath(workdir, `${dirs.specsDir}/${capability}/${file}`);
    const content = await this.readRaw(workdir, abs);
    if (content === null) return null;
    return { content, mtimeMs: (await this.statMtime(workdir, abs)) ?? 0 };
  }

  /** Guarda lo escrito en el editor (spec o tasks.md lateral) tal cual, con control de conflicto. */
  async saveSpecFile(workdir: string, capability: string, file: 'spec.md' | 'tasks.md', content: string, expectedMtimeMs?: number): Promise<{ mtimeMs: number }> {
    this.assertCapability(capability);
    if (file !== 'spec.md' && file !== 'tasks.md') throw new BadRequestException('Solo spec.md o tasks.md');
    if (typeof content !== 'string') throw new BadRequestException('Falta el contenido');
    if (file === 'spec.md' && !content.trim()) throw new BadRequestException('La spec está vacía');
    const { dirs } = await this.snapshot(workdir);
    const abs = await this.absPath(workdir, `${dirs.specsDir}/${capability}/${file}`);
    const mtimeMs = await this.writeIfUnchanged(workdir, abs, content, expectedMtimeMs);
    this.logger.log(`${file} editado: ${capability} en ${workdir}`);
    return { mtimeMs };
  }

  /** Un `.md` de un cambio ACTIVO. Los archivados y las rutas fuera del cambio se rechazan. */
  async saveChangeFile(workdir: string, id: string, path: string, content: string, expectedMtimeMs?: number): Promise<{ mtimeMs: number }> {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id ?? '')) throw new BadRequestException(`Id de cambio inválido: "${id}"`);
    if (typeof content !== 'string') throw new BadRequestException('Falta el contenido');
    const segments = (path ?? '').split('/');
    if (!path || !/\.md$/i.test(path) || path.startsWith('/') || segments.some(s => s === '' || s === '.' || s === '..')) {
      throw new BadRequestException(`Ruta no válida dentro del cambio: "${path}" (solo ficheros .md)`);
    }
    const { dirs } = await this.snapshot(workdir);
    const abs = await this.absPath(workdir, `${dirs.changesDir}/${id}/${path}`);
    if ((await this.statMtime(workdir, abs)) === null) {
      throw new NotFoundException(`No existe ${path} en el cambio activo "${id}" (los archivados son de solo lectura)`);
    }
    const mtimeMs = await this.writeIfUnchanged(workdir, abs, content, expectedMtimeMs);
    this.logger.log(`Cambio ${id}: ${path} editado en ${workdir}`);
    return { mtimeMs };
  }

  private today(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  /** Cambia (o quita, con `null`) la línea `**Status:` de una spec sin tocar nada más. Sin `note`, no hay nota. */
  async setStatus(workdir: string, capability: string, status: SpecStatus | null, note?: string): Promise<{ mtimeMs: number }> {
    this.assertCapability(capability);
    if (status !== null && !(SPEC_STATUSES as readonly string[]).includes(status)) throw new BadRequestException(`Estado desconocido: "${status}"`);
    const file = await this.readSpecFile(workdir, capability);
    if (!file) throw new NotFoundException(`No existe la spec "${capability}"`);
    const updated = rewriteStatusLine(file.content, status, note, this.today());
    if (updated === file.content) return { mtimeMs: file.mtimeMs };
    const { dirs } = await this.snapshot(workdir);
    const abs = await this.absPath(workdir, `${dirs.specsDir}/${capability}/spec.md`);
    const mtimeMs = await this.writeIfUnchanged(workdir, abs, updated, file.mtimeMs);
    this.logger.log(`Estado de ${capability}: ${status ?? '(sin estado)'} en ${workdir}`);
    return { mtimeMs };
  }

  /** Mismo estado a varias capacidades; cada una por separado (una que falle no impide las demás). */
  async bulkStatus(workdir: string, capabilities: string[], status: SpecStatus, note?: string): Promise<{ done: string[]; failed: { capability: string; error: string }[] }> {
    if (!Array.isArray(capabilities) || capabilities.length === 0) throw new BadRequestException('No hay capacidades');
    const done: string[] = [];
    const failed: { capability: string; error: string }[] = [];
    for (const capability of capabilities) {
      try { await this.setStatus(workdir, capability, status, note); done.push(capability); }
      catch (err: any) { failed.push({ capability, error: err?.response?.message ?? err?.message ?? String(err) }); }
    }
    return { done, failed };
  }

  /** Una spec mínima y válida con `**Status: proposed**`; 409 si ya existe. */
  async createSpec(workdir: string, capability: string, purpose?: string): Promise<{ capability: string; mtimeMs: number }> {
    this.assertCapability(capability);
    const { dirs } = await this.snapshot(workdir);
    const abs = await this.absPath(workdir, `${dirs.specsDir}/${capability}/spec.md`);
    if ((await this.statMtime(workdir, abs)) !== null) throw new ConflictException(`Ya existe la spec "${capability}"`);
    const p = (purpose ?? '').replace(/\s+/g, ' ').trim() || 'TBD: describe qué problema resuelve esta capacidad.';
    const content = [
      `# ${capability} Specification`, '',
      '## Purpose', p, '',
      `**Status: proposed** (${this.today()})`, '',
      '## Requirements',
      '### Requirement: TBD',
      'The system SHALL <comportamiento observable>.', '',
      '#### Scenario: TBD',
      '- **WHEN** <condición>',
      '- **THEN** <resultado>', '',
    ].join('\n');
    await this.writeText(workdir, abs, content);
    this.invalidateSnapshot(workdir);
    this.logger.log(`Spec creada: ${capability} en ${workdir}`);
    return { capability, mtimeMs: (await this.statMtime(workdir, abs)) ?? Date.now() };
  }

  // ── Importar ──────────────────────────────────────────────────────────────

  /** La carpeta de origen tiene que estar en la MISMA máquina que el proyecto; devuelve su ruta/URI normalizada. */
  private async resolveImportSource(workdir: string, sourcePath: string): Promise<string> {
    const w = parseTarget(workdir);
    const s = parseTarget(sourcePath ?? '');
    let uri: string;
    if (w.kind === 'local') {
      if (s.kind !== 'local' || !isAbsolute(s.path)) throw new BadRequestException('La carpeta de origen debe ser una ruta absoluta de esta máquina');
      uri = s.path;
    } else if (s.kind === 'ssh') {
      if (s.host !== w.host || (s.user ?? '') !== (w.user ?? '') || (s.port ?? 22) !== (w.port ?? 22)) {
        throw new BadRequestException('La carpeta de origen debe estar en la misma máquina que el proyecto');
      }
      uri = formatSshUri(w, s.path);
    } else {
      if (!(sourcePath ?? '').startsWith('/')) throw new BadRequestException('La carpeta de origen debe ser una ruta absoluta');
      uri = formatSshUri(w, sourcePath);
    }
    if (!(await isWorkdirAllowedAsync(uri))) throw new BadRequestException(`La carpeta de origen no existe o no es válida: ${sourcePath}`);
    return uri;
  }

  private async existingChangeIds(workdir: string): Promise<{ active: Set<string>; archived: Set<string> }> {
    const o = await this.overview(workdir, true);
    return {
      active: new Set(o.changes.filter(c => !c.archived).map(c => c.name)),
      archived: new Set(o.changes.filter(c => c.archived).map(c => c.name)),
    };
  }

  /** Qué cambios hay en la carpeta de origen y cuáles chocarían con uno que ya existe (activo o archivado). */
  async scanImport(workdir: string, sourcePath: string): Promise<Omit<ScanResult, 'changes'> & { changes: (ScannedChange & { existsAs: 'active' | 'archive' | null; validId: boolean })[] }> {
    const src = await this.resolveImportSource(workdir, sourcePath);
    const scan = await scanSource(src);
    const { active, archived } = await this.existingChangeIds(workdir);
    return {
      ...scan,
      changes: scan.changes.map(c => ({
        ...c, validId: CHANGE_ID_RE.test(c.id),
        existsAs: active.has(c.id) ? 'active' : archived.has(c.id) ? 'archive' : null,
      })),
    };
  }

  /**
   * Copia los cambios de `sourcePath` tal cual a `changes/<id>/` (o `changes/archive/<id>/` con `target: 'archive'`). Nunca sobrescribe
   * ni borra el origen ni toca `specs/`: un id que ya existe (activo o archivado) o inválido se salta y se cuenta.
   */
  async importChanges(workdir: string, sourcePath: string, ids: string[] | undefined, target: 'active' | 'archive'): Promise<{ imported: string[]; skipped: { id: string; reason: string }[] }> {
    if (target !== 'active' && target !== 'archive') throw new BadRequestException('target debe ser "active" o "archive"');
    const scan = await this.scanImport(workdir, sourcePath);
    const src = await this.resolveImportSource(workdir, sourcePath);
    const srcT = parseTarget(src);
    const { dirs } = await this.snapshot(workdir);
    const wanted = Array.isArray(ids) ? new Set(ids) : null;
    const imported: string[] = [];
    const skipped: { id: string; reason: string }[] = [];
    for (const id of wanted ?? []) {
      if (!scan.changes.some(c => c.id === id)) skipped.push({ id, reason: 'No hay ningún cambio con ese nombre en la carpeta de origen' });
    }
    for (const c of scan.changes) {
      if (wanted && !wanted.has(c.id)) continue;
      if (!c.validId) { skipped.push({ id: c.id, reason: 'El nombre de la carpeta no es un id de cambio válido' }); continue; }
      if (c.existsAs) { skipped.push({ id: c.id, reason: c.existsAs === 'active' ? 'Ya existe un cambio activo con ese id' : 'Ya existe un cambio archivado con ese id' }); continue; }
      const destRel = target === 'archive' ? `${dirs.changesDir}/archive/${c.id}` : `${dirs.changesDir}/${c.id}`;
      const destAbs = await this.absPath(workdir, destRel);
      if ((await this.statMtime(workdir, destAbs)) !== null) { skipped.push({ id: c.id, reason: 'La carpeta de destino ya existe' }); continue; }
      const childSrc = scan.single ? src
        : srcT.kind === 'local' ? join(srcT.path, c.id) : formatSshUri(srcT, posixJoin(srcT.path, c.id));
      const n = await copyChange(childSrc, workdir, destAbs);
      this.logger.log(`Cambio importado: ${c.id} (${n} ficheros) → ${destRel} en ${workdir}`);
      imported.push(c.id);
    }
    if (imported.length) this.invalidateSnapshot(workdir);
    return { imported, skipped };
  }

  /** Un markdown como spec, TAL CUAL (sin reescribirlo con ningún LLM); con `status` se añade/cambia solo esa línea. 409 si existe y no se pide `overwrite`. */
  async importSpec(workdir: string, capability: string, content: string, status?: SpecStatus | null, overwrite = false): Promise<{ capability: string; mtimeMs: number }> {
    this.assertCapability(capability);
    if (typeof content !== 'string' || !content.trim()) throw new BadRequestException('El contenido está vacío');
    if (status && !(SPEC_STATUSES as readonly string[]).includes(status)) throw new BadRequestException(`Estado desconocido: "${status}"`);
    const { dirs } = await this.snapshot(workdir);
    const abs = await this.absPath(workdir, `${dirs.specsDir}/${capability}/spec.md`);
    if (!overwrite && (await this.statMtime(workdir, abs)) !== null) throw new ConflictException(`Ya existe la spec "${capability}"`);
    const text = status ? rewriteStatusLine(content, status, undefined, this.today()) : content;
    await this.writeText(workdir, abs, text.endsWith('\n') ? text : text + '\n');
    this.invalidateSnapshot(workdir);
    this.logger.log(`Spec importada: ${capability} en ${workdir}${overwrite ? ' (sobrescrita)' : ''}`);
    return { capability, mtimeMs: (await this.statMtime(workdir, abs)) ?? Date.now() };
  }

  async readSpec(workdir: string, capability: string): Promise<string | null> {
    this.assertCapability(capability);
    return this.readText(workdir, this.specPath(workdir, capability));
  }

  private assertCapability(capability: string): void {
    if (!CAPABILITY_NAME_RE.test(capability ?? '')) throw new Error(`Nombre de capacidad inválido: "${capability}" (kebab-case: letras, números y guiones)`);
  }

  /** Para el lint del editor: avisos de formato de un contenido ya editado */
  lint(content: string, kind: 'spec' | 'delta' = 'spec'): string[] {
    return kind === 'delta' ? lintDelta(content ?? '') : lintSpec(content ?? '');
  }
}
