import { Injectable } from '@angular/core';

/**
 * La app de escritorio (Tauri). Se detecta con `window.isTauri`, que Tauri 2 pone en la página, SIN importar `@tauri-apps/api`:
 * así no entra nada de Tauri en el bundle inicial ni en el navegador. El selector de carpeta descarga el plugin con `import()` solo
 * cuando se usa, es decir, solo dentro de la app.
 */
@Injectable({ providedIn: 'root' })
export class DesktopService {
  /** ¿Corre dentro de la app de escritorio? En un navegador normal, `false`. */
  isDesktop(): boolean {
    return typeof window !== 'undefined' && !!(window as unknown as { isTauri?: boolean }).isTauri;
  }

  /** Abre el diálogo de carpetas del sistema. Devuelve la ruta absoluta elegida, o `null` si se cancela (o no estamos en la app). */
  async pickFolder(): Promise<string | null> {
    if (!this.isDesktop()) return null;
    const { open } = await import('@tauri-apps/plugin-dialog');
    const picked = await open({ directory: true, multiple: false, title: 'Elegir la carpeta del proyecto' });
    return typeof picked === 'string' && picked ? picked : null;
  }
}
