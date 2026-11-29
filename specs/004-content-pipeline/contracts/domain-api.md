# Contract: API de `@ai-hq/domain` para las tareas de contenido (feature 004)

Amplía la API de la 001–003, que no cambia. Todo son funciones puras: sin I/O, sin `Date`, sin
`Math.random`, sin `crypto`, sin dependencias de navegador ni de Node (sí `Intl.Segmenter`, estándar
de ECMAScript); ninguna muta sus argumentos. El reloj (`now`, ISO UTC), la fecha local (`today`,
`YYYY-MM-DD`) y los ids (`newId`) entran como argumentos. Tipos en [data-model.md](../data-model.md).
Todo se reexporta desde `packages/domain/src/index.ts` (lo edita Claude).

| Archivo | Contenido | Responsable |
|---|---|---|
| `content/types.ts` | tipos de data-model | Codex (A) |
| `content/catalog.ts` | `TASK_STATUSES`, `STATUS_LABELS`, `PRIORITIES`, `PRIORITY_LABELS`, `TASK_LIMITS`, `DRAFT_LIMITS`, `DRAFT_KIND` | Codex (A) |
| `content/text.ts` | `countGraphemes`, `extractHashtags`, `countHashtags`, `taskByteSize` | Codex (A) |
| `content/rules.ts` | `PLATFORM_RULES`, `checkDraft` | Codex (A) |
| `content/draft.ts` | `validateDraftOutput`, `buildProvisionalDraft` | Codex (A) |
| `content/task.ts` | `validateTaskInput`, `normalizeTaskInput`, `createTask`, `editTask`, `validateStoredTask`, `isCanonicalTask` | Codex (A) |
| `content/stateMachine.ts` | `applyCommand`, `availableMoves`, `REJECTION_MESSAGES` | Codex (A) |
| `content/format.ts` | `formatForClipboard`, `formatMarkdown`, `formatPlainText`, `exportFileName`, `slugifyTitle` | Codex (A) |
| `content/board.ts` | `sortCards`, `isOverdue`, `busyAgentIds` | Codex (A) |

## Catálogo

```ts
const TASK_STATUSES: readonly TaskStatus[]   // orden de columnas: idea, brief, drafting, review,
                                             // approved, scheduled, published, rejected
const STATUS_LABELS: Record<TaskStatus, string>  // Idea, Brief, Redactando, En revisión, Aprobada,
                                                 // Programada, Publicada, Rechazada
const PRIORITIES: readonly Priority[]            // high, med, low (orden de las tarjetas)
const PRIORITY_LABELS: Record<Priority, string>  // Alta, Media, Baja
const TASK_LIMITS: {
  title: 120; brief: 2000; tags: 10; tag: 30; feedback: 1000; note: 1000; url: 2048;
  versions: 20; tasks: 200; taskBytes: TASK_MAX_BYTES;   // valor en data-model, Tamaños
}
const DRAFT_LIMITS: { … }                        // tabla "Validez estructural" de data-model
const DRAFT_KIND: Record<ContentFormat, DraftOutput['kind']>
```

## Texto

```ts
function countGraphemes(text: string): number          // Intl.Segmenter('es', { granularity: 'grapheme' })
function extractHashtags(text: string): string[]       // todas las apariciones, en orden, con '#'
function countHashtags(platform: NetworkId, draft: DraftOutput): number
// apariciones en los campos publicados + lista hashtags (YouTube: título + descripción); research R8
function taskByteSize(task: ContentTask): number      // bytes UTF-8 del JSON compacto (TextEncoder)
```

Regla de hashtag (research R8): sobre una copia NFC sin URLs,
`/(?<![#\p{L}\p{M}\p{Nd}_])#[\p{L}\p{Nd}_][\p{L}\p{M}\p{Nd}_]*/gu`. `'#café_2'` y `'#1'` cuentan;
`'a#b'`, `'##'` y `'https://x.com/#ancla'` no.

## Reglas

```ts
function checkDraft(platform: NetworkId, format: ContentFormat, draft: DraftOutput): Violation[]
```

Orden de las violaciones: texto (por campo en el orden de la regla; en hilos, por índice de post),
hashtags, duración, slides/posts, ratio. Un formato sin regla en `PLATFORM_RULES` devuelve `[]`. El
límite se incumple solo **por encima** del máximo o por debajo del mínimo (en el límite exacto, no).

## Borradores

```ts
function validateDraftOutput(format: ContentFormat, draft: unknown-shaped DraftOutput): DraftIssue[]
// kind = DRAFT_KIND[format]; límites estructurales de data-model; todos los errores con path.

interface DraftRequest {
  task: Pick<ContentTask, 'title' | 'brief' | 'pillar' | 'platform' | 'format'>;
  agent: { id: string; name: string; role: string };
  previous: DraftOutput | null;          // versión de partida (reescritura o handoff)
  feedback: readonly string[];           // todo el feedback changes_requested, en orden
  handoffNote: string | null;
}
function buildProvisionalDraft(request: DraftRequest): DraftOutput
```

`buildProvisionalDraft` (FR-015):
- Determinista: la misma petición produce el mismo borrador (sin aleatoriedad ni fecha).
- Produce el `kind` del formato, dentro de los límites estructurales **y** de las reglas de la red
  (recorta con `…` el texto que excedería el máximo de la red), salvo que el título o el brief del
  usuario fuercen lo contrario: nunca recorta el texto del usuario de forma silenciosa en el hook.
- Texto: frases construidas con el título, el brief (primeras 280 grafemas), el pilar y el rol del
  agente, marcadas como borrador simulado ("[Borrador simulado de <agente>]").
- Si hay `feedback`, añade una sección "Cambios aplicados:" con cada feedback literal, en orden.
- Si hay `previous` por handoff, añade "Parte de la versión anterior" con su primera línea.
- Duración por defecto: la mitad del máximo de la red o 30 s; ratio: el primero permitido por la red.
- Hashtags: `#` + pilar sin espacios ni signos (si lo hay) y `#` + formato; nunca más que el máximo de
  la red.
- No contiene cifras, porcentajes, citas ni nombres de terceros que no vengan de la tarea
  (constitución V; test con una batería de tareas).

## Tareas

```ts
interface TaskInput {                   // cuerpo de crear/editar tal como llega (sin normalizar)
  title: string; brief: string; platform: string; format: string; pillar: string;
  priority: string; dueDate: string | null; tags: string[];
}
function validateTaskInput(input: TaskInput, ctx: { pillars: readonly string[]; previousPillar?: string })
  : TaskIssue[]
// pillar: '' o uno de ctx.pillars (comparación exacta tras recortar) o igual a previousPillar (la copia
// antigua se conserva al editar otros campos). Fecha 'YYYY-MM-DD' de calendario válida.
function normalizeTaskInput(input: TaskInput): NormalizedTaskInput   // recorta, descarta tags vacías
function createTask(input: NormalizedTaskInput, ctx: { id: string; now: string }): ContentTask
// status: 'brief' si brief y pillar no vacíos, si no 'idea'; history [{from: null, to, at}].
function editTask(task: ContentTask, patch: Partial<NormalizedTaskInput>, ctx: { now: string })
  : { ok: true; task: ContentTask } | { ok: false; rejection: Rejection }
// FR-005: title/brief/platform/format/pillar solo en idea|brief (si no → 'not_editable');
// priority/dueDate/tags en todo salvo rejected|published. Recalcula idea ↔ brief (FR-003) y registra
// la transición. Cambiar platform a una red sin el formato → issue 'format_not_in_network'.
function validateStoredTask(task: unknown-shaped ContentTask): TaskIssue[]   // invariantes de data-model
function isCanonicalTask(task: ContentTask): boolean
```

## Máquina de estados

```ts
function applyCommand(task: ContentTask, command: TaskCommand, ctx: { now: string; newId: () => string })
  : { ok: true; task: ContentTask } | { ok: false; rejection: Rejection }

interface Rejection {
  code: RejectionCode;
  message: string;                       // REJECTION_MESSAGES[code] con datos interpolados
  missing?: readonly string[];           // solo generation_blocked
}
type RejectionCode =
  | 'invalid_transition'     // el comando no es válido desde el estado actual
  | 'brief_incomplete'       // asignar sin brief o sin pilar
  | 'agent_busy'             // el agente ya tiene una tarea en drafting
  | 'unknown_agent'
  | 'same_agent'             // handoff al agente que ya la tiene
  | 'generation_blocked'     // gate.allowed === false (asignar, pedir cambios, handoff)
  | 'not_blocked'            // retry sin bloqueo
  | 'blocked'                // produce con la tarea bloqueada
  | 'violations_unconfirmed' // approve con violaciones y confirmViolations false
  | 'feedback_required'
  | 'version_limit'          // pedir cambios / handoff con 20 versiones
  | 'invalid_draft'          // produce con un borrador que no pasa validateDraftOutput
  | 'date_in_past'
  | 'invalid_date'
  | 'invalid_url'
  | 'text_too_long'          // feedback, motivo o nota por encima del límite
  | 'not_editable'
  | 'not_approved'           // copiar/exportar fuera de approved|scheduled|published
  | 'task_too_large';        // el resultado superaría TASK_MAX_BYTES (data-model, Tamaños)
```

### Tabla de transiciones

`ctx.now` se usa en `updatedAt`, `history`, versiones, feedback, handoffs, bloqueo y publicación.
Toda transición añade una entrada a `history` (también drafting → drafting por handoff no: el estado
no cambia por bloqueo ni por `retry`, que no registran transición).

| Estado | Comando | Guardas (en este orden) | Resultado |
|---|---|---|---|
| brief | `assign` | agente del catálogo; libre (`busyAgentIds`); `gate.allowed` | drafting, `assigneeId`, `blocked: null` |
| idea | `assign` | — | `brief_incomplete` |
| drafting (no bloqueada) | `produce` | `gate.allowed` (si no → **ok** con `blocked` relleno, sin versión); borrador válido | review, versión `n+1` con `basedOn` (última versión si existe), `violations = checkDraft(...)` |
| drafting (bloqueada) | `produce` | — | `blocked` |
| drafting (bloqueada) | `retry` | `gate.allowed` (si no → ok con `blocked` actualizado) | drafting, `blocked: null` |
| drafting (no bloqueada) | `retry` | — | `not_blocked` |
| review | `approve` | sin violaciones en la última versión o `confirmViolations` | approved, `approvedVersion = n` |
| review | `request_changes` | feedback 1–1000; versiones < 20; `gate.allowed` | drafting, feedback `changes_requested` (version n) |
| review | `handoff` | agente del catálogo; ≠ actual; libre; versiones < 20; nota ≤ 1000; `gate.allowed` | drafting, `assigneeId = to`, handoff registrado |
| review | `reject` | motivo ≤ 1000 | rejected, feedback `rejected` (version n) |
| approved | `schedule` | fecha válida ≥ `today`; hora `HH:MM` válida o null | scheduled, `schedule` |
| scheduled | `schedule` | ídem | scheduled (cambia fecha; no registra transición) |
| scheduled | `unschedule` | — | approved, `schedule: null` |
| approved, scheduled | `publish` | url null o http(s) absoluta ≤ 2048 | published, `published: { at: now, url }`, `schedule` se conserva en history |
| cualquier otro par | cualquiera | — | `invalid_transition` |

Notas:
- `produce` con `gate.allowed === false` **no** es un rechazo: devuelve la tarea bloqueada (FR-018) para
  que el servidor la guarde. Los demás comandos con gate rechazan con `generation_blocked`.
- Al pasar a drafting (assign, request_changes, handoff) `blocked` vuelve a `null`.
- `rejected` y `published` son finales (FR-009): todo comando → `invalid_transition`.
- Idea ↔ brief no son comandos: las hace `editTask` (FR-003).
- `delete` no es comando del dominio: el servidor borra salvo en drafting (`canDelete(task)` en
  `board.ts`).

Toda transición que añade datos (produce, request_changes, handoff, reject, publish) se rechaza con
`task_too_large` si `taskByteSize` del resultado supera `TASK_MAX_BYTES`.

Clases de rechazo que los tests DEBEN cubrir: cada estado × cada comando no listado
(`invalid_transition`, 8 × 10 combinaciones), cada guarda de la tabla por separado, los finales, el
bloqueo (produce/retry con y sin bloqueo), el límite de 20 versiones, la fecha de hoy (válida) y ayer
(no), confirmación de violaciones.

```ts
function availableMoves(task: ContentTask): readonly TaskStatus[]
// Estados destino alcanzables por una acción del usuario (para "Mover a…" y el arrastre, FR-031–032):
// brief → [drafting]; review → [approved, drafting, rejected]; approved → [scheduled, published];
// scheduled → [approved, published]; idea, drafting, published, rejected → [].
```

## Formato de salida

```ts
type FormatResult = { ok: true; text: string } | { ok: false; rejection: Rejection }  // not_approved
function formatForClipboard(task: ContentTask): FormatResult
function formatMarkdown(task: ContentTask): FormatResult
function formatPlainText(task: ContentTask): FormatResult
function exportFileName(task: ContentTask, today: string, ext: 'md' | 'txt'): string
// ai-hq-<red>-<formato>-<slug>-AAAA-MM-DD.<ext>; slug = slugifyTitle(title): minúsculas, sin
// acentos (NFD), [a-z0-9] y '-', guiones colapsados, ≤ 40, 'tarea' si queda vacío.
```

Todos exigen `status ∈ {approved, scheduled, published}` y usan `outputs[approvedVersion - 1]`
(si no, `not_approved`). Contenido por `kind`:
- `text`: texto, línea en blanco, hashtags separados por espacios.
- `thread`: posts numerados `1/n`, separados por línea en blanco; hashtags al final del último.
- `video`: (título si YouTube), Hook, Partes numeradas, CTA, duración y ratio, Caption, hashtags.
- `carousel`: Slide i: título y cuerpo; ratio; Caption; hashtags.
`formatMarkdown` añade cabecera `# <título>` y una lista con red, formato, pilar y versión;
`formatPlainText` lo mismo sin marcas.

## Tablero

```ts
function sortCards(tasks: readonly ContentTask[]): ContentTask[]
// prioridad (high, med, low), dueDate asc (null al final), createdAt asc, id asc.
function isOverdue(task: ContentTask, today: string): boolean   // dueDate < today y no final
function busyAgentIds(tasks: readonly ContentTask[]): string[]  // assigneeId de las tareas en drafting
function canDelete(task: ContentTask): boolean                  // status !== 'drafting'
```
