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

### Normalización (`normalizeBrandKit`, después de validar)

- Recorta todos los textos (incluidos elementos de listas, `url` y `label`).
- Descarta de las listas los elementos vacíos tras recortar (en links, los de `url` vacía y `label`
  vacía; un link con `label` y sin `url` se conserva para que la validación lo marque).
- Handle: tras recortar, si no está vacío y empieza por exactamente un `@`, se deja; si no empieza por
  `@`, se antepone uno. `@@marca` **no** se corrige (la validación lo rechaza).
- No reordena, no deduplica y no cambia mayúsculas: la validación señala los repetidos.
- Solo se aplica a kits sin errores; el resultado es la **forma canónica** que se guarda:
  `normalizeBrandKit(k)` deepEquals `k` para todo kit canónico.

### Validación (`validateBrandKit`, FR-004–FR-011, FR-022)

Recibe el kit **sin normalizar** y devuelve **todos** los errores como `BrandKitIssue[]` (lista vacía =
válido), con `path` relativos al kit recibido (índices originales, elementos vacíos ignorados). Los
errores salen en el orden del formulario y, dentro de un mismo campo, en el orden de la tabla. Un kit
válido puede estar incompleto. Longitudes en unidades UTF-16 (`String.length`) tras recortar.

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
| Repetido (texto: sin mayúsculas ni espacios extremos; links: clave de URL; idiomas y formatos: id) — el error va en el **segundo** y siguientes | `duplicate` | `['pillars', 1]` |
| URL que no cumple `^(https?)://([^/?#\s@]+)([/?#]\S*)?$` (esquema sin distinguir mayúsculas), con host de etiquetas `[A-Za-z0-9-]` separadas por `.` y al menos un `.`, o `localhost`, y puerto opcional `:1–65535` | `invalid_url` | `ejemplo.com`, `ftp://x.com`, `https://ejemplo .com` |
| Handle no vacío fuera de `^@[A-Za-z0-9_.]{1,N}$` (LinkedIn añade `-`; X sin `.`), con `@@`, o sin letra ni dígito | `invalid_handle` | `@mi marca`, `@.`, `@@marca` |
| Frecuencia presente no entera o fuera de 1–21 | `invalid_frequency` | `0`, `2.5`, `22` |
| Formato que no es de esa red | `format_not_in_network` | `thread` en Instagram |
| Idioma u objetivo fuera de catálogo | `unknown_language` / `unknown_objective` | `'ru'` |
| Cualquier texto que contiene `ZERO_INVENTION_RULE` literal | `contains_zero_invention_rule` | ejemplo "no" con la regla pegada |

Clave de URL para duplicados (sin la clase `URL`, que el dominio no tipa): el texto recortado con
**solo** el esquema y el host (sin puerto ni ruta) en minúsculas; puerto, ruta, consulta, `%` y
fragmento se comparan tal cual (`https://ejemplo.com:443/a` ≠ `https://ejemplo.com/a`).

Se valida también lo de las redes **inactivas** (Edge Cases: "también en redes desactivadas").
Los mensajes están en español y nombran el campo ("Pilar 3: repetido").

### Advertencias (`bannedWordWarnings`, no bloquean)

Para cada palabra prohibida que aparece como palabra o frase completa en un pilar, CTA o ejemplo
"sí": `{ path, word }`, una por término y campo, en el orden del formulario y de la lista de palabras.
Coincidencia: el término recortado, escapado para regex, entre `(?<![\p{L}\p{N}_])` y
`(?![\p{L}\p{N}_])` con flags `iu` (`gratis` coincide en "Pruébalo GRATIS." pero no en "gratisimo";
`C++` se busca literal). Los ejemplos "no" no se revisan.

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

Se evalúa sobre **cualquier** kit (también el borrador sin normalizar, FR-017): un campo cuenta como
presente si tras recortar no está vacío **y** no tiene errores de validación en su path. Una lista
cuenta como presente si no tiene error en su propio path (p. ej. `too_many` en `['pillars']`) y al menos
uno de sus elementos no vacíos no tiene error (`pillars: ['Marca', ' marca ']` cuenta: el primero es
válido, aunque el duplicado impida guardar); así un obligatorio inválido cuenta como ausente para su marca o su red, y cada red
conserva su estado independientemente de las demás. `missingLabels(c)` traduce a los textos de la UI:
"Nicho", "Voz y tono: ejemplos «no»", "Instagram: formatos preferidos", "Activa al menos una red".

## Contexto del agente

```ts
type GenerationBlock =
  | { readonly reason: 'brand_incomplete'; readonly network: NetworkId; readonly completeness: Completeness }
  | { readonly reason: 'network_unavailable'; readonly network: NetworkId; readonly completeness: Completeness }

type GenerationCheck = { readonly allowed: true } | ({ readonly allowed: false } & GenerationBlock)

type AgentContextResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly completeness: Completeness }
```

- `buildBrandBlock(kit)`: texto determinista y delimitado (research R11). Precondición: kit canónico
  y completo.
- `buildAgentContext(kit, systemPrompt)`: regla + bloque + `cleanSystemPrompt(systemPrompt)`, o el
  bloqueo si `!complete`.
- `canGenerate(kit, network)` (ambos motivos llevan la red pedida, para que `generationMissing` sepa
  qué red describir): `brand_incomplete` si falta marca (prioritario); `network_unavailable` si
  la red no está `ready`; si no, `allowed: true`. `generationMissing(check)` da las faltas que devuelve
  el servidor: las de la marca y después las de la red pedida ("TikTok: formatos preferidos" o
  "TikTok: red desactivada"), en ese orden, aunque el motivo sea `brand_incomplete`.

## Persistencia (servidor)

Tabla SQLite `brand_kit` (Drizzle, `apps/server/src/db/schema.ts`):

| Columna | Tipo | Notas |
|---|---|---|
| `id` | INTEGER PRIMARY KEY | siempre `1` (`CHECK (id = 1)`) |
| `data` | TEXT NOT NULL | JSON del `BrandKit` normalizado y válido |
| `updated_at` | TEXT NOT NULL | ISO 8601 del reloj inyectado |

- Sin fila → estado `missing`. La lectura usa un validador **de persistencia** distinto del de
  entrada: `data` debe parsear, cumplir la forma, no tener errores de dominio **y** ser canónico
  (`normalizeBrandKit(x)` deepEquals `x`), y `updated_at` debe ser una fecha ISO; si no, `invalid` con
  sus errores (FR-025; p. ej. una fila con un handle sin `@` es `invalid` con un error `not_canonical`
  de `path []`, no se normaliza en silencio; JSON ilegible → `invalid_json`, fecha no ISO →
  `invalid_date`).
  Se guarda solo lo que pasa validación (FR-024, FR-026).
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

Borrador del formulario: estado local del diálogo (`BrandKit` sin normalizar, salvo la frecuencia, que
el campo numérico guarda como texto: `''` → `null`, cualquier otro texto → `Number(texto)`, de modo que
`2.5` llega y se rechaza), con `dirty` cuando difiere del guardado. En `invalid`, "Corregir brand kit"
abre un borrador vacío (la respuesta no trae el kit) y ofrece importar un JSON válido. Store Zustand:
`brandKitOpen: boolean`, `contextAgentId: string | null`, `isModalOpen()`.

## Sobre de exportación (FR-027–FR-029)

```ts
interface AiHqExport {
  readonly format: 'ai-hq-export'
  readonly version: 1
  readonly exportedAt: string           // ISO 8601
  readonly sections: { readonly brandKit: BrandKit }    // obligatoria en la versión 1
}
```

- Export: `sections.brandKit` = kit guardado, o `EMPTY_BRAND_KIT` si no hay (`missing`); con estado
  `invalid` el export se rechaza (409) porque no hay un kit válido que exportar.
- Import: JSON ≤ 1 MB; objeto estricto (sin claves desconocidas en sobre, secciones ni brand kit);
  `version` conocida; `exportedAt` texto ISO 8601; `sections.brandKit` presente (en versiones futuras
  las secciones podrán ser opcionales, con al menos una); el brand kit se valida y después se
  normaliza; si todo es válido, sustitución atómica de las secciones presentes. La ida y vuelta de un
  kit canónico es idéntica (`deepEqual`). La función compartida `parseExportFile(text)` de `shared`
  hace todo esto y la usan **los dos lados sobre el mismo texto**: la web, antes de pedir
  confirmación (un archivo inválido no llega a la confirmación); el servidor, antes de escribir.
