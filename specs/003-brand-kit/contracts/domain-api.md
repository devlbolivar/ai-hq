# Contract: API de `@ai-hq/domain` para el brand kit (feature 003)

Amplía la API de la 001–002, que no cambia. Todo son funciones puras: sin I/O, sin `Date`, sin
`Math.random`, sin dependencias de navegador ni de Node; ninguna muta sus argumentos. Tipos en
[data-model.md](../data-model.md). Todo se reexporta desde `packages/domain/src/index.ts` (lo edita
Claude).

| Archivo | Contenido | Responsable |
|---|---|---|
| `brand/types.ts` | tipos de data-model (`BrandKit`, `NetworkProfile`, `Completeness`, …) | Codex (A) |
| `brand/catalog.ts` | `NETWORKS`, `NETWORK_FORMATS`, `FORMAT_LABELS`, `LANGUAGES`, `OBJECTIVES`, `BRAND_LIMITS`, `EMPTY_BRAND_KIT` | Codex (A) |
| `brand/normalize.ts` | `normalizeBrandKit`, `normalizeHandle` | Codex (A) |
| `brand/validate.ts` | `validateBrandKit`, `bannedWordWarnings` | Codex (A) |
| `brand/completeness.ts` | `evaluateCompleteness`, `missingLabels` | Codex (A) |
| `brand/context.ts` | `buildBrandBlock`, `buildAgentContext`, `canGenerate` | Codex (A) |

## Catálogo

```ts
const NETWORKS: readonly NetworkEntry[]          // 5, orden instagram, tiktok, youtube, linkedin, x
interface NetworkEntry { readonly id: NetworkId; readonly name: string; readonly handleMax: number }
const NETWORK_FORMATS: Readonly<Record<NetworkId, readonly ContentFormat[]>>
const FORMAT_LABELS: Readonly<Record<ContentFormat, string>>
const LANGUAGES: readonly { readonly id: LanguageId; readonly name: string }[]
const OBJECTIVES: readonly { readonly id: Objective; readonly name: string }[]
const BRAND_LIMITS: {
  readonly niche: number; readonly audience: number; readonly voiceDescription: number   // 120, 500, 500
  readonly example: number; readonly examples: number                                    // 280, 10
  readonly pillar: number; readonly pillars: number                                      // 60, 8
  readonly cta: number; readonly ctas: number                                            // 120, 10
  readonly bannedWord: number; readonly bannedWords: number                              // 40, 50
  readonly linkUrl: number; readonly linkLabel: number; readonly links: number           // 2048, 60, 10
  readonly languages: number                                                             // 6
  readonly frequencyMin: number; readonly frequencyMax: number                           // 1, 21
}
const EMPTY_BRAND_KIT: BrandKit
```

## Normalización y validación

```ts
function normalizeHandle(raw: string): string
// '' → ''; 'marca' → '@marca'; '@marca' → '@marca'; '  @marca ' → '@marca'; '@@marca' → '@@marca'

function normalizeBrandKit(kit: BrandKit): BrandKit
// recorta, descarta vacíos de listas, normaliza handles; idempotente:
// normalizeBrandKit(normalizeBrandKit(k)) deepEquals normalizeBrandKit(k)

function validateBrandKit(kit: BrandKit): readonly BrandKitIssue[]
// precondición: kit normalizado. Todos los errores, en el orden del formulario
// (niche, audience, voice.*, pillars, ctas, bannedWords, links, languages, networks en orden NETWORKS).

function bannedWordWarnings(kit: BrandKit): readonly { path: IssuePath; word: string }[]
```

Mensajes de `BrandKitIssue.message` en español, con el campo y el motivo ("Link 2: la dirección debe
empezar por http:// o https://"). Los `path` usan los nombres de propiedad de `BrandKit` e índices desde
0: la web los usa para colocar el error junto al campo.

## Completitud

```ts
function evaluateCompleteness(kit: BrandKit): Completeness
// precondición: kit normalizado y válido. Ver data-model para la forma.

function missingLabels(c: Completeness): readonly string[]
// marca primero (orden del formulario); después, si readyNetworks está vacío: lo que falta a cada red
// 'unavailable' ("TikTok: handle") o, si no hay ninguna activa, "Activa al menos una red".
// Con c.complete === true devuelve [].
```

## Contexto y puerta de generación

```ts
function buildBrandBlock(kit: BrandKit): string
// precondición: evaluateCompleteness(kit).complete. Determinista. Formato:
//   ## Marca (datos del usuario)
//   Nicho: …
//   Audiencia: …
//   Voz y tono: …
//   Ejemplos que SÍ diría la marca:
//   - …
//   Ejemplos que NO diría la marca:
//   - …
//   Pilares de contenido:
//   - …
//   CTAs:
//   - …
//   No uses nunca estas palabras ni expresiones (prevalece sobre CTAs y ejemplos):   ← solo si hay
//   - …
//   Links:                                                                            ← solo si hay
//   - etiqueta: url   (o solo url)
//   Idiomas: Español (principal), Inglés
//   Redes:
//   - Instagram (@handle): objetivo Comunidad; 4 publicaciones por semana; formatos preferidos: Reel, Carrusel
// Solo redes 'ready', en orden NETWORKS. Sin línea final en blanco.

function buildAgentContext(kit: BrandKit, systemPrompt: string): AgentContextResult
// ok: `${ZERO_INVENTION_RULE}\n\n${buildBrandBlock(kit)}\n\n${cleanSystemPrompt(systemPrompt)}`
// !complete: { ok: false, completeness }

function canGenerate(kit: BrandKit, network: NetworkId): GenerationCheck
```

## Propiedades que deben probar los tests (Bloque A)

- Cada fila de la tabla de validación de data-model con un caso válido en el límite y uno inválido
  justo fuera; todos los errores juntos en un kit con varios fallos; redes inactivas también se validan.
- `normalizeBrandKit` idempotente y sin mutar la entrada.
- Completitud: cada campo obligatorio ausente aparece en `missingBrand` en su orden; red activa a medias
  → `unavailable` con sus faltas y no bloquea otra `ready` (FR-013a); todas inactivas → `complete:
  false`.
- Contexto: para los 6 agentes de `marketingTeam`, `ZERO_INVENTION_RULE` aparece exactamente 1 vez, el
  bloque 1 vez y en el orden regla → bloque → prompt (SC-005); determinismo; secciones opcionales
  vacías ausentes; redes no `ready` ausentes; una palabra prohibida aparece en la instrucción.
- `canGenerate`: los tres resultados.
- Cobertura de `packages/domain/src/brand/**` ≥ 95 % de líneas.
