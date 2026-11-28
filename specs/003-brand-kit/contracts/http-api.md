# Contract: API HTTP y esquemas compartidos (feature 003)

Servidor Hono en `apps/server` (puerto `8787` en desarrollo). Todos los cuerpos son JSON UTF-8. Cada
cuerpo de entrada y de salida tiene su esquema Zod exportado por `@ai-hq/shared` (constitución:
"ningún endpoint sin esquema de entrada y salida"); el cliente web valida las respuestas con esos
mismos esquemas. Tipos de dominio en [data-model.md](../data-model.md).

| Archivo | Contenido | Responsable |
|---|---|---|
| `packages/shared/src/brandKit.ts` | `brandKitShapeSchema`, `parseBrandKit`, `issueSchema`, `completenessSchema`, `storedStateSchema` | Codex (B) |
| `packages/shared/src/exportEnvelope.ts` | `aiHqExportSchema`, `parseExportFile`, `EXPORT_FORMAT`, `EXPORT_VERSION`, `IMPORT_MAX_BYTES` | Codex (B) |
| `packages/shared/src/api.ts` | esquemas de cada respuesta y cuerpo de la matriz | Codex (B) |
| `packages/shared/src/index.ts` | reexportaciones | Claude |
| `apps/server/src/app.ts` | `createApp({ repository, clock })` | Codex (B) |
| `apps/server/src/db/*` | `openDatabase(path)` (directorio, apertura, migración, `close()`), esquema Drizzle, adaptador `sqlite-proxy` | Codex (B) |
| `apps/server/src/brandKit/*` | `createBrandKitRepository(db)`, rutas | Codex (B) |
| `apps/server/src/exchange/*` | export / import | Codex (B) |
| `apps/server/src/generation/gate.ts` | `generationGate(repository)` y su ruta | Codex (B) |
| `apps/server/src/server.ts` | `startServer({ port, dbPath })` → `{ close() }` | Codex (B) |
| `apps/server/src/main.ts` | lee `AI_HQ_PORT`/`AI_HQ_DB` y llama a `startServer` | Claude |

## Esquemas compartidos

### Errores

```ts
type TransportIssueCode =
  | IssueCode                     // los del dominio (data-model)
  | 'invalid_shape'               // tipo JSON incorrecto o campo obligatorio ausente
  | 'unknown_key'                 // clave no permitida (una por clave, con su path completo)
  | 'invalid_json' | 'invalid_format' | 'unknown_version' | 'missing_section' | 'invalid_date'
  | 'not_canonical'               // fila guardada válida pero no normalizada (path [])
interface Issue { path: (string | number)[]; code: TransportIssueCode; message: string }
const issueSchema   // valida Issue; toda lista de errores (`issues`) usa Issue[]; los errores sin
                    // detalle (`invalid_json`, `read_failed`…) son `{ error }` sin `issues` (matriz)
```

Mensajes en español. Paths absolutos respecto al cuerpo: en `PUT` relativos al brand kit
(`['links', 1, 'url']`); en import, desde la raíz del archivo (`['sections', 'brandKit', 'links', 1,
'url']`, `['sections', 'agents']` para una sección desconocida).

### Brand kit

- `brandKitShapeSchema`: objeto **estricto** que solo comprueba tipos JSON: textos `string`; listas de
  `string` (idiomas y formatos sin enum); `objective: string | null`; `frequency: number | null`;
  `links: { url: string; label: string }[]`; `networks` con exactamente las 5 claves y cada perfil
  estricto. No aplica catálogos ni límites (los aplica el dominio, research R1).
- `parseBrandKit(input: unknown): { ok: true; brandKit: BrandKit } | { ok: false; issues: Issue[] }`:
  1) forma con `brandKitShapeSchema` — si falla, devuelve **todos** los errores de forma
  (`invalid_shape`, `unknown_key`) y para; 2) `validateBrandKit` del dominio — si hay errores,
  devuelve todos; 3) `normalizeBrandKit`. Es lo que usan `PUT`, el import y el formulario (antes de
  enviar no hace falta: el formulario muestra los errores del dominio en vivo).
- `completenessSchema`: forma de `Completeness`.
- `storedStateSchema`: `{ state: 'stored', brandKit: BrandKit, completeness: Completeness,
  updatedAt: string }` (`updatedAt` ISO 8601).

### Sobre de exportación

- `aiHqExportSchema`: `{ format: 'ai-hq-export', version: 1, exportedAt: string (ISO 8601),
  sections: { brandKit: BrandKit } }`, estricto.
- `parseExportFile(text: string): { ok: true; export: AiHqExport } | { ok: false; issues: Issue[] }`:
  la usan **la web (antes de confirmar) y el servidor (antes de escribir)** sobre el mismo texto.
  Pasos: `JSON.parse` (`invalid_json`, `path: []`, y para); objeto con `format === 'ai-hq-export'`
  (`invalid_format`, y para); `version === 1` (`unknown_version`, y para); después reúne **juntos**:
  claves desconocidas del sobre y de `sections` (`unknown_key`), `exportedAt` no ISO
  (`invalid_date`), `sections.brandKit` ausente (`missing_section`) y los errores de
  `parseBrandKit(sections.brandKit)` con su path prefijado. El brand kit devuelto está normalizado.
- `IMPORT_MAX_BYTES = 1_048_576`. La web comprueba `file.size` antes de leer (US5-5).

### Esquemas de entrada

- `PUT /api/brand-kit`: `brandKitShapeSchema` (vía `parseBrandKit`).
- `POST /api/import`: el texto del archivo, validado con `parseExportFile` (`aiHqExportSchema`).
- `POST /api/generation/check`: `generationCheckRequestSchema` = `{ network: NetworkId }` estricto
  (enum de `NETWORKS`); una red desconocida o una clave de más → `400 invalid_request` con sus
  `issues`. Se exporta desde `api.ts`.

## Matriz de endpoints

Todas las respuestas de esta tabla tienen esquema exportado en `api.ts` con el nombre indicado.

| Método y ruta | Entrada | Estado | Cuerpo | Esquema |
|---|---|---|---|---|
| `GET /api/health` | — | 200 | `{ ok: true }` | `healthResponseSchema` |
| `GET /api/brand-kit` | — | 200 | `{ state: 'missing' }` \| `storedState` \| `{ state: 'invalid', issues }` | `brandKitResponseSchema` |
| | | 500 | `{ error: 'read_failed' }` | `errorResponseSchema` |
| `PUT /api/brand-kit` | `BrandKit` (sin normalizar), ≤ 262 144 bytes | 200 | `storedState` | `storedStateSchema` |
| | | 400 | `{ error: 'invalid_json' }` | `errorResponseSchema` |
| | | 400 | `{ error: 'invalid_brand_kit', issues }` | `invalidResponseSchema` |
| | | 413 | `{ error: 'payload_too_large' }` | `errorResponseSchema` |
| | | 500 | `{ error: 'write_failed' }` | `errorResponseSchema` |
| `GET /api/export` | — | 200 | `AiHqExport` + `Content-Disposition: attachment; filename="ai-hq-export-AAAA-MM-DD.json"` | `aiHqExportSchema` |
| | | 409 | `{ error: 'invalid_brand_kit', issues }` (lo guardado no es válido) | `invalidResponseSchema` |
| | | 500 | `{ error: 'read_failed' }` | `errorResponseSchema` |
| `POST /api/import` | texto del archivo, ≤ 1 048 576 bytes | 200 | `{ imported: ['brandKit'], state: storedState }` | `importResponseSchema` |
| | | 400 | `{ error: 'invalid_export', issues }` | `invalidResponseSchema` |
| | | 413 | `{ error: 'payload_too_large' }` | `errorResponseSchema` |
| | | 500 | `{ error: 'write_failed' }` | `errorResponseSchema` |
| `POST /api/generation/check` | `{ network: NetworkId }`, ≤ 262 144 bytes | 200 | `{ allowed: true }` | `generationCheckResponseSchema` |
| | | 409 | `{ allowed: false, reason, missing: string[] }` | `generationCheckResponseSchema` |
| | | 400 | `{ error: 'invalid_json' }` o `{ error: 'invalid_request', issues }` | `errorResponseSchema` / `invalidResponseSchema` |
| | | 413 | `{ error: 'payload_too_large' }` | `errorResponseSchema` |
| | | 500 | `{ error: 'read_failed' }` | `errorResponseSchema` |
| cualquier otra ruta `/api/*` | — | 404 | `{ error: 'not_found' }` | `errorResponseSchema` |

Notas:

- `PUT /api/brand-kit`, `POST /api/import` y `POST /api/generation/check` exigen `Content-Type:
  application/json` (con o sin `charset`); si no, `415 { error: 'unsupported_media_type' }`
  (`errorResponseSchema`) sin escribir nada. Así una página de otro origen no puede sustituir el
  brand kit con un POST `text/plain`, que el navegador envía sin preflight (revisión final de Codex).
- `PUT` y el import leen el cuerpo como texto; `bodyLimit` responde 413 antes de leerlo entero.
- Estados `missing` / `stored` / `invalid` del `GET`: el repositorio valida lo guardado con el
  **validador de persistencia** (forma + dominio + `isCanonical` + `updatedAt` ISO, data-model); una
  fila no canónica es `invalid` (error `not_canonical`, `path []`), no se normaliza en silencio.
- Export: fecha del nombre = `clock()` en hora local del servidor; sin kit guardado,
  `sections.brandKit = EMPTY_BRAND_KIT`.
- Import: `parseExportFile` y después un único UPSERT; la respuesta lleva el estado guardado en
  `state` (la web lo escribe en la caché igual que la respuesta del `PUT`).
- `check`: `reason ∈ 'brand_incomplete' | 'network_unavailable' | 'brand_kit_missing' |
  'brand_kit_invalid'`. `missing` = `generationMissing(canGenerate(kit, network))` para los dos
  primeros; para `brand_kit_missing`, el de `EMPTY_BRAND_KIT`; para `brand_kit_invalid`, los `message`
  de los errores. Una red desconocida → `400 invalid_request`.
- El servicio `generationGate(repository).check(network): Promise<GenerationGateResult>` es lo que
  llamarán la 004–005 antes de llegar a la IA; la ruta existe para verificarlo de punta a punta
  (FR-016).
- Escritura: un único `INSERT … ON CONFLICT(id) DO UPDATE` en autocommit (research R4); la validación
  y la respuesta se calculan antes. Dos escrituras concurrentes: gana la última, ninguna falla.
- Ningún error devuelve trazas ni rutas de archivos.

## Pruebas de integración (Bloque B)

Con `createApp` sobre `openDatabase(':memory:')` y un reloj fijo:

- `GET`: `missing`; `stored`; `invalid` con `data` ilegible, con forma incorrecta y con un kit no
  canónico insertados a mano; `500` con un repositorio que falla.
- `PUT`: válido completo e incompleto; varios errores juntos y en orden, incluido un caso mixto de
  dominio (idioma `'ru'` + nicho de 121 caracteres + frecuencia `22`); un error de forma
  (`frequency: '4'`) devuelve solo los errores de forma (R1); paths con elementos vacíos
  intercalados; `413`; `invalid_json`; `500` con fallo de escritura sobre una fila existente (lo
  guardado no cambia); dos `PUT` concurrentes (gana el último, ambos 200).
- Persistencia: cerrar la base, abrir otra sobre el mismo archivo temporal y leer lo mismo (FR-023);
  migración desde `user_version = 0`; una base con versión futura se rechaza al abrir.
- Export: sin kit, con kit (cabecera y nombre), con kit inválido (409).
- Import: ida y vuelta idéntica con todos los campos al máximo y datos en redes desactivadas
  (SC-003); kit incompleto; batería de SC-004 (no JSON, otro formato, versión desconocida, clave extra
  en el sobre, sección desconocida, brand kit con errores, todo junto) sin cambiar lo guardado; `413`.
- `check`: `allowed`, los cuatro motivos, faltas de marca y de red juntas, red desconocida, `413`, `500`.
- `startServer` con puerto efímero: `GET /api/health` responde y `close()` libera.
- `parseExportFile` y `parseBrandKit` en tests propios de `packages/shared`.
- Cobertura ≥ 80 % de líneas en `packages/shared/src` y en `apps/server/src` (salvo `main.ts`).
