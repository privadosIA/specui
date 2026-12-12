import { Controller, Get, Query } from '@nestjs/common';
import { checkWorkdir } from './workdir-guard';

/** `api/workdir/*` — validación de la carpeta de trabajo elegida por el usuario. */
@Controller('api/workdir')
export class WorkdirController {
  /** `{ ok: true }` o `{ ok: false, reason }`; nunca 4xx, para que la interfaz pueda explicar el motivo. */
  @Get('check')
  check(@Query('workdir') workdir: string) {
    return checkWorkdir(workdir);
  }
}
