import { BadRequestException, Injectable } from '@nestjs/common';
import { resolveHostWithSource, resolvePortWithSource } from '../common/server-config';
import { readSettingsFile, settingsPath, writeSettingsFile } from './settings-file';
import { validateSettings } from './settings-validation';
import { SettingsResponse, StoredSettings } from './settings.types';

/** Lee y guarda `~/.specui/settings.json`; la validación es de `settings-validation` y el disco, de `settings-file`. */
@Injectable()
export class SettingsService {
  /** Lo guardado, sin avisos. Se relee cada vez: el fichero lo puede editar la persona a mano. */
  stored(): StoredSettings {
    return readSettingsFile().settings;
  }

  get(): SettingsResponse {
    const { settings, warning } = readSettingsFile();
    return this.describe(settings, warning);
  }

  update(input: unknown): SettingsResponse {
    const { settings: current } = readSettingsFile();
    const result = validateSettings(input, current);
    if (!result.ok) throw new BadRequestException({ statusCode: 400, error: 'Bad Request', message: result.message, field: result.field });
    writeSettingsFile(result.value);
    return this.describe(result.value);
  }

  private describe(settings: StoredSettings, warning?: string): SettingsResponse {
    const port = resolvePortWithSource(process.env, settings.server);
    const host = resolveHostWithSource(process.env, settings.server);
    return {
      settings,
      server: {
        port: { stored: settings.server.port, effective: port.value, source: port.source },
        host: { stored: settings.server.host, effective: host.value, source: host.source },
      },
      ...(warning ? { warning } : {}),
      path: settingsPath(),
    };
  }
}
