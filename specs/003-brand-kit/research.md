# Research: 003-brand-kit

Decisiones técnicas de la Fase 0. Cada una: decisión, razón y alternativas descartadas. La spec
(aprobada el 2026-11-28) no deja ningún `NEEDS CLARIFICATION`; estas decisiones fijan el "cómo".

## R1. Dónde vive cada regla (una sola fuente de verdad)

- **Decision**: las reglas de negocio del brand kit son funciones puras en
  `packages/domain/src/brand/`: tipos, catálogos (idiomas, objetivos, formatos por red, límites),
  normalización, validación, completitud, bloque de marca, contexto del agente, puerta de generación y
  advertencias de palabras prohibidas. `packages/shared` define los esquemas Zod del cable (forma
  estricta de cada cuerpo y respuesta de la API y del sobre de export) y delega la validación de
  contenido en `validateBrandKit` del dominio mediante `superRefine`, de modo que web y servidor
  aplican exactamente las mismas reglas (FR-014, FR-026). `apps/server` y `apps/web` solo orquestan.
- **Rationale**: constitución VII (dominio puro) y "Contratos: esquemas Zod en `packages/shared`".
  Duplicar límites en Zod y en el dominio garantizaría divergencias.
- **Alternatives considered**: todo en Zod dentro de `shared` (mezcla reglas de producto con el
  contrato de transporte y saca la lógica del umbral de cobertura del 95 %); validación solo en el
  servidor (el formulario necesita completitud y errores mientras se edita, FR-017).

## R2. Representación de "vacío = ausente"

- **Decision**: el brand kit guardado tiene siempre todos los campos. Textos: `string` (`''` = sin
  rellenar). Listas: arrays (`[]` = sin rellenar). Objetivo de red: `Objective | null`. Frecuencia:
  `number | null`. Los 5 perfiles de red existen siempre. `normalizeBrandKit` recorta textos, descarta
  elementos vacíos de las listas y normaliza el handle (`@` inicial único) **antes** de validar; la
  validación rechaza solo valores presentes y no válidos; la completitud mira solo presencia sobre un
  kit ya válido. Orden fijo: normalizar → validar → completitud.
- **Rationale**: un formulario controlado trabaja mejor con `''` que con `undefined`; un documento con
  forma fija simplifica Zod `strict`, la ida y vuelta del export (FR-029) y los tests.
- **Alternatives considered**: campos opcionales (`?`) — ambigüedad entre "ausente" y "no enviado",
  y la UI tendría que distinguir `undefined`/`''`; tablas normalizadas con NULL (ver R4).

## R3. Servidor: Hono sobre Node con `@hono/node-server`

- **Decision**: `apps/server` expone `createApp({ repository, clock })` (una app Hono pura, sin
  arrancar puerto) y `src/main.ts` la sirve con `@hono/node-server` en el puerto `8787`
  (`AI_HQ_PORT`). Los tests de integración usan `app.request()` sin red. Límite de cuerpo con el
  middleware `bodyLimit` de Hono: 1 MB en import (FR-028), 256 KB en el resto.
- **Rationale**: Hono es el stack fijado (PROMPT.md, constitución); `app.request` da tests de
  integración rápidos y deterministas.
- **Alternatives considered**: `node:http` a mano (más código, sin router ni validación integrada).

## R4. Persistencia: SQLite con `node:sqlite` + Drizzle (`sqlite-proxy`), un documento JSON

- **Decision**: una tabla `brand_kit` con una única fila (`id = 1`, `data` TEXT con el JSON del brand
  kit normalizado, `updated_at` TEXT ISO). El driver es el módulo integrado `node:sqlite`
  (`DatabaseSync`, Node ≥ 22.5; el proyecto corre en Node 26) envuelto con
  `drizzle-orm/sqlite-proxy`. La tabla se crea al abrir la base con un `CREATE TABLE IF NOT EXISTS`
  versionado por `PRAGMA user_version` (migración 1), sin `drizzle-kit`. Guardar = un `INSERT … ON
  CONFLICT(id) DO UPDATE` dentro de una transacción (FR-024). Ruta del archivo: `AI_HQ_DB` (por
  defecto `apps/server/data/ai-hq.sqlite`, ignorado por git); los tests usan `:memory:`.
- **Rationale**: el brand kit se lee y escribe siempre entero; un documento JSON da atomicidad gratis,
  ida y vuelta sin pérdidas y orden de listas preservado. `node:sqlite` evita compilar
  `better-sqlite3` (módulo nativo, sin binarios precompilados garantizados para Node 26 en Mac Intel).
  Drizzle se mantiene porque es el ORM fijado y las features 004+ tendrán tablas relacionales.
- **Alternatives considered**: `better-sqlite3` (compilación nativa, riesgo en esta máquina); tablas
  normalizadas por campo y lista (mucho más esquema y joins para un único documento, y ordenar listas
  exige columnas de posición); `drizzle-kit` para migraciones (dependencia de desarrollo extra para
  una sola tabla; se reevaluará en la 004).

## R5. Contrato HTTP y estados del brand kit

- **Decision**: API REST bajo `/api` (detalle en [contracts/http-api.md](./contracts/http-api.md)):
  `GET /api/brand-kit` devuelve un estado discriminado `missing | stored | invalid`; `PUT
  /api/brand-kit` guarda (400 con todos los errores); `GET /api/export` y `POST /api/import` manejan el
  sobre; `POST /api/generation/check` es el punto de control de FR-016. El estado **error de lectura**
  de FR-015 es del cliente (fallo de red o 5xx), y **cargando** es el de la consulta. Las respuestas
  correctas incluyen siempre la completitud calculada en el servidor.
- **Rationale**: los 6 estados de FR-015 se derivan sin ambigüedad: `missing` → no existe, `stored` +
  completitud → completo/incompleto, `invalid` → no válido.
- **Alternatives considered**: 404 para "no existe" (mezcla ausencia con error de ruta y complica el
  estado de la consulta).

## R6. Punto de control de generación sin generación

- **Decision**: el dominio expone `canGenerate(kit, network)`; el servidor, un servicio
  `generationGate(repository).check(network)` que lee el brand kit guardado y aplica la regla, y la ruta
  `POST /api/generation/check` (`200 { allowed: true }` o `409 { allowed: false, reason, missing }`).
  La 004–005 llamarán al servicio antes de ejecutar y lo probarán con `FakeLLMProvider` (que la IA no se
  llama si la puerta cierra).
- **Rationale**: FR-016 exige que la comprobación exista y sea verificable en esta feature.
- **Alternatives considered**: solo la función de dominio (no prueba que el servidor use lo
  **guardado**); simular un endpoint de generación (código especulativo, YAGNI).

## R7. Web: TanStack Query + `fetch` validado con Zod

- **Decision**: `apps/web/src/api/` contiene un cliente `fetch` mínimo que valida cada respuesta con
  los esquemas de `@ai-hq/shared`, y hooks `useBrandKit()`, `useSaveBrandKit()`, `useImport()` sobre
  TanStack Query (`queryKey: ['brand-kit']`; guardar e importar escriben la respuesta en la caché con
  `setQueryData`, así el aviso desaparece sin recargar ni refetch, FR-015/SC-006). Reintentos de la
  consulta desactivados (el usuario reintenta con el botón). El borrador del formulario es estado
  local del diálogo (`useReducer`), no de Zustand ni de la caché. Zustand solo gana un flag
  `brandKitOpen` y `contextAgentId` para que el teclado sepa que hay un modal abierto.
- **Rationale**: TanStack Query es el stack fijado para el estado del servidor; mantener el borrador
  local evita que el aviso cambie antes de guardar (FR-017).
- **Alternatives considered**: guardar el brand kit en Zustand (duplicaría caché, carga y errores);
  `react-hook-form` (dependencia extra; el formulario es un `useReducer` con validación del dominio).

## R8. Tests de web con MSW

- **Decision**: MSW (`msw/node`) en `apps/web/test/setup.ts` con `onUnhandledRequest: 'error'` y
  handlers por defecto en `apps/web/test/msw/handlers.ts` que responden con un estado `missing`; cada
  test sustituye handlers con `server.use(...)`. Los tests de componentes de la 002 no hacen
  peticiones; si un componente montado por ellos dispara `GET /api/brand-kit`, lo responde el handler
  por defecto.
- **Rationale**: stack fijado (MSW); prueba los componentes contra el contrato HTTP real (respuestas
  validadas con Zod) sin servidor.
- **Alternatives considered**: mockear `fetch` a mano (no valida el contrato; más frágil).

## R9. Arranque en desarrollo y en e2e

- **Decision**: `pnpm dev` arranca web y servidor en paralelo (`pnpm --parallel --filter @ai-hq/web
  --filter @ai-hq/server dev`); el servidor corre con `tsx watch src/main.ts`. Vite redirige `/api` a
  `http://localhost:8787` con `server.proxy` y `preview.proxy`. En Playwright, `webServer` pasa a ser
  una lista: primero el servidor (`AI_HQ_PORT=8788`, base nueva en un archivo temporal borrado al
  arrancar), luego `vite build --mode e2e && vite preview` con el proxy apuntando a `8788`
  (`AI_HQ_API_URL`).
- **Rationale**: un solo comando (criterio 1 de la v1). `tsx` hace falta porque los paquetes del
  workspace se consumen como TypeScript fuente con imports sin extensión, que el type stripping nativo
  de Node no resuelve.
- **Alternatives considered**: `concurrently` (dependencia innecesaria: pnpm ya paraleliza); compilar el
  servidor con `tsc` antes de arrancar (más lento y obliga a construir domain y shared); `node
  --experimental-strip-types` (no resuelve imports sin extensión).

## R10. Aislamiento de los e2e con un servidor compartido

- **Decision**: las e2e de brand kit van en `apps/web/e2e/brand-kit.spec.ts` en modo `serial`. Cada test
  fija el estado que necesita a través de la API real (`request.put('/api/brand-kit', …)` o `POST
  /api/import`), nunca con endpoints de test. El estado "no existe" se cubre en el primer test del
  archivo (base recién creada por el `webServer`) y, además, con tests de componentes con MSW. Las e2e
  de la 001/002 no dependen del brand kit: con la base vacía verán el aviso, que no debe tapar sus
  puntos de interacción (FR-032; se comprueba ejecutándolas).
- **Rationale**: los workers paralelos comparten el servidor; el brand kit es único por instalación.
  Serializar solo ese archivo mantiene el resto en paralelo (`--workers=3`).
- **Alternatives considered**: un servidor por worker (complejidad en la config de Playwright);
  endpoint de reinicio solo para tests (superficie de API que no pide la spec).

## R11. Composición del contexto y la regla de cero invenciones

- **Decision**: `buildAgentContext(kit, systemPrompt)` devuelve `{ ok: true, text }` o
  `{ ok: false, completeness }`. El texto es `ZERO_INVENTION_RULE`, una línea en blanco, el bloque de
  marca (cabecera fija `## Marca (datos del usuario)` y secciones rotuladas en el orden del formulario,
  solo redes listas, sin secciones opcionales vacías, valores como listas con `- `), una línea en
  blanco y `cleanSystemPrompt(systemPrompt)` de la 002. Las palabras prohibidas se escriben como
  `No uses nunca estas palabras ni expresiones (prevalece sobre CTAs y ejemplos): …`. `effectivePrompt`
  de la 002 se mantiene (la usa el editor) pero deja de ser lo que consumirá la 005. La validación
  rechaza cualquier campo que contenga `ZERO_INVENTION_RULE` literal (FR-022), así el bloque nunca la
  duplica.
- **Rationale**: determinista, verificable por conteo de subcadenas (SC-005) y alineado con la 002.
- **Alternatives considered**: JSON del brand kit incrustado en el prompt (menos legible para el
  modelo y para el usuario en "Ver contexto").

## R12. Formulario y accesibilidad

- **Decision**: un `<dialog>` nativo modal (como el editor de la 002) con secciones Marca, Voz y tono,
  Pilares y CTAs, Palabras prohibidas y links, Idiomas y Redes. Las listas usan un componente común
  `ListField` (añadir, quitar, subir/bajar con botones accesibles; sin drag & drop). Cada campo con
  `<label>` y su error en `aria-describedby`/`aria-invalid`; contador de caracteres. "Guardar" envía
  el borrador; los errores del servidor (400) se pintan con el mismo mapa `path → mensaje` que los
  del dominio. `Esc` cierra (con confirmación si hay cambios). El teclado de la oficina consulta
  `isModalOpen()` (editor, brand kit o contexto) en vez de `isEditorOpen()`.
- **Rationale**: FR-030/FR-031 sin dependencias; reutiliza patrones probados en la 002.
- **Alternatives considered**: drag & drop para reordenar (no lo pide la spec; peor con teclado).

## R13. Reparto con Codex

- **Decision**: con la API fijada en [contracts/domain-api.md](./contracts/domain-api.md) y
  [contracts/http-api.md](./contracts/http-api.md):
  - **Bloque A (Codex)**: `packages/domain/src/brand/*` y sus tests (≥ 95 %), salvo `index.ts`.
  - **Bloque B (Codex)**: `packages/shared/src/*` (esquemas Zod, salvo `index.ts`) y `apps/server/src/*`
    salvo `main.ts` (repositorio, migración, rutas, export/import, puerta) con tests de integración
    (≥ 80 %). Va **después** del A porque importa sus tipos y su validación.
  - **Claude**: infraestructura (dependencias, proyecto `server` de Vitest, scripts, proxy, Playwright),
    `index.ts` y exportaciones, `main.ts`, toda la web (API, MSW, aviso, formulario, contexto,
    teclado), e2e, quality gate y verificación de cada entrega. Mientras Codex hace el A, Claude monta
    la infraestructura y el esqueleto de la web; mientras hace el B, el formulario con el dominio ya
    integrado y MSW.
- **Rationale**: bloques con archivos disjuntos; las dependencias A → B → integración web son reales.
- **Alternatives considered**: A y B en paralelo (B tendría que adivinar la API del dominio).
