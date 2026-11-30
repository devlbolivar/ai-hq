# Data Model: 004-content-pipeline

Tipos del dominio (`packages/domain/src/content/types.ts`). Reutiliza de la 003 `NetworkId`,
`ContentFormat`, `NETWORK_FORMATS`, `FORMAT_LABELS` y de la 002 los ids de agente del catálogo
(`marketingTeam` de `packages/domain/src/agents/seed.ts`). Todos los textos se guardan recortados; longitudes en **grafemas** (research R8) para
el contenido de los borradores y en unidades UTF-16 (`String.length`, como la 003) para los campos de
la tarea.

## ContentTask

```ts
type TaskStatus =
  'idea' | 'brief' | 'drafting' | 'review' | 'approved' | 'scheduled' | 'published' | 'rejected';
type Priority = 'low' | 'med' | 'high';

interface ContentTask {
  readonly id: string;                    // UUID v4 del servidor
  readonly title: string;                 // 1–120
  readonly brief: string;                 // 0–2000; ≥ 1 desde 'brief'
  readonly platform: NetworkId;
  readonly format: ContentFormat;         // ∈ NETWORK_FORMATS[platform]
  readonly pillar: string;                // '' = sin pilar; copia del nombre (1–60, límite de la 003)
  readonly priority: Priority;            // 'med' por defecto
  readonly status: TaskStatus;
  readonly assigneeId: string | null;     // id del catálogo de agentes
  readonly blocked: Blocked | null;       // solo en 'drafting' (FR-018)
  readonly outputs: readonly DraftVersion[];   // 0–20, version = índice + 1
  readonly approvedVersion: number | null;     // solo en approved/scheduled/published
  readonly feedback: readonly Feedback[];
  readonly handoffs: readonly Handoff[];
  readonly dueDate: string | null;        // 'YYYY-MM-DD'
  readonly tags: readonly string[];       // 0–10, 1–30 c/u, únicas sin distinguir mayúsculas
  readonly schedule: { readonly date: string; readonly time: string | null } | null;  // 'HH:MM'
  readonly published: { readonly at: string; readonly url: string | null } | null;
  readonly history: readonly Transition[];     // una entrada por cambio de estado
  readonly createdAt: string;             // ISO 8601 UTC
  readonly updatedAt: string;
}

interface Blocked {
  readonly reason:
    'brand_incomplete' | 'network_unavailable' | 'brand_kit_missing' | 'brand_kit_invalid' | 'imported';
  readonly missing: readonly string[];    // de generationMissing (003); [] si 'imported' (FR-041)
  readonly at: string;
}
interface Feedback {
  readonly id: string;
  readonly kind: 'changes_requested' | 'rejected';
  readonly text: string;                  // 1–1000 (changes_requested), 0–1000 (rejected)
  readonly version: number;               // versión revisada
  readonly at: string;
}
interface Handoff {
  readonly id: string;
  readonly fromAgentId: string;
  readonly toAgentId: string;
  readonly note: string;                  // 0–1000
  readonly fromVersion: number;
  readonly at: string;
}
interface Transition {
  readonly from: TaskStatus | null;       // null = creación
  readonly to: TaskStatus;
  readonly at: string;
}
```

**Invariantes** (las comprueba `validateStoredTask`, también al importar):
- `format ∈ NETWORK_FORMATS[platform]`; `status ∈ {idea}` ⇔ falta brief o pilar, salvo estados ≥ drafting.
- `assigneeId !== null` en `drafting` y `review`; `blocked !== null` solo en `drafting`.
- `outputs.length ≥ 1` en `review`, `approved`, `scheduled`, `published`; `approvedVersion` = número de
  una versión existente en esos tres últimos; `null` en el resto.
- `schedule !== null` ⇔ `status === 'scheduled'`; `published !== null` ⇔ `status === 'published'`.
- `feedback[].version` y `handoffs[].fromVersion` ≤ `outputs.length`; `history` no vacío, con
  `history.at(-1).to === status`.
- `history` es una secuencia legal: la primera entrada tiene `from: null` y `to ∈ {idea, brief}`, cada
  `from` es el `to` anterior y cada par está en la tabla de FR-007 (o idea ↔ brief por edición).
- `outputs[i].version === i + 1`; `basedOn` null o < `version`; `violations` con forma válida (no se
  recalculan: son el resultado de las reglas vigentes al producirla, que pueden cambiar en versiones
  posteriores).
- Entre tareas (lo comprueban el servicio y el import, no `validateStoredTask`): como máximo una tarea
  en `drafting` por agente (FR-012).
- En `rejected`, `outputs` puede estar vacío solo si nunca llegó a revisión (no ocurre: solo se rechaza
  desde `review`).

## DraftVersion y DraftOutput

```ts
interface DraftVersion {
  readonly version: number;               // 1..20
  readonly agentId: string;
  readonly source: 'simulated';           // la 005 añadirá 'llm'
  readonly basedOn: number | null;        // versión de partida (reescritura o handoff)
  readonly content: DraftOutput;
  readonly notes: readonly string[];      // notas visibles del borrador simulado (no se publican ni se
                                          // validan con las reglas de red); [] en la 005
  readonly violations: readonly Violation[];   // resultado de checkDraft al producirla
  readonly createdAt: string;
}

type DraftOutput =
  | { readonly kind: 'text'; readonly text: string; readonly hashtags: readonly string[];
      readonly aspectRatio: AspectRatio | null }   // ratio del medio (Instagram Post); null = sin medio
  | { readonly kind: 'thread'; readonly posts: readonly string[]; readonly hashtags: readonly string[] }
  | { readonly kind: 'video'; readonly title: string; readonly hook: string;
      readonly beats: readonly string[]; readonly cta: string; readonly durationSec: number;
      readonly aspectRatio: AspectRatio; readonly caption: string; readonly hashtags: readonly string[] }
  | { readonly kind: 'carousel'; readonly slides: readonly { readonly title: string; readonly body: string }[];
      readonly aspectRatio: AspectRatio; readonly caption: string; readonly hashtags: readonly string[] };

type AspectRatio = '9:16' | '4:5' | '1:1' | '16:9';
```

Qué `kind` corresponde a cada formato (`DRAFT_KIND`): `post` → `text` (en YouTube "post" = publicación
de comunidad); `thread` → `thread`; `reel`, `short`, `video`, `story` → `video`; `carousel` →
`carousel`. En `video`, `title` solo se usa en YouTube (`''` en el resto); en `text`, YouTube no tiene
título.

**Notas del borrador simulado** (`notes`, FR-015): `buildProvisionalDraft` devuelve `{ content, notes }`.
`notes` lleva, en este orden, `"[Borrador simulado de <agente>]"`, `"Parte de la versión <n> de
<agente>: <primera línea>"` si la ronda viene de un handoff (y `"Nota: <nota>"` si no está vacía), y
`"Cambios aplicados: <feedback>"` con el feedback **de la versión revisada** literal, seguido de
`"Cambios anteriores mantenidos: <k>"` si hubo k > 0 rondas de feedback antes. Así cada feedback
queda visible como cambio aplicado en la versión que lo atiende (el historial muestra todos) y el
tamaño de cada versión está acotado. Las notas se muestran en la revisión y en la vista previa, pero
no se copian, no se exportan ni cuentan para las reglas de red.

### Validez estructural (`validateDraftOutput`, errores → el borrador no se guarda)

| Campo | Límite estructural (grafemas) |
|---|---|
| `text`, `caption` | 0–6000 (`text` ≥ 1) |
| cada post de `posts` | 1–1000; 1–50 posts |
| `title` | 0–200 |
| `hook`, `cta` | 1–300 |
| cada `beat` | 1–500; 1–20 beats |
| cada slide | `title` 0–120, `body` 0–600; 1–400 slides (por encima del máximo de LinkedIn, 300) |
| `hashtags` | 0–80, cada uno `#` + 1–100 caracteres de palabra |
| `durationSec` | entero 1–86 400 (por encima de todo máximo de red, para que un incumplimiento llegue a revisión, FR-021) |
| total del contenido | ≤ 12 000 grafemas y ≤ `DRAFT_MAX_BYTES` = 49 152 bytes del JSON compacto UTF-8 |
| `notes` | 0–6 notas de 1–1200 grafemas; ≤ 12 288 bytes en total |

Son límites de **forma** (acotan el tamaño y protegen la interfaz); los límites de **red** son
`Violation`s que no impiden guardar (FR-021). El texto que miden las reglas de red es el de cada campo
**tal como se publica** (research R8): el campo que lleva los hashtags (`text`, `caption`, la
descripción de YouTube o el último post del hilo) se mide con la lista `hashtags` añadida tras una
línea en blanco, igual que la copia (`publishedFields` en `text.ts`, compartida por `checkDraft` y los
formateadores).

## Reglas por plataforma

```ts
interface PlatformRule {
  readonly textMax?: { readonly field: 'text' | 'caption' | 'post' | 'title' | 'description'; readonly max: number }[];
  readonly hashtagsMax?: number;          // ausente = la red no fija tope
  readonly durationMaxSec?: number;
  readonly slides?: { readonly min: number; readonly max: number };
  readonly posts?: { readonly min: number; readonly max: number };
  readonly aspectRatios?: readonly AspectRatio[];
}
const PLATFORM_RULES: Readonly<Record<NetworkId, Partial<Record<ContentFormat, PlatformRule>>>>;

interface Violation {
  readonly rule: 'text_length' | 'hashtags' | 'duration' | 'slides' | 'posts' | 'aspect_ratio';
  readonly field: string;                 // p. ej. 'caption', 'posts.3', 'description'
  readonly actual: number | string;
  readonly limit: number | string;        // máximo, "min–max" o ratios permitidos
  readonly message: string;               // español
}
```

En YouTube el campo `description` es el `caption` del borrador. Los valores de la tabla y sus fuentes
están en [Reglas: valores y fuentes](#reglas-valores-y-fuentes).

### Reglas: valores y fuentes

Verificación cruzada del 2026-11-28 (propuesta de Codex con fuentes oficiales + búsqueda propia).
**Estado: aprobada por el usuario el 2026-11-28 y llevada a FR-019**; ⚠ marca lo que cambió respecto a
la tabla de clarify (valor anterior entre paréntesis). "—" = sin regla (la red no fija un tope
oficial confirmado). Los rangos oficiales de ratio se traducen al conjunto discreto `AspectRatio`
(9:16 = 0,5625; 4:5 = 0,8; 1:1; 16:9 = 1,78).

| Red · formato | Texto (grafemas) | Hashtags | Duración | Slides / posts | Ratios | Fuente |
|---|---|---|---|---|---|---|
| Instagram · Reel | caption ≤ 2200 | ⚠ ≤ 5 (30) | ⚠ ≤ 1200 s (180) | — | ⚠ 9:16, 4:5, 1:1, 16:9 — rango 9:16–1,91:1 (9:16) | [hashtags](https://help.instagram.com/351460621611097), [anuncio](https://www.threads.com/@creators/post/DSalXGPCWM4), [duración](https://help.instagram.com/2720958398006062), [ratio](https://help.instagram.com/1038071743007909) |
| Instagram · Carrusel | caption ≤ 2200 | ⚠ ≤ 5 (30) | — | 2–20 | ⚠ 4:5, 1:1, 16:9 — rango 3:4–1,91:1 (4:5, 1:1) | [fotos](https://help.instagram.com/1631821640426723), [carrusel](https://www.facebook.com/business/learn/lessons/make-ig-posts) |
| Instagram · Story | ⚠ — (2200, sin fuente) | ⚠ — (10, sin fuente) | ≤ 60 s | — | ⚠ — (9:16 es recomendación) | [stories](https://en-gb.facebook.com/business/learn/lessons/instagram-stories) |
| Instagram · Post | caption ≤ 2200 | ⚠ ≤ 5 (30) | — | — | ⚠ 4:5, 1:1, 16:9 (4:5, 1:1) | [fotos](https://help.instagram.com/1631821640426723) |
| TikTok · Short | caption ≤ 4000 (app; la API fija 2200) | — | ⚠ ≤ 3600 s subiendo un archivo (600) | — | ⚠ — (9:16 es recomendación) | [cámara](https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools), [API](https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post) |
| TikTok · Carrusel | descripción ≤ 4000 | — | — | 2–35 | ⚠ — (9:16) | [publicar](https://support.tiktok.com/en/using-tiktok/creating-videos/making-a-post), [fotos](https://developers.tiktok.com/docs/en/content-posting-api-reference-photo-post) |
| YouTube · Video | título ≤ 100, descripción ≤ 5000 | ⚠ ≤ 60 entre título y descripción (15) | ⚠ ≤ 43 200 s (cuenta verificada) (—) | — | ⚠ — (16:9) | [subida](https://support.google.com/youtube/answer/57407), [hashtags](https://support.google.com/youtube/answer/6390658), [duración](https://support.google.com/youtube/answer/71673) |
| YouTube · Short | título ≤ 100, descripción ≤ 5000 | ⚠ ≤ 60 (15) | ≤ 180 s | — | ⚠ 9:16, 4:5, 1:1 — cuadrado o vertical (9:16) | [Shorts](https://support.google.com/youtube/answer/15424877) |
| YouTube · Post | ⚠ — (5000, sin fuente) | ⚠ — (15) | — | — | — | [comunidad](https://support.google.com/youtube/answer/7124474) |
| LinkedIn · Post | ≤ 3000 | — | — | — | — | [longitud](https://www.linkedin.com/help/linkedin/answer/a522483) |
| LinkedIn · Carrusel | ≤ 3000 | — | — | 2–300 (mínimo 2 de producto) | ⚠ — (4:5, 1:1) | [documentos](https://www.linkedin.com/help/linkedin/answer/a519831), [páginas](https://www.linkedin.com/help/linkedin/answer/a564111) |
| LinkedIn · Video | ≤ 3000 | — | ⚠ ≤ 900 s (600) | — | ⚠ todos — rango 1:2,4–2,4:1 (16:9, 1:1, 9:16) | [video](https://www.linkedin.com/help/linkedin/answer/a7494039) |
| X · Post | ≤ 280 | — | — | — | — | [conteo](https://docs.x.com/fundamentals/counting-characters) |
| X · Hilo | ≤ 280 por post | — | — | 2–25 posts (25 es tope de producto; X no publica un máximo) | — | [hilos](https://help.x.com/en/using-x/create-a-thread) |
| X · Video | ≤ 280 | — | ≤ 140 s | — | ⚠ todos — rango 1:2,39–2,39:1 (16:9, 1:1) | [video](https://help.x.com/en/using-x/x-videos) |

Notas: "todos" en la columna de ratios significa que los cuatro valores de `AspectRatio` caben en el
rango oficial, así que no hay regla (`aspectRatios` ausente), igual que "—" en FR-019. Ratio por defecto
del generador cuando la red no fija regla: `9:16` en reel, short y story; `16:9` en video; `1:1` en
carrusel; `null` en `text` (Instagram Post usa el primero permitido, `4:5`). La regla de ratio solo se
comprueba si el borrador tiene un ratio no nulo.
X cuenta con pesos (URL = 23, emojis y CJK = 2) y la v1 cuenta grafemas (FR-022 aprobado); la
diferencia se indica en la revisión de piezas de X. Los límites de Instagram son los de la app (la API
de Meta sigue documentando 30 hashtags), porque la publicación es manual.

## Máquina de estados

```ts
type TaskCommand =
  | { type: 'assign'; agentId: string; gate: GateResult; busy: BusyAgents }
  | { type: 'produce'; gate: GateResult; draft: { content: DraftOutput; notes: readonly string[] } | null }
  | { type: 'retry'; gate: GateResult }
  | { type: 'approve'; confirmViolations: boolean }
  | { type: 'request_changes'; feedback: string; gate: GateResult; busy: BusyAgents }
  | { type: 'handoff'; toAgentId: string; note: string; gate: GateResult; busy: BusyAgents }
  | { type: 'reject'; reason: string }
  | { type: 'schedule'; date: string; time: string | null; today: string }
  | { type: 'unschedule' }
  | { type: 'publish'; url: string | null };

// agentId → título de su tarea en drafting (para "<Agente> está ocupado con «<tarea>»", US2-6)
type BusyAgents = Readonly<Record<string, string>>;
type GateResult = { allowed: true } | { allowed: false; reason: Blocked['reason']; missing: readonly string[] };

function applyCommand(task: ContentTask, command: TaskCommand, ctx: { now: string; newId: () => string })
  : { ok: true; task: ContentTask } | { ok: false; rejection: Rejection };
```

Ver la tabla completa de transiciones, guardas y códigos en
[contracts/domain-api.md](./contracts/domain-api.md#máquina-de-estados).

## Tamaños

Los límites de FR-002 no bastan para garantizar FR-040a: solo el feedback válido de una tarea (19 ×
1000 caracteres, hasta 4 bytes cada uno en UTF-8) ocupa ~76 KB, y 200 tareas así ~15 MB. Un grafema
además puede ocupar muchos bytes. Por eso el tamaño se acota **en bytes** del JSON compacto UTF-8 de la
tarea serializada (medido por el dominio con `TextEncoder`, estándar), además de los límites por campo
(aprobado por el usuario el 2026-11-28, FR-002 y FR-040a):

| Concepto | Límite |
|---|---|
| Tarea serializada (todo: datos, versiones, feedback, handoffs, historial) | ≤ `TASK_MAX_BYTES` = 153 600 bytes (150 KiB) |
| Sobre exportado | ≤ 200 × 153 600 + 250 000 (brand kit ≤ ~60 KB con escapes, sobre y separadores) = 30 970 000 bytes |
| `IMPORT_MAX_BYTES` | 33 554 432 bytes (32 MiB) ≥ 30 970 000 ✓ |

Un comando que dejaría la tarea por encima de `TASK_MAX_BYTES` se rechaza con `task_too_large`
("La tarea ha alcanzado su tamaño máximo: apruébala o recházala"), como el límite de versiones. Para que
ninguna tarea se quede atascada (FR-026):

| Regla | Valor |
|---|---|
| `VERSION_RESERVE_BYTES` | 81 920 bytes (80 KiB) ≥ una `DraftVersion` máxima (contenido ≤ 49 152 + notas ≤ 12 288 + incumplimientos y metadatos ≤ 12 288) + bloqueo (≤ 2 048) + transición a revisión + acciones finales (rechazo con motivo de 1000 caracteres, programar, publicar con link de 2048) |
| Entrar en `drafting` (`assign`, `request_changes`, `handoff`) | solo si `taskByteSize(resultado) + VERSION_RESERVE_BYTES ≤ TASK_MAX_BYTES`; si no, `task_too_large` (la UI deshabilita "Pedir cambios" y "Pasar a…" con `canStartRound(task)`) |
| Cualquier otro comando y `editTask` | `taskByteSize(resultado) ≤ TASK_MAX_BYTES` |

Con la reserva, `produce` y las decisiones finales (aprobar, rechazar, programar, publicar) de una ronda
siempre caben; solo bucles extremos de programar/desprogramar (miles) podrían agotar el margen, y
entonces esos comandos se rechazan con `task_too_large` sin dejar la tarea por encima del máximo. Una
tarea importada en `drafting` recibe el bloqueo de FR-041 dentro de esa misma reserva.

Márgenes al importar (endurecimiento T079-04, 2026-11-30): el validador de import exige, además de
`TASK_MAX_BYTES`, el margen que necesitan las acciones que quedan, para que todo lo importado se pueda
terminar. Las filas ya guardadas se siguen leyendo con el máximo original.

| Estado importado | Condición |
|---|---|
| `review` | `taskByteSize(tarea) + 6 191 ≤ TASK_MAX_BYTES` (rechazo con motivo de 1000 unidades UTF-16 a ≤ 6 bytes cada una = 6000, + 119 de feedback, + 68 de historial y estado, + 4 de normalizar `updatedAt`; aprobar cabe en ese margen) |
| `drafting` | `taskByteSize(tarea con blocked: null) + VERSION_RESERVE_BYTES ≤ TASK_MAX_BYTES` (el import sustituye el bloqueo previo por el de FR-041) |
| Resto | `taskByteSize(tarea) ≤ TASK_MAX_BYTES` |

## Persistencia

```sql
-- user_version 2
CREATE TABLE content_tasks (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,            -- ContentTask canónica (JSON)
  revision INTEGER NOT NULL,     -- ≥ 1; sube en cada escritura (research R2)
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX content_tasks_created_at ON content_tasks (created_at);
```

```sql
-- user_version 3 (endurecimiento T079-02, 2026-11-30)
CREATE TABLE content_task_revision_floor (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL      -- máximo histórico de las revisiones borradas
);
CREATE TRIGGER remember_removed_task_revision AFTER DELETE ON content_tasks
BEGIN
  UPDATE content_task_revision_floor SET revision = OLD.revision WHERE revision < OLD.revision;
END;
```

Las revisiones son monótonas y nunca se reutilizan para un id: una tarea creada o importada recibe
`suelo + 1` (el disparador ya ha volcado en el suelo las filas que el import borra, en la misma
transacción) y cada escritura suma 1. Un valor derivado del reloj o del máximo de la tabla no basta:
con el tablero vacío se pierde el máximo y el reloj puede repetirse o retroceder. Las revisiones
borradas antes de la migración no se recuperan. Si la siguiente revisión superase
`Number.MAX_SAFE_INTEGER`, la escritura falla de forma atómica.

En el cable, cada tarea viaja como `{ task: ContentTask, revision: number }`.
