import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { listenAndAnnounce } from './common/listen';
import { watchParent } from './common/parent-watchdog';
import { resolveHost, resolvePort } from './common/server-config';
import { readSettingsFile } from './settings/settings-file';

async function bootstrap() {
  watchParent(); // solo con SPECUI_DESKTOP=1: si la app de escritorio muere, este proceso también
  const app = await NestFactory.create(AppModule.register());
  configureApp(app);

  // Entorno > ajustes guardados (~/.specui/settings.json) > por defecto. Se lee antes de abrir el puerto.
  const { settings, warning } = readSettingsFile();
  if (warning) console.warn(`\n[ajustes] ${warning}`);
  const port = resolvePort(process.env, settings.server);
  const host = resolveHost(process.env, settings.server);
  await listenAndAnnounce(app, port, host);
}

bootstrap();
