# Data Model: 003-brand-kit

Tipos del dominio (`packages/domain/src/brand/types.ts`), su persistencia y el sobre de exportación.
Las reglas citan la [spec](./spec.md). La API de funciones está en
[contracts/domain-api.md](./contracts/domain-api.md).

## Identificadores y catálogos (`brand/catalog.ts`)

```ts
type NetworkId = 'instagram' | 'tiktok' | 'youtube' | 'linkedin' | 'x'            // FR-011, IDs de la 004
type ContentFormat = 'reel' | 'carousel' | 'story' | 'post' | 'short' | 'video' | 'thread'
type LanguageId = 'es' | 'en' | 'pt' | 'fr' | 'de' | 'it'                          // FR-002
type Objective = 'reach' | 'community' | 'traffic' | 'leads' | 'sales' | 'authority' // FR-009

const NETWORKS: readonly { id: NetworkId; name: string; handleMax: number }[]
// orden fijo: instagram (30), tiktok (24), youtube (30), linkedin (100), x (15)
const NETWORK_FORMATS: Readonly<Record<NetworkId, readonly ContentFormat[]>>
// instagram: reel, carousel, story, post · tiktok: short, carousel · youtube: video, short, post
// linkedin: post, carousel, video · x: post, thread, video
const FORMAT_LABELS: Readonly<Record<ContentFormat, string>>  // Reel, Carrusel, Story, Post, Short, Video, Hilo
const LANGUAGES: readonly { id: LanguageId; name: string }[]  // Español, Inglés, Portugués, Francés, Alemán, Italiano
const OBJECTIVES: readonly { id: Objective; name: string }[]  // Alcance, Comunidad, Tráfico, Leads, Ventas, Autoridad
const BRAND_LIMITS  // tabla de FR-006 (longitudes por elemento y nº máximo por lista)
```

Los colores de red (FR-012) son de presentación y viven en `apps/web/src/render/palette.ts`
(`NETWORK_COLORS`), distintos de la paleta de agentes.

## BrandKit

Documento único por instalación. Siempre tiene todos los campos; "vacío = ausente" (research R2).

```ts
interface Link { readonly url: string; readonly label: string }          // label '' = sin etiqueta

interface VoiceAndTone {
  readonly description: string
  readonly doExamples: readonly string[]     // ejemplos "sí"
  readonly dontExamples: readonly string[]   // ejemplos "no"
}

interface NetworkProfile {
  readonly active: boolean
  readonly handle: string                    // '' o '@…' normalizado (FR-010)
  readonly objective: Objective | null
  readonly frequency: number | null          // publicaciones por semana, entero 1–21 (FR-011a)
  readonly formats: readonly ContentFormat[] // subconjunto de NETWORK_FORMATS[red], sin repetir
}

interface BrandKit {
  readonly niche: string
  readonly audience: string
  readonly voice: VoiceAndTone
  readonly pillars: readonly string[]
  readonly ctas: readonly string[]
  readonly bannedWords: readonly string[]
  readonly links: readonly Link[]
  readonly languages: readonly LanguageId[]  // el primero es el principal (FR-002)
  readonly networks: Readonly<Record<NetworkId, NetworkProfile>>   // las 5 siempre presentes
}

const EMPTY_BRAND_KIT: BrandKit   // todo vacío, 5 redes inactivas
```

### Normalización (`normalizeBrandKit`, antes de validar)

- Recorta todos los textos (incluidos elementos de listas, `url` y `label`).
- Descarta de las listas los elementos vacíos tras recortar (en links, los de `url` vacía y `label`
  vacía; un link con `label` y sin `url` se conserva para que la validación lo marque).
- Handle: tras recortar, si no está vacío y empieza por exactamente un `@`, se deja; si no empieza por
  `@`, se antepone uno. `@@marca` **no** se corrige (la validación lo rechaza).
- No reordena, no deduplica y no cambia mayúsculas: la validación señala los repetidos.

### Validación (`validateBrandKit`, FR-004–FR-011, FR-022)

Devuelve **todos** los errores como `BrandKitIssue[]` (lista vacía = válido). Un kit válido puede estar
incompleto.

```ts
type IssuePath = readonly (string | number)[]   // p. ej. ['pillars', 2], ['networks', 'x', 'handle']
type IssueCode =
  | 'too_long' | 'too_many' | 'duplicate' | 'invalid_url' | 'invalid_handle'
  | 'invalid_frequency' | 'format_not_in_network' | 'unknown_language' | 'unknown_objective'
  | 'contains_zero_invention_rule'
interface BrandKitIssue { readonly path: IssuePath; readonly code: IssueCode; readonly message: string }
```

| Regla | Código | Ejemplo |
|---|---|---|
| Longitud por elemento > máximo de FR-006 | `too_long` | nicho de 121 caracteres |
| Nº de elementos > máximo | `too_many` | 9 pilares |
| Repetido (texto: sin mayúsculas ni espacios extremos; links: URL con esquema y dominio en minúsculas; idiomas y formatos: id) — el error va en el **segundo** y siguientes | `duplicate` | `['pillars', 1]` |
| URL no absoluta `http(s)` con dominio | `invalid_url` | `ejemplo.com`, `ftp://x.com` |
| Handle no vacío fuera de `^@[A-Za-z0-9_.]{1,N}$` (LinkedIn añade `-`; X sin `.`), con `@@`, o sin letra ni dígito | `invalid_handle` | `@mi marca`, `@.`, `@@marca` |
| Frecuencia presente no entera o fuera de 1–21 | `invalid_frequency` | `0`, `2.5`, `22` |
| Formato que no es de esa red | `format_not_in_network` | `thread` en Instagram |
| Idioma u objetivo fuera de catálogo | `unknown_language` / `unknown_objective` | `'ru'` |
| Cualquier texto que contiene `ZERO_INVENTION_RULE` literal | `contains_zero_invention_rule` | ejemplo "no" con la regla pegada |

Se valida también lo de las redes **inactivas** (Edge Cases: "también en redes desactivadas").
Los mensajes están en español y nombran el campo ("Pilar 3: repetido").

### Advertencias (`bannedWordWarnings`, no bloquean)

Para cada palabra prohibida que aparece como palabra o frase completa (límites de palabra Unicode, sin
distinguir mayúsculas) en un pilar, CTA o ejemplo "sí": `{ path, word }`. Los ejemplos "no" no se
revisan.

## Completitud (`evaluateCompleteness`, FR-013–FR-014)

```ts
type MissingField =
  | 'niche' | 'audience' | 'voice.description' | 'voice.doExamples' | 'voice.dontExamples'
  | 'pillars' | 'ctas' | 'languages'
type MissingNetworkField = 'handle' | 'objective' | 'frequency' | 'formats'
type NetworkStatus =
  | { readonly status: 'inactive' }
  | { readonly status: 'ready' }
  | { readonly status: 'unavailable'; readonly missing: readonly MissingNetworkField[] }

interface Completeness {
  readonly brandComplete: boolean
  readonly missingBrand: readonly MissingField[]               // en el orden del formulario
  readonly networks: Readonly<Record<NetworkId, NetworkStatus>>
  readonly readyNetworks: readonly NetworkId[]                 // en el orden de NETWORKS
  readonly complete: boolean            // brandComplete && readyNetworks.length > 0 (FR-013a)
}
```

Se evalúa sobre un kit **ya normalizado y válido**. `missingLabels(c)` traduce a los textos de la UI:
"Nicho", "Voz y tono: ejemplos «no»", "Instagram: formatos preferidos", "Activa al menos una red".

## Contexto del agente

```ts
type GenerationBlock =
  | { readonly reason: 'brand_incomplete'; readonly completeness: Completeness }
  | { readonly reason: 'network_unavailable'; readonly network: NetworkId; readonly completeness: Completeness }

type GenerationCheck = { readonly allowed: true } | ({ readonly allowed: false } & GenerationBlock)

type AgentContextResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly completeness: Completeness }
```

- `buildBrandBlock(kit)`: texto determinista (research R11). Precondición: kit completo.
- `buildAgentContext(kit, systemPrompt)`: regla + bloque + `cleanSystemPrompt(systemPrompt)`, o el
  bloqueo si `!complete`.
- `canGenerate(kit, network)`: `brand_incomplete` si falta marca; `network_unavailable` si la red no
  está `ready`; si no, `allowed: true`.

## Persistencia (servidor)

Tabla SQLite `brand_kit` (Drizzle, `apps/server/src/db/schema.ts`):

| Columna | Tipo | Notas |
|---|---|---|
| `id` | INTEGER PRIMARY KEY | siempre `1` (`CHECK (id = 1)`) |
| `data` | TEXT NOT NULL | JSON del `BrandKit` normalizado y válido |
| `updated_at` | TEXT NOT NULL | ISO 8601 del reloj inyectado |

- Sin fila → estado `missing`. Fila cuyo `data` no parsea o no pasa el esquema/validación → `invalid`
  con sus errores (FR-025). Se guarda solo lo que pasa validación (FR-024, FR-026).
- Migración por `PRAGMA user_version` (0 → 1 crea la tabla).

## Estado del brand kit en la web (FR-015)

| Estado UI | Origen |
|---|---|
| `loading` | consulta `['brand-kit']` pendiente |
| `read_error` | consulta en error (red, 5xx o respuesta que no cumple el contrato) |
| `missing` | `GET` → `{ state: 'missing' }` |
| `invalid` | `GET` → `{ state: 'invalid', issues }` |
| `incomplete` | `GET` → `{ state: 'stored', completeness.complete: false }` |
| `complete` | `GET` → `{ state: 'stored', completeness.complete: true }` |

Borrador del formulario: estado local del diálogo (`BrandKit` sin normalizar), con `dirty` cuando
difiere del guardado. Store Zustand: `brandKitOpen: boolean`, `contextAgentId: string | null`.

## Sobre de exportación (FR-027–FR-029)

```ts
interface AiHqExport {
  readonly format: 'ai-hq-export'
  readonly version: 1
  readonly exportedAt: string           // ISO 8601
  readonly sections: { readonly brandKit?: BrandKit }   // ≥ 1 sección conocida al importar
}
```

- Export: `sections.brandKit` = kit guardado, o `EMPTY_BRAND_KIT` si no hay (`missing`); con estado
  `invalid` el export se rechaza (409) porque no hay un kit válido que exportar.
- Import: JSON ≤ 1 MB; objeto estricto (sin claves desconocidas en sobre, secciones ni brand kit);
  `version` conocida; `brandKit` se normaliza y valida; si todo es válido, sustitución atómica de las
  secciones presentes. La ida y vuelta de un kit normalizado es idéntica (`deepEqual`).
