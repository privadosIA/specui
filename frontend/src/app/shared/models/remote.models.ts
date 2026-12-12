// Tipos de `GET/POST /api/remote/*` (carpetas de un host SSH).

export interface SshConfigHost {
  alias: string;
  /** Solo en los guardados en Ajustes: la etiqueta que se muestra en el selector. */
  label?: string;
  /** `saved` en los guardados en Ajustes; los de `~/.ssh/config` no llevan campo. */
  source?: 'saved';
  hostName?: string;
  user?: string;
  port?: number;
}

export interface BrowseDirResponse {
  /** Ruta absoluta ya resuelta de la carpeta listada */
  path: string;
  /** Nombres de subcarpetas, sin barra final */
  entries: string[];
}
