import { INestApplication } from '@nestjs/common';
import { corsOrigin, originGuard } from './common/allowed-origins';

/** Configuración común del servidor (la usan `main.ts` y las pruebas de integración). */
export function configureApp(app: INestApplication): void {
  app.use(originGuard);
  app.enableCors({
    origin: corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
}
