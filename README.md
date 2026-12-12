# SpecUI

Gestor visual de specs [OpenSpec](https://github.com/Fission-AI/OpenSpec) para cualquier proyecto: apúntalo a una carpeta de
trabajo (local o `ssh://usuario@host[:puerto]/ruta`) y mira o edita su `openspec/specs/` y `openspec/changes/` sin terminal.

> Estado: en construcción. Ya se puede **leer y editar** un proyecto, local o por SSH (vistas, búsqueda,
> grafo, estadísticas, historial git, editor, tareas, estados e importaciones). Guía de uso: [`docs/specs-mode.md`](docs/specs-mode.md).

## Requisitos

- Node `>=22.22.3` y npm.
- Para carpetas remotas: el binario `ssh` del sistema y tu `~/.ssh/config` (SpecUI no guarda contraseñas ni claves).
- Para el historial de un fichero: `git`.

## Frontend

```bash
cd frontend
npm install
npm start                # ng serve en http://localhost:4200, con proxy de /api al backend (:3001)
npm test                 # tests (Jest)
npm run build            # build de producción en frontend/dist/specui-frontend/browser
```

Con el build hecho, el propio backend sirve la aplicación en su puerto (`http://127.0.0.1:3001`).

## Backend

```bash
cd backend
npm install
npm run start:dev        # desarrollo, con recarga, en http://127.0.0.1:3001
npm test                 # tests (Jest)
```

Producción (o probarlo sin recarga):

```bash
cd backend
npm run build
npm run start:prod       # node dist/main.js
```

### Variables de entorno

| Variable | Por defecto | Qué hace |
|---|---|---|
| `PORT` | `3001` | Puerto de escucha. El proxy de desarrollo del frontend (`frontend/proxy.conf.json`) apunta a este puerto. |
| `HOST` | `127.0.0.1` | Interfaz de escucha. Por defecto solo la propia máquina; ponla en `0.0.0.0` bajo tu responsabilidad (la API no tiene autenticación). |
| `WORKDIR_ROOT` | _(sin restricción)_ | Si se define, un workdir **local** debe estar dentro de esa carpeta. No afecta a `ssh://`. |
| `ALLOWED_ORIGINS` | _(vacío)_ | Orígenes extra permitidos, separados por comas (`http://mi-equipo:3001`). `localhost`/`127.0.0.1` siempre lo están. |
| `FRONTEND_DIST` | `frontend/dist/specui-frontend/browser` | Build de Angular que sirve el backend desde el mismo puerto. Si no existe, solo se sirve la API. |
| `SPECUI_SSH_CONTROL_DIR` | `~/.specui/ssh-ctl` | Dónde deja `ssh` los sockets de conexión compartida. Debe ser **corta**: una ruta de socket de más de 104 bytes (límite de macOS) hace fallar el multiplexado y cada llamada renegocia la conexión. |

### Seguridad

La API no usa token en esta versión: escucha solo en loopback, responde `403` a cualquier petición con un `Origin` que no sea local
(o de `ALLOWED_ORIGINS`, o el del propio servidor) y valida las rutas contra el workdir. Cualquier proceso de tu máquina puede llamarla.

### Comprobación rápida

```bash
curl "http://127.0.0.1:3001/api/workdir/check?workdir=$PWD"      # {"ok":true}
curl "http://127.0.0.1:3001/api/workdir/check?workdir=relativa"  # {"ok":false,"reason":"relative"}
```

## Escritorio

En esta rama (`tauri`) SpecUI también se empaqueta como app de escritorio (macOS, Windows y Linux): ver [`docs/desktop.md`](docs/desktop.md).

## Licencia

[Apache License 2.0](LICENSE). Las aportaciones se rigen por la misma licencia, sin CLA: ver [CONTRIBUTING.md](CONTRIBUTING.md). Para informar de una
vulnerabilidad, [SECURITY.md](SECURITY.md).
