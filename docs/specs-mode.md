# Gestor de specs

Una sola pantalla que responde, para cualquier proyecto con ficheros [OpenSpec](https://github.com/Fission-AI/OpenSpec):
**qué hay, qué está hecho, qué sigue abierto y qué se espera de ti ahora**, y deja leerlo, buscarlo y verlo de un vistazo.

> SpecUI **lee y edita** los ficheros de `openspec/`, en local o por SSH. Nunca aplica deltas ni archiva cambios: eso lo hacen el
> CLI de OpenSpec.

## Elegir el proyecto

Arriba, el campo de la carpeta acepta una **ruta local** absoluta (`/ruta/al/proyecto`) o una **remota por SSH**
(`ssh://usuario@host/ruta`). Se comprueba al momento y el campo dice por qué no vale: no existe, es un fichero, la ruta es
relativa, queda fuera de `WORKDIR_ROOT` o el host no responde.

- **Carpeta remota**: explora las carpetas de otra máquina. Ofrece los alias de tu `~/.ssh/config` (también los de sus
  `Include`), los hosts que guardaste en **Ajustes** (con su etiqueta) o un `usuario@host[:puerto]` escrito a mano; entras en
  carpetas, subes, creas una y eliges «Usar esta carpeta». SpecUI usa el `ssh` del sistema: nunca guarda contraseñas ni claves.
- **Recientes**: las últimas carpetas válidas, a un clic. Se recuerda también la última usada.
- **Releer**: vuelve a leer `openspec/` saltándose la caché corta del servidor.

La vista y lo seleccionado van en la URL (`?view=specs&spec=mock-api`), así que recargar o pasar un enlace te deja en el mismo
sitio.

## Las vistas

Una barra de pestañas a todo el ancho elige qué ves a la izquierda; el detalle sale a la derecha.

| Vista | Qué muestra |
|---|---|
| **Pendiente** (por defecto) | Lo abierto, por orden de urgencia, cada sección plegable (se recuerda): **Para ti** (tus tareas `@yo` sin marcar), **Cambios en curso** (con progreso; los que tienen todo hecho salen «lista para archivar»), **Specs en curso y propuestas**, **Cabos sueltos** (cambios *archivados* con tareas sin marcar), **Por ordenar** (specs con el propósito de relleno del archivado o sin estado) y **Notas** (ficheros sueltos de `changes/`: pulsa una y se lee en el detalle, renderizada o en su texto fuente, solo lectura, también por SSH). Si no queda nada abierto, lo dice. |
| **Specs** | Todas las capacidades: requisitos, nº de cambios que las tocaron, progreso de sus tareas. Filtro de texto y orden por nombre, último cambio o más cambiadas. En un proyecto de líneas de estado se agrupan por estado (implementadas y archivadas, plegadas). |
| **Cambios** | Los activos primero y todo el archivo como línea de tiempo por meses (el actual y el anterior, abiertos). Filtro de texto y por capacidad. Plegar no oculta nada: no hay un «mostrar archivados». |
| **Grafo** | Ver más abajo. Solo con flujo de cambios. |
| **Estadísticas** | Ver más abajo. |

La franja de cifras de arriba resume lo pendiente; cada cifra lleva a su sección. En el detalle de una spec, su **nota de estado** se lee entera pulsándola (y se vuelve a recoger).

Funciona con las dos convenciones de OpenSpec, sin configurar nada y aunque convivan:
**flujo de cambios** (el estado sale de dónde vive el cambio: activo → archivado) y **líneas de estado** (`**Status: …**` en la spec).

## El detalle

- **Spec**: su texto renderizado (markdown saneado) o el fuente con número de línea. Pestaña **Historial** con los cambios que la
  tocaron, lo que le hicieron *a ella* (`+3 ~1 −0`) y un clic para abrir ese cambio justo en su delta. Si hay un `tasks.md`
  lateral, pestaña **Tareas**.
- **Cambio**: **una sola fila de pestañas**, sean cuantos sean los deltas: Proposal · Design · Tasks · **Specs (N)** (todos los deltas) y,
  solo si los hay, **Otros (N)** (el resto de ficheros). En «Specs» y «Otros» una lista a la izquierda elige el fichero y, en los deltas,
  dice lo que hacen (`+2 ~1 −0 ↻0`: añade, modifica, quita, renombra); en un panel estrecho la lista pasa a un selector encima. Las tareas salen
  con su progreso por grupo; los deltas resaltan las secciones añadido / modificado / renombrado / quitado y enlazan a la spec actual.
  **Un cambio archivado es siempre de solo lectura.**

## Búsqueda

El campo de arriba (o `/`) busca, sin distinguir mayúsculas y desde 3 letras, en specs, propuestas, diseños, tareas y deltas, archivo
incluido. Los resultados salen agrupados por spec o cambio, con su línea; al pulsar uno se abre el fichero **en esa línea**,
resaltada y a la vista. El servidor devuelve como mucho 200: si salen tantas, el contador lo indica con un «+».

## Historial git de un fichero

En el detalle, **Historial git** (solo si el proyecto es un repositorio git, local o por SSH) lista los commits que tocaron ese
fichero, siguiendo renombrados, y al elegir uno enseña su diff antes → después en un editor de solo lectura. SpecUI nunca escribe
en el repositorio: no hay ninguna operación de git que no sea leer.

## Grafo

Cada **cambio** (izquierda) apunta a las **specs** que tocó (derecha); el color de la flecha dice qué le hizo: añade, modifica,
renombra o quita. Se calcula con los mismos datos del resumen, sin pedir nada más al servidor, y la librería del grafo solo se
descarga al abrir esta vista.

- **Pasar el ratón** por un nodo resalta sus relaciones y atenúa el resto; **un clic** lo abre en un panel a su lado (el lienzo se
  estrecha en vez de quedar tapado). Ese panel **se puede editar** (el mismo editor, con las mismas garantías: conflicto si el
  fichero cambió en disco, aviso de texto sin guardar al cerrar o cambiar de nodo, y un cambio archivado no se edita). Para
  editar con holgura, **arrastra su borde izquierdo** para ensancharlo (o enfócalo y usa ← → / Inicio / Fin), o pulsa **Expandir**
  para que ocupe toda el área del grafo; **Restaurar** lo devuelve a su ancho. El ancho y el estado se recuerdan, y la barra de
  herramientas del detalle salta de línea en vez de esconder acciones.
- **Enfocar** deja solo ese nodo, sus cambios y las specs que esos cambios tocan, sin límite de cantidad.
- Filtros (a la izquierda, y se recuerdan): texto, cuántos cambios (los 20, 40 o 100 más recientes, o todos), en curso /
  archivados y ocultar las specs que ningún cambio visible toca. Con 134 cambios y 110 specs el grafo completo es una maraña: por
  eso por defecto salen los 20 más recientes.
- Arrastra para bajar, rueda para el zoom, **Inicio** vuelve a lo más reciente y **Ver todo** lo encuadra entero.

## Estadísticas

Cifras del proyecto calculadas en el navegador con lo que ya se leyó:

- **Totales**: specs y requisitos, cambios en curso y archivados, tareas hechas sobre el total y las `@yo` sin marcar.
- **Cambios por mes**: columnas apiladas (archivados y en curso) desde el primer mes con fecha hasta el actual, incluidos los meses
  sin cambios. Los cambios sin fecha cuentan en los totales y se avisan aparte.
- **Operaciones de los deltas**: requisitos añadidos, modificados, renombrados y quitados; se puede acotar a los cambios en curso,
  a los archivados o a todos.
- **Specs más cambiadas**: las diez con más cambios; un clic abre la spec.
- **Estado de las specs**: solo en proyectos con líneas de estado.

Cada gráfico tiene su **tabla equivalente** («Ver como tabla»), así que nada depende solo del color ni del ratón. La librería de
gráficos (`chart.js`) solo se descarga al abrir la vista.

## Aspecto

Tema **claro y oscuro**: sigue al sistema o se fuerza con el botón de arriba a la derecha (sistema → claro → oscuro, se recuerda).
Con `prefers-reduced-motion` no hay ninguna transición ni animación. La paleta de las operaciones (aguamarina, amarillo, violeta y
rojo) está validada para daltonismo en ambos temas; esos colores son siempre marcas, nunca texto.

## Editar

Todo lo que se escribe pasa por el servidor con las mismas garantías, en local y por SSH:

- **Rutas validadas** contra el proyecto (nada de `..` ni rutas absolutas) y nombres de capacidad en kebab-case.
- **Detección de conflicto por fecha de modificación**: si el fichero cambió en disco desde que lo abriste (¿un agente?), el
  guardado responde `409`, **no escribe nada** y se te ofrece **Recargar** (pierdes lo escrito) o **Sobrescribir con lo mío**.
- **Un cambio archivado es siempre de solo lectura**: el servidor rechaza cualquier escritura y la interfaz no ofrece editar ni
  marcar casillas.

### El editor

**Editar** abre un editor Monaco (markdown) sobre `spec.md`, sobre el `tasks.md` lateral (**Editar texto**, para reescribir,
reordenar o añadir tareas) o sobre cualquier `.md` de un cambio **activo**. El guardado es solo manual (botón **Guardar** o
`Ctrl/Cmd+S`) y el servidor escribe exactamente lo que ves, byte a byte.

- Un aviso **«sin guardar»** aparece en cuanto el texto difiere del guardado; volver a escribir lo mismo lo deja limpio.
- Un **aviso de formato** (lint) dice lo que `openspec validate` rechazaría: una spec sin `## Purpose`, un requisito sin SHALL/MUST o
  sin escenario, un delta sin sección `ADDED/MODIFIED/REMOVED/RENAMED`. **Nunca bloquea el guardado.**
- Con texto sin guardar, **cambiar de spec, de pestaña, de vista o de carpeta, cerrar el editor, buscar o recargar la página
  pregunta antes** («Salir sin guardar» / «Seguir editando»).

### Tareas

Las casillas de un `tasks.md` (el lateral de una spec o el de un cambio activo) se **guardan al pulsarlas** y solo cambia la casilla
de esa línea. Si el fichero cambió por fuera y esa línea ya no es esa tarea, el servidor responde `409`, no escribe nada, la casilla
vuelve a como estaba y se avisa.

### Estado de las specs

Solo en proyectos con **líneas de estado** (o sin flujo de cambios); en un proyecto con flujo de cambios el estado sale de dónde
vive el cambio y esto no se ofrece.

- **Selector de estado** en la cabecera de cada spec (propuesta / en curso / implementada / archivada / sin estado). Escribirlo solo
  toca esa línea (con la fecha de hoy) y se bloquea mientras haya texto sin guardar de esa spec.
- **Archivar / Restaurar** al pasar por una fila (restaurar = implementada).
- **Marcar como implementadas…** sobre el grupo «Sin estado»: lista todas, marcadas de entrada, para quitar las que no lo estén, con
  una nota opcional; cada una se guarda por separado y lo que falle se cuenta aparte.

- **Nueva spec**: crea `specs/<nombre>/spec.md` mínima y válida con `**Status: proposed**` y el propósito que indiques; avisa si el
  nombre no es kebab-case o ya existe.

## Importar

Dos botones en la franja de arriba. Ninguna importación **sobrescribe nada sin pedirlo, toca el origen ni mira lo que hay en `specs/`**.

- **Importar cambios…** copia cambios de otra carpeta **del mismo destino** (local, o el mismo host por SSH; con SSH la copia la hace
  el propio host, no pasa por tu máquina). La carpeta puede ser *un* cambio o una carpeta *de* cambios. Antes de copiar lista lo que
  hay y adónde irá cada uno (`changes/<id>/`, o `changes/archive/<id>/` con «Ya están hechos») y lo que **se saltaría**: un cambio con
  ese id ya existente (activo o archivado) o con un nombre no válido. Copia solo ficheros normales de hasta 2 MB: no sigue enlaces
  simbólicos y avisa de los demasiado grandes.
- **Importar spec…** guarda un markdown (pegado o un `.md` subido) como `specs/<nombre>/spec.md`, **tal cual**, sin reescribirlo. El
  nombre se sugiere del fichero (o del título), el estado es opcional y los avisos de formato no bloquean. Si ya existe, pide
  confirmar antes de sobrescribir.

## Rendimiento

Medido con un proyecto real de 111 specs, 141 cambios y ~1000 ficheros: el resumen tarda 20–60 ms en local y unos 1,4 s por
`ssh://` (tres llamadas SSH, las mismas con 10 que con 1000 ficheros). La interfaz carga el proyecto remoto en ~2 s. Las escrituras
por SSH usan un solo comando remoto cada una y funcionan con `fish` como shell de login del host.

## Ventanas (modales)

Todos los diálogos se pueden **mover** (arrastra la cabecera), **redimensionar** (bordes y esquinas) y **expandir** (botón «Expandir»
o doble clic en la cabecera; «Restaurar» vuelve a lo de antes). Cada uno recuerda su tamaño, su posición y si estaba expandido (en el
navegador, por diálogo) y nunca se sale de la ventana: la cabecera siempre queda a la vista. Con la cabecera enfocada, `Alt` + flechas
mueve y `Alt` + `Mayús` + flechas redimensiona. Esc y el clic en el fondo cierran como siempre (y con texto sin guardar, preguntan).

## Menú contextual

El **botón derecho** (o `Shift+F10` / la tecla de menú, con el elemento enfocado) abre un menú propio con las operaciones que aplican
al elemento. Cada sitio ofrece solo lo que le corresponde:

| Dónde | Entradas |
|---|---|
| **Fila de spec** (Specs, Pendiente) | Abrir · Editar · Estado (solo con líneas de estado; el actual sale marcado) · Copiar nombre · Copiar ruta · Ver historial git (si es un repo) · Enfocar en el grafo (si hay flujo de cambios) |
| **Fila de cambio** (Cambios, Pendiente) | Abrir · Editar propuesta (solo activos) · Copiar id · Copiar ruta · Ver historial git · Enfocar en el grafo |
| **Texto del detalle** (renderizado o fuente) | Copiar selección (si hay una) · Copiar ruta del fichero · Ver fuente / Ver renderizada · Editar · Ver historial git |
| **Tarea** | Marcar como hecha / Desmarcar (lo mismo que su casilla; no en archivados) · Copiar texto de la tarea · Editar el texto de las tareas |
| **Nodo del grafo** | Abrir · Enfocar · Copiar nombre o id (abrir el menú no cambia la selección) |
| **Pestaña de un cambio** | Copiar ruta del fichero · Editar (solo activos) · Ver historial git |

Flechas, Inicio y Fin recorren las entradas, Intro ejecuta, Esc cierra (y devuelve el foco), y un clic fuera, el scroll o cambiar el
tamaño de la ventana también lo cierran. Se coloca para que no se salga de la ventana. Copiar avisa con «Copiado: …». Dentro del
editor sigue el menú de Monaco, y un elemento sin entradas conserva el del navegador. El menú termina con una línea tenue, que no se
pulsa, con una cita con sorna (la lista está en `context-menu-quotes.ts`).

## Ajustes

El botón **Ajustes** de la cabecera abre el diálogo con los hosts SSH y el servidor. Se guarda explícitamente («Guardar ajustes»)
y, si cierras con cambios sin guardar, pregunta antes. Detalle completo en [`settings.md`](settings.md).

## API que usa

| Endpoint | Para qué |
|---|---|
| `GET /api/workdir/check` | Validar la carpeta, con el motivo si no vale |
| `GET /api/specs/overview` | Todo lo que listan las vistas, sin cuerpos de fichero |
| `GET /api/specs/spec`, `change`, `tasks` | El texto de una spec, los ficheros de un cambio, las tareas laterales |
| `GET /api/specs/search` | Búsqueda |
| `GET /api/specs/note` | Leer una nota suelta de `changes/` (solo lectura; sale de la foto de `openspec/` ya leída) |
| `GET /api/specs/file`, `PUT /api/specs/file`, `PUT /api/specs/change-file` | Leer y guardar un fichero (con `expectedMtimeMs`; `409` si cambió) |
| `PUT /api/specs/tasks` | Marcar o desmarcar una tarea (por línea y texto) |
| `PATCH /api/specs/status`, `POST /api/specs/bulk-status`, `POST /api/specs/create` | Estado, marcado masivo y spec nueva |
| `GET /api/specs/import-changes/scan`, `POST /api/specs/import-changes`, `POST /api/specs/import` | Importar cambios y una spec |
| `POST /api/specs/lint` | Avisos de formato de una spec o un delta |
| `GET /api/git/file-history`, `diff` | Historial de un fichero y su diff |
| `GET /api/remote/ssh-hosts`, `browse`, `POST /api/remote/mkdir` | Los hosts SSH (config y guardados) y sus carpetas |
| `POST /api/remote/test` | Probar un destino SSH |
| `GET /api/settings`, `PUT /api/settings` | Leer y guardar los ajustes |
