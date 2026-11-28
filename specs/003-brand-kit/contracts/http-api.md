# Contract: API HTTP y esquemas compartidos (feature 003)

Servidor Hono en `apps/server` (puerto `8787` en desarrollo). Todos los cuerpos son JSON UTF-8. Cada
cuerpo de entrada y de salida tiene su esquema Zod en `packages/shared/src/` (constitución:
"ningún endpoint sin esquema de entrada y salida"); el cliente web valida las respuestas con los mismos
esquemas. Tipos de dominio en [data-model.md](../data-model.md).

| Archivo | Contenido | Responsable |
|---|---|---|
| `packages/shared/src/brandKit.ts` | `brandKitSchema`, `brandKitIssueSchema`, `completenessSchema` | Codex (B) |
| `packages/shared/src/api.ts` | esquemas de cada respuesta y cuerpo de esta tabla | Codex (B) |
| `packages/shared/src/exportEnvelope.ts` | `aiHqExportSchema` | Codex (B) |
| `packages/shared/src/index.ts` | reexportaciones | Claude |
| `apps/server/src/app.ts` | `createApp(deps)` | Codex (B) |
| `apps/server/src/db/*` | apertura, migración, esquema Drizzle | Codex (B) |
| `apps/server/src/brandKit/*` | repositorio, rutas | Codex (B) |
| `apps/server/src/exchange/*` | export/import | Codex (B) |
| `apps/server/src/generation/gate.ts` | `generationGate` y su ruta | Codex (B) |
| `apps/server/src/main.ts` | arranque (`@hono/node-server`, `AI_HQ_PORT`, `AI_HQ_DB`) | Claude |

## Esquemas compartidos

- `brandKitSchema`: objeto **estricto** con la forma exacta de `BrandKit` (tipos y catálogos), que en
  `superRefine` aplica `validateBrandKit(normalizeBrandKit(value))` del dominio y convierte cada
  `BrandKitIssue` en un issue de Zod con su `path` y su `message`. Su salida (`.transform`) es el kit
  normalizado. Se usa en `PUT` e import.
- `brandKitIssueSchema`: `{ path: (string|number)[], code: IssueCode, message: string }`.
- `completenessSchema`: forma de `Completeness`.
- `issuesFromZod(error): BrandKitIssue[]`: convierte un `ZodError` en la lista de errores del contrato
  (code `invalid_shape` para errores de forma que no vienen del dominio).

## Endpoints

### `GET /api/brand-kit`

`200` con uno de:

```ts
{ state: 'missing' }
{ state: 'stored', brandKit: BrandKit, completeness: Completeness, updatedAt: string }
{ state: 'invalid', issues: BrandKitIssue[] }     // lo guardado no parsea o no valida (FR-025)
```

`500` `{ error: 'read_failed' }` si la base no se puede leer.

### `PUT /api/brand-kit`

Cuerpo: `BrandKit` (sin normalizar). Límite 256 KB.

- `200` `{ state: 'stored', brandKit, completeness, updatedAt }` — se guarda el kit normalizado
  (incompleto permitido, FR-008).
- `400` `{ error: 'invalid_brand_kit', issues: BrandKitIssue[] }` — no cambia nada.
- `413` `{ error: 'payload_too_large' }`.
- `500` `{ error: 'write_failed' }` — no cambia nada (transacción).

### `GET /api/export`

- `200` cuerpo `AiHqExport` con `Content-Disposition: attachment;
  filename="ai-hq-export-AAAA-MM-DD.json"` (fecha del reloj inyectado, hora local del servidor).
  Sin brand kit guardado: `sections.brandKit = EMPTY_BRAND_KIT`.
- `409` `{ error: 'invalid_brand_kit', issues }` si lo guardado no es válido.

### `POST /api/import`

Cuerpo: el contenido del archivo (cualquier JSON). Límite 1 MB (`413 { error: 'payload_too_large' }`;
el cliente comprueba el tamaño antes de enviar, US5-5).

- `200` `{ imported: ['brandKit'], brandKit: { state: 'stored', brandKit, completeness, updatedAt } }`.
- `400` `{ error: 'invalid_export', issues: BrandKitIssue[] }` con **todos** los errores: JSON no
  válido (`path: []`, code `invalid_json`), sobre no reconocido (`invalid_format`), versión desconocida
  (`unknown_version`), ninguna sección conocida (`no_sections`), claves desconocidas (`unknown_key`),
  y los del brand kit con su `path` prefijado por `['sections', 'brandKit']`. No cambia nada.

La confirmación de sustitución es del cliente: solo envía tras confirmar (US5-3, US5-6).

### `POST /api/generation/check`

Cuerpo: `{ network: NetworkId }`.

- `200` `{ allowed: true }`.
- `409` `{ allowed: false, reason: 'brand_incomplete' | 'network_unavailable' | 'brand_kit_missing' |
  'brand_kit_invalid', missing: string[] }`. `missing` es `missingLabels(completeness)` en
  `brand_incomplete`; las faltas de esa red ("TikTok: handle") o "TikTok: red desactivada" en
  `network_unavailable`; `missingLabels(evaluateCompleteness(EMPTY_BRAND_KIT))` en
  `brand_kit_missing`; y los `message` de los errores en `brand_kit_invalid`.
- `400` si `network` no es una red conocida.

El servicio `generationGate(repository).check(network)` es lo que llamarán la 004–005 antes de llegar
a la IA; la ruta existe para verificarlo de punta a punta (FR-016).

## Errores comunes

- Rutas desconocidas bajo `/api`: `404 { error: 'not_found' }`.
- Cuerpo que no es JSON en `PUT`/`check`: `400 { error: 'invalid_json' }`.
- Ningún error devuelve trazas ni rutas de archivos.

## Pruebas de integración (Bloque B)

Con `createApp` sobre una base `:memory:` y un reloj fijo: los tres estados del `GET` (incluido un
`data` corrupto insertado a mano → `invalid`); `PUT` válido completo e incompleto, `PUT` con varios
errores (todos juntos, nada cambia), `413`; persistencia entre dos `createApp` sobre el mismo archivo
temporal (reinicio, FR-023); export sin kit, con kit e inválido; import válido (ida y vuelta idéntica,
SC-003), y cada caso de la batería de SC-004; `check` con sus cuatro motivos y `allowed`. Cobertura de
`apps/server/src` (salvo `main.ts`) y `packages/shared/src` ≥ 80 %.
