import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { isWorkdirAllowedAsync } from '../workdir/workdir-guard';
import { GitInspectService } from './git-inspect.service';

/** `api/git/*` — historial de un fichero. Solo lectura: no hay ninguna ruta que escriba en el repositorio. */
@Controller('api/git')
export class GitController {
  constructor(private readonly inspect: GitInspectService) {}

  private async assertWorkdir(workdir: string): Promise<void> {
    if (!workdir) throw new BadRequestException('workdir es obligatorio');
    if (!(await isWorkdirAllowedAsync(workdir))) throw new BadRequestException(`workdir inválido: ${workdir}`);
  }

  /** Commits que tocaron un fichero (solo lectura). `path` relativo al workdir. */
  @Get('file-history')
  async fileHistory(@Query('workdir') workdir: string, @Query('path') path: string) {
    await this.assertWorkdir(workdir);
    try {
      return await this.inspect.fileHistory(workdir, path);
    } catch (err: any) {
      throw new BadRequestException(err.message);
    }
  }

  /** Contenido antes/después de un fichero en un commit (o `WORKTREE`). `path` relativo a la raíz del repo. */
  @Get('diff')
  async diff(
    @Query('workdir') workdir: string,
    @Query('ref') ref: string,
    @Query('path') path: string,
    @Query('oldPath') oldPath?: string,
  ) {
    await this.assertWorkdir(workdir);
    if (!ref || !path) throw new BadRequestException('ref y path son obligatorios');
    try {
      return await this.inspect.fileDiff(workdir, ref, path, oldPath || undefined);
    } catch (err: any) {
      throw new BadRequestException(err.message);
    }
  }
}
