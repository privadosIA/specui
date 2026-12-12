# Aplicación de escritorio (rama `tauri`)

SpecUI como app de escritorio: una ventana propia que lleva dentro su backend. Se abre como cualquier otra aplicación, sin terminal, sin Node
instalado y sin navegador. **Solo existe en la rama `tauri`**, que no se fusiona nunca a `main`.

Plataformas: **macOS Apple Silicon**, **Windows x64** y **Linux x64**, todas por CI (ver «Releases por CI»). Intel Mac queda fuera.

## Cómo funciona

Tauri 2 con el patrón *sidecar*:

1. La app (Rust, `src-tauri/src/lib.rs`) lanza el backend NestJS con un **binario de Node real** embebido (`Contents/MacOS/node`) y
   `backend/dist/main.js`.
2. El backend escucha **solo en `127.0.0.1`** y anuncia su puerto con una línea `SPECUI_PORT=<puerto>`.
3. Al leerla, la ventana navega a `http://localhost:<puerto>`: el propio backend sirve el frontend, así que no hay CORS ni cambios en las
   rutas `/api`.

Mientras tanto la ventana enseña una página de «Arrancando…». Si el backend no anuncia su puerto en 30 s o termina antes, esa misma página
muestra el error y las últimas líneas de su salida.

### Dirección estable

La app prefiere siempre el **puerto 38211**, para que el origen no cambie entre arranques y el almacenamiento del navegador (último
proyecto, recientes, tamaño de los modales y del panel del Grafo, filtros) se conserve. Si está ocupado, usa uno libre que elige el
sistema; esa sesión no ve lo guardado en las anteriores. Está en `PREFERRED_PORT`, en `lib.rs`.

### Siempre cerrado

- `HOST=127.0.0.1` va en el entorno del backend, así que un `0.0.0.0` guardado en `~/.specui/settings.json` no lo expone dentro de la app.
- Ajustes › Servidor explica que el puerto y la interfaz los gestiona la app y no deja editarlos.
- La página solo tiene permiso nativo para abrir el diálogo de carpetas (`src-tauri/capabilities/default.json`).

### Cierre limpio

El backend se detiene al cerrar la ventana, al salir (⌘Q) y, si la app muere de golpe (`kill -9`, fallo), **por sí solo en ~1 s**: con
`SPECUI_DESKTOP=1` se apaga cuando se cierra su entrada estándar, que la app le deja abierta mientras vive.

## Construir y ejecutar

Hace falta Rust (`cargo`), Node y npm. Desde la raíz de la rama:

```bash
npm install                  # @tauri-apps/cli (también en backend/ y frontend/: npm install en cada uno)
npm run tauri:dev            # sidecar + build + stage + `tauri dev` (ventana de desarrollo)
npm run tauri:build          # lo mismo, y genera el .app y el .dmg
```

`tauri:build` hace, en este orden: `tauri:sidecars` (descarga el Node de nodejs.org para la plataforma actual a
`src-tauri/binaries/`, solo si no está; la versión es la del Node que lo ejecuta), `build:all` (backend y frontend), `stage:backend`
(`npm ci --omit=dev` del backend en `backend/.prod-deps/`) y `tauri build`. Salida en `src-tauri/target/release/bundle/`:

| Fichero | Tamaño |
|---|---|
| `macos/SpecUI.app` | ~182 MiB (casi todo es el Node) |
| `dmg/SpecUI_0.1.0_aarch64.dmg` | ~54 MiB |

Estructura del bundle: `Contents/MacOS/{specui-desktop,node}` y, en `Contents/Resources/`, `backend/dist/`, `backend/node_modules/` (solo
dependencias de producción) y `frontend/dist/specui-frontend/browser/`.

## Releases por CI

`.github/workflows/tauri-build.yml` genera los instaladores de las tres plataformas en GitHub Actions:

| Disparador | Resultado |
|---|---|
| push a `tauri` o ejecución manual | prerelease fija `tauri-latest`, rehecha sobre el commit nuevo |
| tag `v*` | release versionada con ese nombre |

- Windows (`windows-latest`) → instalador NSIS `.exe`, por usuario y sin permisos de administrador.
- Linux (`ubuntu-22.04`) → `.deb` y `.AppImage`.
- macOS (`macos-14`, Apple Silicon) → `.dmg`.
- `release`: descarga los artefactos y los publica con `gh release`.

Los instaladores no están firmados ni notarizados.

## Abrir un `.app` sin firmar

El `.app` se firma **ad hoc** (sin certificado de desarrollador) y no está notarizado. Si lo descargas o lo copias de otro equipo, macOS
muestra el aviso de «desarrollador no identificado»: clic derecho › **Abrir**, o

```bash
xattr -dr com.apple.quarantine SpecUI.app
```

### La firma tiene que ser la misma en toda la app (y por qué)

`bundle.macOS.signingIdentity = "-"` con `hardenedRuntime = false` firma la app **y el sidecar** con la misma identidad ad hoc. No es un
detalle: con el `node` firmado por la Node.js Foundation y la app ad hoc, macOS trata al sidecar y a sus hijos (`ssh`) como otro proceso y
bloquea la **red local**: `ssh: connect to host 192.0.2.x port 22: No route to host`, incluso al router, solo cuando la app se abre
desde el Finder (desde una terminal funciona, porque la Terminal ya tiene el permiso). Tampoco sirve activar el interruptor de Red local.
Y el *hardened runtime* no se puede activar sin los permisos de JIT: V8 no arranca. `src-tauri/Info.plist` declara además
`NSLocalNetworkUsageDescription`.

Si algún día se firma con un Developer ID, el sidecar debe llevar **la misma identidad** que la app.

## Herramientas del sistema

Una app abierta desde el Finder recibe un `PATH` mínimo. Basta para `ssh` y `git` de macOS (`/usr/bin`) y para el agente SSH
(`SSH_AUTH_SOCK` lo pone `launchd`). Para un `ProxyCommand` o un `git` de Homebrew, la app **añade al final** del `PATH`
`/opt/homebrew/bin:/usr/local/bin` (las herramientas del sistema siguen ganando). Los datos son los mismos que en la versión web:
`~/.specui/settings.json`, `~/.ssh/config`.

## Carpeta local

El botón **«Carpeta local»** de la barra del proyecto (solo dentro de la app) abre el diálogo de carpetas del sistema; la elegida se valida
como cualquier otra ruta. En el navegador no existe: un navegador nunca da la ruta absoluta. Se detecta con `window.isTauri` y el plugin
se descarga con `import()` solo al pulsarlo (no pesa en el bundle inicial).

## Límites

- macOS Apple Silicon, Windows x64 y Linux x64 (todas por CI); sin Intel Mac, sin firma ni notarización, sin actualizaciones automáticas, sin menú nativo ni bandeja.
- **Windows y Linux no se han probado en una máquina real**: solo existe la verificación completa de macOS. El primer run del CI es la primera vez que se compilan; los instaladores hay que abrirlos y revisarlos antes de darlos por buenos.
- La CSP del WebView está sin restringir (`csp: null`): el contenido es propio y local.
- El permiso nativo de la página vale para cualquier puerto de `localhost`; el WebView solo navega a la URL que fija `lib.rs`.

## Cómo se comprobó

Con el `.app` copiado a otra carpeta y arrancado con un entorno mínimo: puerto y `curl`, ventana de 1280×860, interfaz con un proyecto real,
mismo puerto y datos entre arranques, git y SSH por la LAN lanzando la app con `open`, cierre por ventana, ⌘Q y `kill -9` sin procesos
huérfanos, puerto preferido ocupado, backend que falla y backend mudo (error visible), y el selector nativo de carpeta con la
accesibilidad de macOS (System Events).
