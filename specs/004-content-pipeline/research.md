# Research: 004-content-pipeline

Decisiones técnicas de la Fase 0. Cada una: decisión, razón y alternativas descartadas. La spec
(aprobada el 2026-11-28 tras `/speckit-clarify`) no deja ningún `NEEDS CLARIFICATION`; estas
decisiones fijan el "cómo". Se heredan sin cambios las de la 003 (R1 reglas en el dominio y forma en
Zod, R2 validar el cuerpo tal como llega y luego normalizar, escrituras solo JSON con 415, TanStack
Query con `cancelQueries` + `setQueryData`, Playwright con proyectos encadenados y servidor en 8788
con base temporal, Node `^22.22.2 || ^24.15.0 || >=26` según `engines` del `package.json`).

## R1. Dónde vive cada regla

- **Decision**: en `packages/domain/src/content/` (código puro, sin `Date`, sin `Math.random`, sin I/O):
  tipos de tarea y borrador, catálogo y límites, máquina de estados de la tarea, validador de reglas
  por plataforma, contador de caracteres y hashtags, generador provisional de borradores
  (`buildProvisionalDraft`), formateadores de copia y exportación, y orden de las tarjetas. El reloj,
  la fecha local de "hoy" y los identificadores entran como argumentos. `packages/shared` define la
  forma Zod de cada cuerpo y respuesta y delega el contenido en el dominio (patrón R1 de la 003).
  `apps/server` orquesta (repositorio, puerta de generación, generador) y `apps/web` presenta.
- **Rationale**: constitución VII y FR-022 (misma validación en interfaz y servidor); la máquina de
  estados y las reglas son exactamente lo que el umbral del 95 % debe cubrir.
- **Alternatives considered**: transiciones solo en el servidor (la web necesita el menú "Mover a…"
  con solo las transiciones válidas, FR-032, y rechazar un arrastre sin ida y vuelta); reglas en Zod
  (mezclaría producto y transporte, como ya descartó la 003).

## R2. Persistencia: una fila por tarea con su documento JSON

- **Decision**: migración `user_version` 1 → 2 que crea `content_tasks (id TEXT PRIMARY KEY, data TEXT
  NOT NULL, revision INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`. `data`
  guarda la tarea canónica completa (versiones, feedback, handoffs, historial de transiciones);
  `revision` empieza en 1 y sube en cada escritura. Cada comando lee la fila, aplica la función pura
  del dominio y escribe con `UPDATE … WHERE id = ? AND revision = ?`; si no cambia ninguna fila, el
  comando responde `409 stale_revision` con la tarea actual. Las bases de la 003 (versión 1) migran
  sin tocar `brand_kit`; una base nueva pasa por 0 → 1 → 2.
- **Rationale**: la tarea es un agregado que siempre se lee y escribe entero (acotada por `TASK_MAX_BYTES`, R12); un
  documento por fila mantiene el patrón probado de la 003 (validar al leer, `isCanonical`) y la
  revisión resuelve "dos pestañas" (spec, casos límite) y FR-016 (un borrador por paso) sin bloqueos.
- **Alternatives considered**: tablas normalizadas para versiones, feedback y handoffs (más
  migraciones y joins para un agregado que nunca se consulta por partes); todas las tareas en un único
  documento como el brand kit (cada escritura reescribiría hasta 9 MB y dos tareas distintas
  chocarían).

## R3. Atomicidad entre secciones (import)

- **Decision**: `openDatabase` expone además `transaction(fn)` sobre la conexión `node:sqlite`
  (`BEGIN IMMEDIATE` … `COMMIT`/`ROLLBACK`); el import valida el archivo entero antes de abrirla y,
  dentro, sustituye solo las secciones presentes (`brand_kit` UPSERT, `content_tasks` DELETE +
  INSERT). Los repositorios aceptan el `db` de la transacción. Aunque `node:sqlite` es síncrono, los
  repositorios usan promesas sobre la misma conexión, así que otra petición podría escribir entre dos
  `await` de la transacción: por eso todas las escrituras del servidor (CRUD y comandos de tareas,
  `PUT /api/brand-kit` e import) pasan por una cola en proceso (`createWriteQueue()`, cadena de
  promesas) que las ejecuta de una en una; la misma cola hace atómicas las guardas entre tareas
  (agente libre, máximo de 200). `transaction(fn)` espera a `fn` antes de `COMMIT` y hace `ROLLBACK`
  si `fn` rechaza.
- **Rationale**: FR-040 exige sustitución atómica de una o dos secciones; un fallo a mitad no puede
  dejar el kit nuevo con las tareas viejas.
- **Alternatives considered**: `db.batch` de Drizzle (el proxy no ofrece transacciones interactivas
  con lectura previa); importar sección a sección (no atómico).

## R4. Sobre de exportación v2

- **Decision**: `EXPORT_VERSION = 2`; `aiHqExportSchema` v2 con `sections: { brandKit?, contentTasks? }`
  (al menos una). `parseExportFile` acepta `version: 1` (solo `brandKit`, reglas de la 003 intactas) y
  `version: 2`; cualquier otra → `unknown_version`. Exportar escribe siempre v2 con las dos secciones.
  `IMPORT_MAX_BYTES = 33_554_432` (32 MiB, enmienda de FR-040a). La respuesta de import pasa a `imported: ('brandKit' |
  'contentTasks')[]` (en el orden del archivo) con el estado de cada sección importada. La validación
  de `contentTasks` comprueba además: ids únicos, agentes del catálogo de la 002 (`marketingTeam`), como
  máximo una tarea en "Redactando" por agente y como máximo 200 tareas; el servidor, con su reloj,
  importa bloqueadas las tareas en "Redactando" (FR-041) y sube la revisión de los ids que ya existían.
- **Rationale**: clarificación Q3; un archivo con tareas no es un v1 válido para la app de la 003.
- **Alternatives considered**: v1 con sección opcional (descartado por el usuario).

## R5. Generación provisional detrás de una interfaz

- **Decision**: el servidor define `DraftGenerator { generate(input: DraftRequest): Promise<DraftOutput> }`
  en `apps/server/src/content/generator.ts`. La 004 lo implementa con `ProvisionalDraftGenerator`, que
  llama a la función pura `buildProvisionalDraft(request)` del dominio. `DraftRequest` lleva ya lo que
  necesitará la 005: tarea (título, brief, pilar, red, formato), agente, versión de partida, todo el
  feedback, nota de handoff. La salida se valida con `parseDraftOutput` (Zod de forma + dominio) antes
  de guardarse, igual que hará la 005 con la salida del LLM (constitución VI). El borrador provisional
  lleva `source: 'simulated'`; la 005 añadirá `'llm'`.
- **Rationale**: clarificación Q1; la 005 solo sustituye la implementación (y el disparo, R6).
- **Alternatives considered**: generar en la web (la 005 genera en el servidor y el contrato sería
  otro); texto fijo sin estructura (las reglas no tendrían qué validar).

## R6. Coordinación tarea ↔ animación del agente

- **Decision**: el estado de la tarea vive en el servidor; la oficina lo **proyecta**. Un módulo puro de
  la web, `taskDirector`, compara en cada tick las tareas en caché con la simulación y decide órdenes:
  1) tarea en "Redactando", no bloqueada, con agente que no está yendo ni trabajando en su escritorio →
  orden `work` (forzada: interrumpe la autonomía); 2) agente en `working` para esa tarea durante
  `DRAFT_WORK_MS` (3 000 ms de tiempo de simulación, se detiene con la pausa) → `POST
  /api/tasks/:id/produce` con la revisión esperada (una sola petición en vuelo por tarea); 3) respuesta
  con la tarea en "En revisión" → orden `review` (pizarra) y, tras `PRESENT_MS` (2 500 ms) en
  `waiting_review`, `finish`; si la pizarra está ocupada (`NO_FREE_SPOT`) reintenta durante
  `PRESENT_WAIT_MS` (10 000 ms) y si no, abandona la presentación. Las órdenes de depuración ganan: si
  el agente es desviado, el director vuelve a emitir `work` cuando el agente queda `idle`. Al recargar,
  el director reconstruye todo desde las tareas guardadas.
- **Rationale**: FR-013 (la animación refleja pero no bloquea), FR-016 (el servidor descarta un
  segundo `produce` por la revisión) y spec "Simulación en pausa"; la 005 sustituirá el disparo 2) por
  el progreso SSE sin tocar el resto.
- **Alternatives considered**: temporizador en el servidor (la tarea avanzaría con la oficina en pausa
  o cerrada y se desincroniza de la animación); disparar al asignar (no habría "trabajo" visible).

## R7. Arrastrar y soltar sin dependencias

- **Decision**: HTML5 Drag and Drop nativo. Las tarjetas son `draggable`; las columnas son zonas de
  soltar; el `<canvas>` de la oficina recibe `dragover`/`drop`, convierte el punto a mundo y usa
  `sceneHitTest` (ya existente) para hallar el personaje; durante `dragover` el store guarda
  `dropTargetAgentId` para resaltar el anillo y mostrar el nombre. Mientras hay un arrastre activo,
  el ratón de la oficina ignora pan, zoom y clic (FR-011). La alternativa de teclado es el menú
  "Mover a…" y "Asignar a…" (FR-032).
- **Rationale**: sin dependencias (constitución VII); Playwright soporta `dragTo` con DnD nativo;
  el canvas acepta eventos de soltar.
- **Alternatives considered**: `@dnd-kit` (dependencia nueva para algo que el navegador ya da; además
  soltar sobre un canvas PixiJS requiere el mismo hit test); eventos de puntero a mano (más código,
  reimplementa la previsualización del arrastre).

## R8. Contar caracteres y hashtags

- **Decision**: longitud = número de grafemas (`Intl.Segmenter(undefined, { granularity: 'grapheme' })`,
  presente en Node ≥ 16 y en los navegadores objetivo) de cada campo tal como se copiará (espacios y
  saltos incluidos): el campo que lleva los hashtags (texto, caption o descripción, último post del
  hilo) se mide con la lista `hashtags` añadida tras una línea en blanco, y la copia usa exactamente esa
  misma composición (`publishedFields`); cada post de un hilo se mide por separado y la copia no le
  añade numeración. Hashtags: sobre una copia NFC sin los
  tramos que son URL (`https?://\S+`), `/(?<![#\p{L}\p{M}\p{Nd}_])#[\p{L}\p{Nd}_][\p{L}\p{M}\p{Nd}_]*/gu`;
  se cuenta **cada aparición** (también repetidas: ocupan sitio en la publicación) en los campos
  publicados más la lista `hashtags`; en YouTube se suman título y descripción. No se aplica el conteo
  ponderado de X (URL = 23, CJK/emoji = 2): la v1 cuenta grafemas (FR-022) y la revisión de X lo avisa.
- **Rationale**: FR-022 ("un emoji cuenta como uno") y determinismo entre web y servidor.
- **Alternatives considered**: `String.length` (cuenta mal emojis y acentos combinados); contar solo
  hashtags distintos (subestima lo que ve la red); librería `twitter-text` (dependencia nueva, solo
  para una red, y FR-022 fija el conteo humano). Propuesto por Codex en su revisión y verificado.

## R9. Copiar y exportar

- **Decision**: formateadores puros del dominio `formatForClipboard(task)`, `formatMarkdown(task)` y
  `formatPlainText(task)` que exigen una versión aprobada (devuelven error si no). La web copia con
  `navigator.clipboard.writeText` y, si falla, muestra un `<textarea>` seleccionado; descarga con un
  `Blob` y un `<a download>` con el nombre de FR-035 (título normalizado: minúsculas, sin acentos,
  `[a-z0-9-]`, ≤ 40 caracteres). Nada pasa por el servidor.
- **Rationale**: FR-033–FR-035 y constitución III (el dominio garantiza "solo aprobado").
- **Alternatives considered**: endpoint de exportación en el servidor (ida y vuelta innecesaria).

## R10. API por comandos

- **Decision**: lectura `GET /api/tasks`; creación `POST /api/tasks`; edición `PATCH /api/tasks/:id`
  (solo campos editables según FR-005); borrado `DELETE /api/tasks/:id`; un `POST` por comando con
  `expectedRevision`: `assign`, `produce`, `retry`, `approve`, `request-changes`, `handoff`, `reject`,
  `schedule`, `unschedule`, `publish`. Cada comando responde la tarea completa (200) o el motivo
  (`409 transition_rejected` con código, `409 generation_blocked` con la lista de lo que falta, `409
  stale_revision` con la tarea actual, `400 invalid_request` con issues). No hay `PUT` genérico de
  tareas: ninguna petición puede escribir un estado directamente (constitución III, SC-002).
- **Rationale**: cada transición de FR-007 es una función pura con sus guardas; el servidor no acepta
  estados arbitrarios.
- **Alternatives considered**: `PATCH { status }` (permitiría saltarse guardas y diálogos).

## R11. Fechas

- **Decision**: fecha límite y de programación como fecha civil `YYYY-MM-DD` (hora opcional `HH:MM`
  en la programación), sin zona; los instantes de auditoría (`createdAt`, `updatedAt`, transiciones,
  versiones, publicación) en ISO 8601 UTC del reloj inyectado del servidor. "Hoy o posterior" se
  comprueba en el servidor con la fecha local de su reloj (el usuario y el servidor son la misma
  máquina en la v1). Vencida = fecha límite < hoy local y estado no final.
- **Rationale**: FR-036 y spec "Fecha límite pasada"; el dominio recibe `today` como argumento.
- **Alternatives considered**: instantes con zona para todo (complica un selector de fecha simple).

## R12. Límites de tamaño

- **Decision**: además de los límites por campo, el dominio mide los bytes UTF-8 del JSON compacto de
  la tarea (`TextEncoder`) y rechaza el comando que la dejaría por encima de `TASK_MAX_BYTES`
  (`task_too_large`); `IMPORT_MAX_BYTES` ≥ 200 × `TASK_MAX_BYTES` + 250 000. Valores en
  [data-model.md](./data-model.md#tamaños): 150 KiB por tarea, 32 MiB de import (aprobados, FR-002 y FR-040a).
- **Rationale**: Codex demostró que los límites de FR-002 permiten ~15 MB solo en feedback; un
  presupuesto en bytes es la única cota exacta (un grafema puede ocupar muchos bytes).
- **Alternatives considered**: acotar solo el tamaño de cada versión (no cubre el feedback ni los
  grafemas largos); bajar los límites de FR-002 (cambia la spec más y sigue sin acotar bytes).

## R13. Estado de la web

- **Decision**: TanStack Query con la clave `['content-tasks']` (lista completa; 200 tareas caben).
  Cada mutación: `cancelQueries` + `setQueryData` con la tarea devuelta (patrón de la 003); `409
  stale_revision` sustituye la tarea en caché y muestra el motivo. El store de Zustand gana
  `boardOpen`, `boardView`, `taskDialog` (crear / detalle / revisión), `dragTaskId`,
  `dropTargetAgentId` y la fase visual de cada tarea en curso; `isModalOpen` incluye los diálogos de
  tareas. Atajos `B` y `N` en `keyboard.ts`, inactivos con un modal abierto o con el foco en un campo.
- **Rationale**: un solo origen de verdad (el servidor) y el patrón probado.

## R14. e2e

- **Decision**: nuevo proyecto Playwright `content` (serial) que depende de `brand-kit` y del que pasa
  a depender `perf`; usa el soporte de `e2e/support/brandKit.ts` para completar el kit. Cubre los 3
  flujos de PROMPT.md (crear → asignar soltando sobre el Scriptwriter → ver progreso → aprobar →
  copiar; pedir cambios y ver el feedback en la versión 2; recargar y persistir), el rechazo de un
  arrastre inválido, el teclado y export/import v2. El perf importa 200 tareas y mide con el tablero
  abierto (SC-007).
- **Rationale**: misma organización que la 003.
