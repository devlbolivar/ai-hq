# Contract: interfaz del pipeline de contenido (feature 004)

Componentes nuevos en `apps/web/src/ui/board/`, todos en español, accesibles por rol y nombre (las
pruebas los buscan así). Colores de red: `NETWORK_COLORS` de la 003. Transiciones 150–250 ms. Nada de
lo existente se tapa (FR-028): panel de equipo (izquierda), panel del agente (derecha), recentrar,
depuración, aviso de generación y botón "Brand kit".

## Botón y tablero (FR-028–FR-030)

| Elemento | Rol / nombre |
|---|---|
| Botón | `button` "Tablero" con `aria-expanded`; atajo `B` |
| Tablero | `region` "Tablero de contenido"; ocupa el 40 % inferior de la ventana (mín. 240 px), sobre el canvas, entre el panel de equipo y el panel del agente; la oficina sigue visible y usable encima |
| Vista | `radiogroup` "Vista" con `radio` "Por estado" / "Por red" |
| Nueva tarea | `button` "Nueva tarea"; atajo `N` (abre el tablero si está cerrado) |
| Columna | `list` con nombre de la columna y el contador ("En revisión (3)"); desplazamiento vertical propio |
| Tarjeta | `listitem` > `button` con nombre = título; `draggable`; muestra red (nombre + color), formato, prioridad, agente, fecha límite (texto "Vencida" si `isOverdue`), insignia `"⚠ n"` con `aria-label` "n incumplimientos", "Bloqueada" si `blocked`, "Simulado" si la última versión es simulada, el tiempo en el estado actual ("hace 5 min", desde `history.at(-1).at`, FR-010), en "Redactando" el agente y la fase (`taskPhase`: "Camino al escritorio", "Redactando", "Bloqueada", "Presentando", FR-014), en "Programada" la fecha (y hora) programada (US5-4) y, en la vista por red, el estado |
| Mover | en cada tarjeta, `button` "Mover…" → `menu` con un `menuitem` por cada estado de `availableMoves` y "Asignar a…" en "Brief" |
| Fallo al guardar | si una mutación falla por red o 5xx: la tarjeta conserva su estado anterior y aparece la noticia "No se pudo guardar" con `button` "Reintentar", que repite la misma mutación con la revisión en caché (spec, casos límite) |

Clic (o `Enter`) en una tarjeta abre el **detalle**; en "En revisión" abre la **revisión**.

## Arrastrar y soltar (FR-011, FR-031, research R7)

- Al empezar a arrastrar: `store.dragTaskId = id`; el ratón de la oficina ignora pan, zoom, clic y
  rueda hasta `dragend`.
- Sobre una columna válida (`availableMoves` contiene su estado): contorno resaltado; no válida:
  cursor "no permitido" y sin resaltado. Soltar en una no válida → la tarjeta no se mueve y aparece la
  noticia con `REJECTION_MESSAGES.invalid_transition` ("Una tarea solo se aprueba desde En revisión",
  etc.).
- Sobre el canvas: en `dragover` se calcula `sceneHitTest` y, si hay personaje, `store.dropTargetAgentId`
  = su id: anillo de color sobre él y etiqueta flotante "Asignar a <Nombre>"; sin personaje, nada.
  Soltar sobre un personaje = `assign` (o rechazo con su motivo en la noticia, sin mover a nadie).
- En la vista por red, solo el canvas acepta la tarjeta (las columnas no son destino).
- Soltar en "Redactando" desde "Brief" abre siempre el diálogo "Asignar a…" (una tarea en "Brief" nunca
  tiene agente: `assign` la pasa a "Redactando"; el caso "con agente elegido" de US4-4 no se da).
- Soltar en "Brief" desde "Idea" o en "Idea" desde "Brief" abre "Editar tarea" (completar o vaciar
  brief y pilar, FR-003); la tarjeta solo cambia de columna si lo guardado cumple FR-003.
- Soltar en "Aprobada" desde "Programada" = "Desprogramar" (con confirmación), no aprobar.
- Soltar en "Aprobada", "Rechazada", "Redactando" (desde revisión), "Programada" o "Publicada" abre el
  mismo diálogo que el botón correspondiente; cancelarlo deja la tarjeta donde estaba.

## Formulario de tarea (US1)

| Elemento | Rol / nombre |
|---|---|
| Diálogo | `dialog` "Nueva tarea" / "Editar tarea" |
| Campos | `textbox` "Título" (contador /120), `combobox` "Red", `combobox` "Formato" (solo los de la red), `textbox` "Brief" multilínea (/2000), `combobox` "Pilar" (pilares del brand kit; aviso "Añade pilares en el brand kit" si no hay; la copia antigua aparece como "<pilar> (ya no está en el brand kit)"), `radiogroup` "Prioridad", fecha "Fecha límite", lista "Etiquetas" (reutiliza `ListField` de la 003) |
| Acciones | "Guardar", "Cancelar"; "Borrar tarea" (con `alertdialog`, deshabilitado en Redactando) |

Errores junto al campo y foco al primero, como en la 003. En estados posteriores a "Brief" solo se
editan prioridad, fecha límite y etiquetas (el resto, de solo lectura).

## Detalle y revisión (US3, US5, US6)

| Elemento | Rol / nombre |
|---|---|
| Diálogo | `dialog` con el título de la tarea |
| Vista previa | `figure` "Vista previa en <Red>": marco de teléfono dibujado con CSS propio, cabecera del color de la red con su nombre y el handle del brand kit (si existe), y el contenido de la versión mostrada con `DraftView` según `kind` |
| Versión | texto "Versión n de m · <Agente> · <fecha>" y "Borrador simulado" si `source === 'simulated'`; `combobox` "Versión" para ver anteriores; `list` "Notas del borrador" con `notes` (no se copian ni exportan) |
| Incumplimientos | `list` "Incumplimientos" (regla, valor, límite) o "Cumple las reglas de <Red>"; en X, nota "X cuenta URLs y emojis con otro peso" |
| Historial | `list` "Historial": transiciones, feedback, handoffs y rechazos en orden |
| Bloqueo | si `blocked`: `alert` con el motivo y lo que falta + `button` "Reintentar" (y "Completar brand kit" que abre el formulario de la 003 con el foco en el primer hueco) |
| Revisión | botones "Aprobar", "Pedir cambios", "Pasar a…", "Rechazar" (solo en "En revisión" y solo mientras se muestra la última versión: con una versión anterior seleccionada se deshabilitan con "Vuelve a la última versión para decidir"; "Pedir cambios" y "Pasar a…" deshabilitados con el motivo de `canStartRound` al llegar a 20 versiones o al tamaño máximo) |
| Aprobar con incumplimientos | `alertdialog` "¿Aprobar con n incumplimientos?" que los lista, "Aprobar igualmente" / "Cancelar" |
| Pedir cambios | `dialog` con `textbox` "Feedback" (obligatorio, /1000) y "Enviar" |
| Pasar a… | `dialog` con `radiogroup` "Agente" (sin el actual; ocupados deshabilitados con "Ocupado con «tarea»"), `textbox` "Nota" opcional, "Pasar" |
| Rechazar | `alertdialog` con `textbox` "Motivo (opcional)", "Rechazar" / "Cancelar" |
| Salida | en Aprobada/Programada/Publicada: "Copiar", "Exportar .md", "Exportar .txt", y "Programar" / "Cambiar fecha" / "Desprogramar" / "Marcar publicada" según estado |
| Programar | `dialog` con fecha (mín. hoy) y hora opcional, "Programar" |
| Publicar | `dialog` con `textbox` "Link de la publicación (opcional)", "Marcar publicada" |
| Copia | `status` "Copiado"; si el portapapeles falla, `textbox` de solo lectura seleccionado con el texto y "No se pudo copiar automáticamente: cópialo a mano" |

Todo diálogo: `Esc` cierra sin cambiar la tarea (con un diálogo hijo abierto, cierra solo el hijo).
Mientras hay una mutación en curso, los botones de acción se deshabilitan. `409 stale_revision`:
noticia "La tarea cambió en otra pestaña" y el diálogo muestra la tarea actual.

## Panel del agente

Si el agente tiene una tarea en "Redactando": línea "Redactando «<título>»" con la fase (`taskPhase`):
"Camino al escritorio", "Redactando", "Bloqueada" o "Presentando en la pizarra"; clic abre el detalle.

## Director de tareas (research R6)

`apps/web/src/state/taskDirector.ts` (puro, testeado sin DOM):

```ts
interface DirectorInput {
  tasks: readonly TaskEnvelope[];
  sim: Simulation;                         // agentes: status, target, forced
  phases: Readonly<Record<string, TaskPhase>>;   // fase visual por tarea
  inFlight: ReadonlySet<string>;           // tareas con produce en vuelo
  elapsedMs: number;                       // dt del tick (0 en pausa)
}
type TaskPhase =
  | { kind: 'to_desk' } | { kind: 'working'; ms: number }
  | { kind: 'presenting'; waitedMs: number; ms: number } | { kind: 'done' };
type DirectorAction =
  | { type: 'order'; agentId: string; order: Order }        // work, review, finish
  | { type: 'produce'; taskId: string; revision: number }
  | { type: 'phase'; taskId: string; phase: TaskPhase | null };
function directTasks(input: DirectorInput): DirectorAction[]
```

Órdenes: solo las `Order` existentes de la 002 (`packages/domain/src/agents/types.ts`), enviadas con
`sendOrder` forzado: **work** = `{ type: 'activity', activity: 'work' }` (camina a su escritorio y
queda `working` sin temporizador mientras está forzado); **review** = `{ type: 'activity', activity:
'review' }` (pizarra, `waiting_review`); **release** = `{ type: 'idle' }`, que quita `forced` y devuelve
al agente a su autonomía. Se emite release al terminar `PRESENT_MS`, al agotar `PRESENT_WAIT_MS` y, una
sola vez, cuando la tarea del agente queda bloqueada (FR-018) o deja de estar en drafting/presentando.

Constantes: `DRAFT_WORK_MS = 3000`, `PRESENT_MS = 2500`, `PRESENT_WAIT_MS = 10000` y
`PRESENT_RETRY_MS = 1000` (con la pizarra llena, la orden `review` se reintenta como mucho una vez por
segundo para no repetir la noticia "Sin sitio libre" en cada cuadro). Tareas bloqueadas
no generan órdenes de trabajo (solo el release). Una tarea pasa a "presentando" cuando su estado cambia de drafting a review en la
caché con fase `working` (si llega a review por otra pestaña sin fase, no se presenta).

## Teclado

- `B` abre/cierra el tablero; `N` abre "Nueva tarea". Ninguno actúa con un modal abierto ni con el
  foco en un campo editable (`input`, `textarea`, `select`, `contenteditable`).
- `isModalOpen()` es verdadero también con cualquier diálogo de tareas abierto. El tablero abierto
  **no** es modal: la oficina sigue respondiendo a sus atajos cuando el foco no está en el tablero.
- `Tab` con el foco en la página sigue ciclando agentes (decisión pendiente del usuario, sin cambios).

## Import/export (FR-040)

"Exportar JSON" descarga el cuerpo de `GET /api/export` en JSON **compacto** (sin sangría), para que el
archivo con todo al máximo quepa en `IMPORT_MAX_BYTES` (data-model, Tamaños).

`ImportJsonButton` acepta ≤ `IMPORT_MAX_BYTES`, usa `parseExportFile` v1/v2 y la confirmación dice
qué se sustituye: "¿Sustituir el brand kit actual?", "¿Sustituir todas las tareas (n)?" o "¿Sustituir
el brand kit y todas las tareas (n)?". Tras importar se refrescan las consultas del brand kit y de las
tareas.

## Hook de pruebas (`window.__AIHQ__`, solo en modo e2e)

Se añaden:
- `contentTasks(): { id, title, status, assigneeId, blocked, versions, revision }[]` desde la caché.
- `taskPhase(taskId): TaskPhase['kind'] | null`.
- `screenPointOfAgent(agentId): Point` (centro del personaje en pantalla, para soltar con
  `page.mouse`/`dragTo` en las e2e).
