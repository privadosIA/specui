import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { resolveHost, resolvePort } from './common/server-config';
import { readSettingsFile } from './settings/settings-file';

async function bootstrap() {
  const app = await NestFactory.create(AppModule.register());
  configureApp(app);

  // Entorno > ajustes guardados (~/.specui/settings.json) > por defecto. Se lee antes de abrir el puerto.
  const { settings, warning } = readSettingsFile();
  if (warning) console.warn(`\n[ajustes] ${warning}`);
  const port = resolvePort(process.env, settings.server);
  const host = resolveHost(process.env, settings.server);
  await app.listen(port, host);

  console.log(`\nSpecUI API en http://${host}:${port}\n`);
}

bootstrap();
