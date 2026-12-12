/** Un host SSH guardado: solo destino y etiqueta, nunca credenciales. */
export interface SshHostSetting {
  destination: string;
  label: string;
}

/** Lo que se guarda en `~/.specui/settings.json`. */
export interface StoredSettings {
  version: 1;
  server: { port?: number; host?: string };
  remote: { sshHosts: SshHostSetting[] };
}

/** Lo que acepta `PUT /api/settings`: cada sección presente reemplaza a la guardada; las ausentes se conservan. */
export interface SettingsPatch {
  server?: { port?: number | null; host?: string | null };
  remote?: { sshHosts?: SshHostSetting[] };
}

export type SettingSource = 'env' | 'file' | 'default';

export interface EffectiveSetting<T> {
  stored?: T;
  effective: T;
  source: SettingSource;
}

export interface SettingsResponse {
  settings: StoredSettings;
  server: { port: EffectiveSetting<number>; host: EffectiveSetting<string> };
  /** Fichero ilegible o con valores inválidos: se usan los valores por defecto y se avisa. */
  warning?: string;
  /** Dónde se guardan (para mostrarlo en el diálogo). */
  path: string;
}

export const MAX_SSH_HOSTS = 5;
export const MAX_LABEL_LENGTH = 40;

export function defaultSettings(): StoredSettings {
  return { version: 1, server: {}, remote: { sshHosts: [] } };
}
