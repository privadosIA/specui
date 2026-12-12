import { INestApplication } from '@nestjs/common';
import type { AddressInfo } from 'net';
import { portAnnouncement } from './server-config';

/**
 * Abre el puerto y dice cuál es DE VERDAD: con `PORT=0` el sistema elige, así que el pedido no sirve. Escribe el mensaje humano y la
 * línea `SPECUI_PORT=<puerto>` (siempre, se pida como se pida el puerto); devuelve el puerto real.
 */
export async function listenAndAnnounce(app: INestApplication, port: number, host: string, log: (line: string) => void = console.log): Promise<number> {
  await app.listen(port, host);
  const real = (app.getHttpServer().address() as AddressInfo).port;
  log(`\nSpecUI API en http://${host}:${real}\n`);
  log(portAnnouncement(real));
  return real;
}
