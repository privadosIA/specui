// Tipos de `GET/PUT /api/settings` (ajustes guardados en `~/.specui/settings.json`) y del borrador del diálogo.

/** Un host SSH guardado: solo destino y etiqueta, nunca credenciales. */
export interface SshHostSetting {
  destination: string;
  label: string;
}

export interface StoredSettings {
  version: 1;
  server: { port?: number; host?: string };
  remote: { sshHosts: SshHostSetting[] };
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
  /** Fichero ilegible o con valores inválidos: el servidor usa los de por defecto y lo avisa. */
  warning?: string;
  /** Dónde se guardan. */
  path: string;
}

/** Lo que envía `PUT /api/settings`: las secciones presentes reemplazan a las guardadas. */
export interface SettingsPatch {
  server: { port: number | null; host: string | null };
  remote: { sshHosts: SshHostSetting[] };
}

/** Resultado de `POST /api/remote/test`: nunca un error HTTP por un fallo de conexión. */
export type SshTestResult = { ok: true; ms: number } | { ok: false; reason: string };

/** El diálogo edita texto: el puerto va como cadena hasta que se valida. */
export interface SettingsDraft {
  server: { port: string; host: string };
  sshHosts: SshHostSetting[];
}

export interface SettingsDraftErrors {
  port?: string;
  host?: string;
  /** Un elemento por fila de `sshHosts`. */
  hosts: { destination?: string; label?: string }[];
  /** Error de la lista entera (p. ej. más de 5). */
  hostsList?: string;
}
