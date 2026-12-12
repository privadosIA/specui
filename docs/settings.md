# Ajustes

El botón **Ajustes** (cabecera) abre un diálogo con dos secciones: **Hosts SSH** y **Servidor**. Todo se guarda en el servidor,
en `~/.specui/settings.json` (carpeta `0700`, fichero `0600`, escritura atómica); nunca en el navegador. Si el fichero no existe,
valen los valores por defecto y no se crea hasta que guardas.

## Hosts SSH

Hasta **5** hosts guardados: un destino `usuario@host[:puerto]` y una etiqueta opcional (≤ 40 caracteres).

- Aparecen en «Carpeta remota», en el grupo «Guardados en Ajustes», con su etiqueta. Si uno coincide con un alias de
  `~/.ssh/config`, sale una sola vez (el del config).
- **No hay contraseñas ni claves**: la autenticación es la de tu agente/clave SSH, como con cualquier otro host.
- El destino se valida como el de `/api/remote/*`: no puede empezar por `-`, ni llevar espacios o símbolos de shell, y el puerto va
  de 1 a 65535. No se admiten repetidos.
- **Probar** ejecuta un `ssh` no interactivo (solo lectura, `printenv HOME`) con un tope de 15 s, sin guardar el host antes y sin
  dejar una conexión viva. Dice «Conecta sin pedir contraseña (N ms)» o el motivo exacto que dio `ssh` (host que no resuelve,
  `Permission denied`, o que pediría una contraseña).

## Servidor

Puerto e interfaz de escucha del backend. **Solo se aplican al reiniciarlo.**

Precedencia, de mayor a menor: variable de entorno (`PORT`, `HOST`) → lo guardado → por defecto (`3001` en `127.0.0.1`). El diálogo
muestra el valor que se usará al reiniciar y de dónde sale; si manda una variable de entorno, lo dice.

> Con una interfaz distinta de `127.0.0.1` (p. ej. `0.0.0.0`), cualquiera que llegue al puerto puede leer y editar tus proyectos:
> SpecUI no tiene autenticación propia. El diálogo lo avisa; úsalo solo en una red de confianza.

### Si el servidor no arranca con el puerto guardado

Un puerto ocupado impide arrancar. Arranca con `PORT=3001 npm run start:dev` (el entorno manda sobre el fichero) o borra
`~/.specui/settings.json`.

### Fichero roto

Si `settings.json` no es JSON válido o trae un valor inválido, el backend arranca igualmente con los valores por defecto (en lo que
falla), lo avisa en la consola y en el diálogo, y **no lo sobrescribe** hasta que guardes desde Ajustes.

## Para pruebas

`SPECUI_SETTINGS_PATH` cambia la ruta del fichero (los tests la apuntan a una carpeta temporal para no tocar el real).

## API

- `GET /api/settings` → `{ settings, server: { port, host }, warning?, path }`, donde `port`/`host` son
  `{ stored?, effective, source: 'env' | 'file' | 'default' }`.
- `PUT /api/settings` con `{ server?: { port, host }, remote?: { sshHosts } }`: cada sección presente reemplaza a la guardada y las
  ausentes se conservan; lo que no es un ajuste se ignora. Un valor inválido es `400` con `field` (`server.port`,
  `remote.sshHosts[1].destination`…) y no cambia el fichero.
- `POST /api/remote/test` con `{ destination }` → `{ ok: true, ms }` o `{ ok: false, reason }` (nunca `4xx` por un fallo de conexión).
