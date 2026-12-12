import { Injectable } from '@angular/core';
import type * as Monaco from 'monaco-editor';

declare const require: {
  config(opts: { paths: Record<string, string> }): void;
  (deps: string[], callback: () => void): void;
};
declare const monaco: typeof Monaco;

/**
 * Carga el bundle AMD prebuild de Monaco (`monaco-editor/min/vs`, copiado
 * como asset estático — ver `angular.json`) vía su propio `loader.js`, en
 * vez de `import * as monaco from 'monaco-editor'` (ESM): el ESM se
 * bundlearía con esbuild y (a) reventaría el budget de producción (Monaco
 * entero son varios MB) y (b) sus workers usan un patrón de
 * `new Worker(new URL(...))` contra rutas profundas de `node_modules`. El bundle AMD resuelve sus propios workers
 * internamente (vía un truco de Blob + `importScripts`, ya incluido en
 * `editor.main.js`) — no hace falta configurar `MonacoEnvironment` a mano.
 *
 * Singleton compartido (`providedIn: 'root'`): el loader AMD se inyecta una sola vez; cada editor crea su propia
 * instancia sobre el `monaco` global ya cargado.
 */
@Injectable({ providedIn: 'root' })
export class MonacoLoaderService {
  private loadPromise?: Promise<typeof Monaco>;

  load(): Promise<typeof Monaco> {
    if (!this.loadPromise) {
      this.loadPromise = this.loadInternal();
    }
    return this.loadPromise;
  }

  private loadInternal(): Promise<typeof Monaco> {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'assets/monaco/vs/loader.js';
      script.onload = () => {
        try {
          require.config({ paths: { vs: 'assets/monaco/vs' } });
          require(['vs/editor/editor.main'], () => resolve(monaco));
        } catch (err) {
          reject(err);
        }
      };
      script.onerror = () => reject(new Error('No se pudo cargar assets/monaco/vs/loader.js'));
      document.body.appendChild(script);
    });
  }
}
