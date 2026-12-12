import { join } from 'path';
import { DynamicModule, Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import { GitModule } from './git/git.module';
import { RemoteModule } from './remote/remote.module';
import { SettingsModule } from './settings/settings.module';
import { SpecsModule } from './specs/specs.module';
import { WorkdirModule } from './workdir/workdir.module';

/** Build de Angular que sirve el backend (modo todo-en-uno); `FRONTEND_DIST` lo cambia. Si no existe, solo hay API. */
export function defaultFrontendDist(env: NodeJS.ProcessEnv = process.env): string {
  return env.FRONTEND_DIST || join(__dirname, '..', '..', 'frontend', 'dist', 'specui-frontend', 'browser');
}

@Module({})
export class AppModule {
  static register(frontendDist: string = defaultFrontendDist()): DynamicModule {
    return {
      module: AppModule,
      imports: [
        WorkdirModule,
        SpecsModule,
        GitModule,
        RemoteModule,
        SettingsModule,
        // Sirve el build y, para cualquier ruta que no sea de la API, el `index.html` (fallback de la SPA).
        // `/api` queda fuera: una ruta de API desconocida responde 404, nunca el HTML de la aplicación.
        // OJO: serve-static 4 usa path-to-regexp 3, donde `/api/*` NO coincide con nada; hay que escribir `(.*)`.
        ServeStaticModule.forRoot({
          rootPath: frontendDist,
          exclude: ['/api/(.*)'],
        }),
      ],
    };
  }
}
