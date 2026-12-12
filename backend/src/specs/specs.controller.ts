import { BadRequestException, Body, Controller, Get, HttpException, NotFoundException, Patch, Post, Put, Query } from '@nestjs/common';
import { isWorkdirAllowedAsync } from '../workdir/workdir-guard';
import { SpecsService } from './specs.service';
import { SearchScope } from './openspec-overview';
import { SpecStatus } from './openspec-parse';

/**
 * `api/specs/*` — gestor de specs de un proyecto OpenSpec (local o `ssh://`). Todas las rutas reciben el `workdir`
 * y lo validan; los errores de negocio salen como 400, los conflictos de edición como 409 y lo que no existe como 404.
 */
@Controller('api/specs')
export class SpecsController {
  constructor(private readonly specs: SpecsService) {}

  private async assertWorkdir(workdir?: string): Promise<string> {
    if (!workdir) throw new BadRequestException('workdir es obligatorio');
    if (!(await isWorkdirAllowedAsync(workdir))) throw new BadRequestException(`workdir no válido: ${workdir}`);
    return workdir;
  }

  /** Contenido de una spec existente */
  @Get('spec')
  async get(@Query('workdir') workdir: string, @Query('capability') capability: string) {
    try {
      return { capability, content: await this.specs.readSpec(await this.assertWorkdir(workdir), capability) };
    } catch (err: any) {
      throw err instanceof BadRequestException ? err : new BadRequestException(err.message);
    }
  }

  /** Todo lo que lista la pantalla, SIN cuerpos de fichero. `fresh=1` salta la caché corta (botón 🔃). */
  @Get('overview')
  async overview(@Query('workdir') workdir: string, @Query('fresh') fresh?: string) {
    return this.specs.overview(await this.assertWorkdir(workdir), fresh === '1' || fresh === 'true');
  }

  /** Ficheros `.md` de un cambio (activo o archivado) con su `tasks.md` ya parseado. */
  @Get('change')
  async change(@Query('workdir') workdir: string, @Query('id') id: string, @Query('archived') archived?: string) {
    const wd = await this.assertWorkdir(workdir);
    try {
      const detail = await this.specs.changeDetail(wd, id, archived === 'true' || archived === '1');
      if (!detail) throw new NotFoundException(`No existe el cambio "${id}"`);
      return detail;
    } catch (err: any) {
      throw err instanceof NotFoundException ? err : new BadRequestException(err.message);
    }
  }

  /** `tasks.md` lateral de una spec (pestaña "Tareas"), ya parseado. */
  @Get('tasks')
  async tasks(@Query('workdir') workdir: string, @Query('capability') capability: string) {
    const wd = await this.assertWorkdir(workdir);
    try {
      return { capability, tasks: await this.specs.capabilityTasks(wd, capability) };
    } catch (err: any) {
      throw new BadRequestException(err.message);
    }
  }

  /**
   * Marca/desmarca una tarea : guarda al momento y devuelve las tareas releídas.
   * 409 si la línea ya no es esa tarea; los cambios archivados no se pueden tocar.
   */
  @Put('tasks')
  async setTask(@Body() body: { workdir: string; capability?: string; change?: string; line: number; checked: boolean; text: string }) {
    const wd = await this.assertWorkdir(body?.workdir);
    try {
      const tasks = await this.specs.setTaskChecked(wd, { capability: body.capability, change: body.change }, body.line, body.checked, body.text);
      return { tasks };
    } catch (err: any) {
      throw err instanceof HttpException ? err : new BadRequestException(err.message);
    }
  }

  /** Texto exacto y mtime de `spec.md` o del `tasks.md` lateral (para el editor). */
  @Get('file')
  async file(@Query('workdir') workdir: string, @Query('capability') capability: string, @Query('file') file?: string) {
    const wd = await this.assertWorkdir(workdir);
    try {
      const f = await this.specs.readSpecFile(wd, capability, file === 'tasks.md' ? 'tasks.md' : 'spec.md');
      if (!f) throw new NotFoundException(`No existe ${file === 'tasks.md' ? 'tasks.md' : 'spec.md'} de "${capability}"`);
      return f;
    } catch (err: any) {
      throw err instanceof HttpException ? err : new BadRequestException(err.message);
    }
  }

  /** Una nota (fichero suelto de la carpeta de cambios), de solo lectura. 400 si la ruta no es una de las notas listadas. */
  @Get('note')
  async note(@Query('workdir') workdir: string, @Query('path') path: string) {
    const wd = await this.assertWorkdir(workdir);
    try {
      return await this.specs.readNote(wd, path);
    } catch (err: any) {
      throw err instanceof HttpException ? err : new BadRequestException(err.message);
    }
  }

  /** Guarda lo escrito en el editor. 409 si el fichero cambió desde `expectedMtimeMs`. */
  @Put('file')
  async saveFile(@Body() body: { workdir: string; capability: string; file?: 'spec.md' | 'tasks.md'; content: string; expectedMtimeMs?: number }) {
    return this.wrap(async () => this.specs.saveSpecFile(await this.assertWorkdir(body?.workdir), body.capability, body.file ?? 'spec.md', body.content, body.expectedMtimeMs));
  }

  /** Un `.md` de un cambio ACTIVO; los archivados y las rutas fuera del cambio se rechazan. */
  @Put('change-file')
  async saveChangeFile(@Body() body: { workdir: string; id: string; path: string; content: string; expectedMtimeMs?: number }) {
    return this.wrap(async () => this.specs.saveChangeFile(await this.assertWorkdir(body?.workdir), body.id, body.path, body.content, body.expectedMtimeMs));
  }

  /** Cambia o quita (`status: null`) la línea de estado de una spec. */
  @Patch('status')
  async status(@Body() body: { workdir: string; capability: string; status: SpecStatus | null; note?: string }) {
    return this.wrap(async () => this.specs.setStatus(await this.assertWorkdir(body?.workdir), body.capability, body.status ?? null, body.note));
  }

  @Post('bulk-status')
  async bulkStatus(@Body() body: { workdir: string; capabilities: string[]; status: SpecStatus; note?: string }) {
    return this.wrap(async () => this.specs.bulkStatus(await this.assertWorkdir(body?.workdir), body.capabilities, body.status, body.note));
  }

  /** Qué hay en una carpeta de origen (un cambio o una carpeta de cambios) y qué chocaría. */
  @Get('import-changes/scan')
  async scanImport(@Query('workdir') workdir: string, @Query('sourcePath') sourcePath: string) {
    return this.wrap(async () => this.specs.scanImport(await this.assertWorkdir(workdir), sourcePath));
  }

  /** Copia cambios de otra carpeta (mismo destino local/ssh), sin sobrescribir nada ni tocar el origen. */
  @Post('import-changes')
  async importChanges(@Body() body: { workdir: string; sourcePath: string; ids?: string[]; target: 'active' | 'archive' }) {
    return this.wrap(async () => this.specs.importChanges(await this.assertWorkdir(body?.workdir), body.sourcePath, body.ids, body.target));
  }

  /** Un markdown como spec, tal cual. 409 si existe y no se pide `overwrite`. */
  @Post('import')
  async importSpec(@Body() body: { workdir: string; capability: string; content: string; status?: SpecStatus | null; overwrite?: boolean }) {
    return this.wrap(async () => this.specs.importSpec(await this.assertWorkdir(body?.workdir), body.capability, body.content, body.status ?? null, !!body.overwrite));
  }

  @Post('create')
  async create(@Body() body: { workdir: string; capability: string; purpose?: string }) {
    return this.wrap(async () => this.specs.createSpec(await this.assertWorkdir(body?.workdir), body.capability, body.purpose));
  }

  /** Deja pasar las excepciones HTTP (404/409/400) y convierte el resto en 400. */
  private async wrap<T>(fn: () => Promise<T>): Promise<T> {
    try { return await fn(); }
    catch (err: any) { throw err instanceof HttpException ? err : new BadRequestException(err.message); }
  }

  @Get('search')
  async search(@Query('workdir') workdir: string, @Query('q') q: string, @Query('scope') scope?: string) {
    const wd = await this.assertWorkdir(workdir);
    const s: SearchScope = scope === 'specs' || scope === 'changes' || scope === 'archive' ? scope : 'all';
    try {
      return { matches: await this.specs.search(wd, q, s) };
    } catch (err: any) {
      throw new BadRequestException(err.message);
    }
  }

  @Post('lint')
  lint(@Body() body: { content: string; kind?: 'spec' | 'delta' }) {
    return { warnings: this.specs.lint(body?.content, body?.kind === 'delta' ? 'delta' : 'spec') };
  }
}
