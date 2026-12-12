import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { RemoteService } from './remote.service';

/** `api/remote/*` — elegir una carpeta de otra máquina por SSH (alias de `~/.ssh/config`, `usuario@host[:puerto]`). */
@Controller('api/remote')
export class RemoteController {
  constructor(private readonly remote: RemoteService) {}

  @Get('ssh-hosts')
  sshHosts() {
    return this.remote.sshHosts();
  }

  /** Subcarpetas de `path` (o de la carpeta personal si no se indica). */
  @Get('browse')
  browse(@Query('host') host: string, @Query('path') path?: string) {
    return this.remote.browse(host, path);
  }

  /** Prueba un destino (`usuario@host[:puerto]`): `{ ok: true, ms }` o `{ ok: false, reason }`; nunca 4xx por un fallo de conexión. */
  @Post('test')
  test(@Body() body: { destination: string }) {
    return this.remote.test(body?.destination);
  }

  @Post('mkdir')
  mkdir(@Body() body: { host: string; path: string }) {
    return this.remote.mkdir(body?.host, body?.path);
  }
}
