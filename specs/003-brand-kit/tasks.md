---

description: "Task list for 003-brand-kit"
---

# Tasks: Brand kit (contexto de marca)

**Input**: Design documents from `/specs/003-brand-kit/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: OBLIGATORIOS (constitución, principio II — TDD). Cada tarea `RED` escribe tests que DEBEN
fallar antes de su tarea `GREEN`. Commits: `test:` (RED) → `feat:` (GREEN) → `refactor:` (opcional).

**Organization**: tareas agrupadas por historia de usuario para implementar y probar cada una por
separado.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: historia a la que pertenece (US1–US5)
- **(Codex)**: tarea delegada a Codex (`gpt-6.2-sol`, esfuerzo `medium`) en un worktree propio
  (research R13). **Bloque A** = `packages/domain/src/brand/*` y sus tests; **Bloque B** =
  `packages/shared/src/*` y `apps/server/src/*` (salvo los `index.ts` y `main.ts`) con sus tests. La
  API está fijada en contracts/domain-api.md y contracts/http-api.md. Codex no toca `specs/`,
  `tasks.md`, `index.ts` de los paquetes, `apps/web` ni archivos fuera de su bloque; entrega un bundle
  y Claude marca sus casillas en el commit de merge.
- **RED / GREEN**: RED = tests que fallan; GREEN = mínimo código para pasarlos
- **Hecho** = tests de la tarea en verde + `pnpm lint && pnpm typecheck` sin errores + casilla marcada

## Path Conventions

Monorepo pnpm (plan.md): `packages/domain/{src,test}/brand`, `packages/shared/{src,test}`,
`apps/server/{src,test}`, `apps/web/{src,test,e2e}`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: dependencias, proyectos de Vitest y scripts para que los bloques de Codex encuentren el
entorno listo (plan, paso 1)

- [x] T001 Add the dependencies justified in plan.md "Dependencias nuevas": `zod` and `@ai-hq/domain` (workspace) to `packages/shared/package.json`; `hono`, `@hono/node-server`, `drizzle-orm`, `@ai-hq/shared`, `@ai-hq/domain` and dev `tsx`, `@types/node` to `apps/server/package.json`; `@tanstack/react-query`, `@ai-hq/shared` and dev `msw` to `apps/web/package.json`; set root `engines.node` to `>=22.16` in `package.json`; `pnpm install`; add `apps/server/data/` to `.gitignore` (research R4, R9)
- [x] T002 Add Vitest projects `shared` (node, `packages/shared/test/**/*.test.ts`) and `server` (node, `apps/server/test/**/*.test.ts`) to `vitest.config.ts`; per-package line thresholds `packages/domain/src/**` 95, `packages/shared/src/**` 80, `apps/server/src/**` 80; exclude `apps/server/src/main.ts` from coverage; add `test` scripts to both packages; RED→GREEN smoke tests `packages/shared/test/smoke.test.ts` and `apps/server/test/smoke.test.ts` that import `zod` / `hono` and `node:sqlite` (plan Constitution Check II)
- [x] T003 [P] Add `tsconfig.json` types for Node in `apps/server/tsconfig.json` (`"types": ["node"]`) and make sure `pnpm typecheck` covers `apps/server` and `packages/shared`
- [x] T004 Root `dev` script runs web and server in parallel (`pnpm --parallel --filter @ai-hq/web --filter @ai-hq/server dev`) in `package.json`; server `dev` = `tsx watch src/main.ts` in `apps/server/package.json`; Vite `server.proxy` and `preview.proxy` for `/api` → `process.env.AI_HQ_API_URL ?? 'http://127.0.0.1:8787'` in `apps/web/vite.config.ts` (research R9)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: dominio del brand kit (Bloque A), contratos y servidor (Bloque B), proveedores de datos de
la web y predicado de modal. Lo necesitan todas las historias.

**⚠️ CRITICAL**: la UI de las historias consume el dominio (A) y la API (B). Mientras Codex hace el A,
Claude hace T016–T022; mientras hace el B, Claude puede empezar T045–T047 (US1, solo dominio).

### Bloque A — dominio puro (Codex)

- [x] T005 [P] (Codex) Define the brand types in `packages/domain/src/brand/types.ts` per data-model.md: `NetworkId`, `ContentFormat`, `LanguageId`, `Objective`, `Link` (data-model.md `Link.url`, `Link.label`), `VoiceAndTone` (`VoiceAndTone.doExamples`, `VoiceAndTone.dontExamples`), `NetworkProfile` (data-model.md `NetworkProfile.objective` nullable, `NetworkProfile.frequency` nullable, `NetworkProfile.formats`), `BrandKit` (data-model.md `BrandKit.niche`, `BrandKit.audience`, `BrandKit.voice`, `BrandKit.pillars`, `BrandKit.ctas`, `BrandKit.bannedWords`, `BrandKit.links`, `BrandKit.languages`, `BrandKit.networks` with the 5 keys), `VoiceAndTone.description`, `NetworkProfile.active`, `NetworkProfile.handle`, `IssuePath`, `IssueCode`, `BrandKitIssue`, `MissingField`, `MissingNetworkField`, `NetworkStatus`, `Completeness`, `FieldRef`, `GenerationBlock`, `GenerationCheck`, `AgentContextResult` — all `readonly`
- [x] T006 [P] (Codex) RED: catalog tests in `packages/domain/test/brand/catalog.test.ts` — `NETWORKS` order and `handleMax` (30, 24, 30, 100, 15); `NETWORK_FORMATS` exactly the FR-011 table; Spanish labels in `FORMAT_LABELS`, `LANGUAGES`, `OBJECTIVES`; `BRAND_LIMITS` values of contracts/domain-api.md; `EMPTY_BRAND_KIT` empty with 5 inactive networks (data-model.md "Identificadores y catálogos")
- [x] T007 (Codex) GREEN: implement the catalog in `packages/domain/src/brand/catalog.ts`
- [x] T008 [P] (Codex) RED: validation tests in `packages/domain/test/brand/validate.test.ts` — one boundary-valid and one just-invalid case per row of data-model.md "Validación" for every limited field (`BrandKit.niche`, `BrandKit.audience`, `VoiceAndTone.description`, `VoiceAndTone.doExamples`, `VoiceAndTone.dontExamples`, `BrandKit.pillars`, `BrandKit.ctas`, `BrandKit.bannedWords`, `Link.url`, `Link.label`, `BrandKit.links`, `BrandKit.languages`, `NetworkProfile.handle` per network, `NetworkProfile.objective`, `NetworkProfile.frequency`, `NetworkProfile.formats`); duplicates (case/space-insensitive text, `urlKey` with port/path/`%`/host case, ids); `contains_zero_invention_rule` in any text field; inactive networks validated too; all issues together in form order; paths keep original indices with interleaved empty items (`['', 'Marca', ' marca ']` → `['pillars', 2]`); UTF-16 lengths; `bannedWordWarnings` (accents, case, punctuation, `gratis` vs `gratisimo`, `C++`, "no" examples ignored, one per term and field) (FR-004–FR-011, FR-022)
- [x] T009 (Codex) GREEN: implement `validateBrandKit`, `urlKey`, `bannedWordWarnings` in `packages/domain/src/brand/validate.ts` (no `URL` class; contracts/domain-api.md) enforcing the data-model.md "Validación" rules for `BrandKit.niche`, `BrandKit.audience`, `VoiceAndTone.description`, `VoiceAndTone.doExamples`, `VoiceAndTone.dontExamples`, `BrandKit.pillars`, `BrandKit.ctas`, `BrandKit.bannedWords`, `Link.url`, `Link.label`, `BrandKit.links`, `BrandKit.languages`, `NetworkProfile.handle`, `NetworkProfile.objective`, `NetworkProfile.frequency`, `NetworkProfile.formats`
- [x] T010 [P] (Codex) RED: normalization tests in `packages/domain/test/brand/normalize.test.ts` — `normalizeHandle` cases of contracts/domain-api.md; `normalizeBrandKit` trims, drops empty list items, normalizes handles, is idempotent and does not mutate; `isCanonical` false for a handle without `@` or a text with outer spaces, true for normalized kits (data-model.md `NetworkProfile.handle`, "Normalización")
- [x] T011 (Codex) GREEN: implement `normalizeHandle`, `normalizeBrandKit`, `isCanonical` in `packages/domain/src/brand/normalize.ts`
- [x] T012 [P] (Codex) RED: completeness tests in `packages/domain/test/brand/completeness.test.ts` — each required field missing appears in `missingBrand` in form order; a present-but-invalid required field counts as missing; active half-filled network → `unavailable` with its missing fields and does not block another `ready` one (FR-013a); Instagram ready next to TikTok with frequency `22` keeps Instagram `ready`; all inactive → `complete: false`; `missingLabels` texts and "Activa al menos una red"; `firstMissingField` three cases (data-model.md `Completeness.missingBrand`, `Completeness.networks`, `Completeness.readyNetworks`, `Completeness.complete`; FR-013, FR-013a, FR-014)
- [x] T013 (Codex) GREEN: implement `evaluateCompleteness`, `missingLabels`, `firstMissingField` in `packages/domain/src/brand/completeness.ts`
- [x] T014 [P] (Codex) RED: context tests in `packages/domain/test/brand/context.test.ts` — exact `buildBrandBlock` format of contracts/domain-api.md for a full kit; optional sections absent when empty; only `ready` networks; multi-line values indented (a `## heading` inside a value never starts a line); `<brand_kit>`/`</brand_kit>` escaped inside values and inside the system prompt; deterministic; for the 6 agents of `marketingTeam` (and an edited prompt containing the rule) `buildAgentContext` has `ZERO_INVENTION_RULE` exactly once, `<brand_kit>` and `</brand_kit>` once each, order rule → block → prompt (SC-005); incomplete → `{ ok: false, completeness }`; `canGenerate` three results; `generationMissing` with brand and network gaps together, and "red desactivada" (FR-016, FR-018–FR-020, FR-022)
- [x] T015 (Codex) GREEN: implement `buildBrandBlock`, `buildAgentContext`, `canGenerate`, `generationMissing` in `packages/domain/src/brand/context.ts`

### Web foundations en paralelo al Bloque A (Claude)

- [x] T016 [P] RED→GREEN: MSW in `apps/web/test/msw/server.ts` and `apps/web/test/msw/handlers.ts` (default `GET /api/brand-kit` → `{ state: 'missing' }`), started in `apps/web/test/setup.ts` with `onUnhandledRequest: 'error'` and handlers reset after each test; test in `apps/web/test/msw.test.ts` that a `fetch('/api/brand-kit')` gets the default handler (research R8)
- [x] T017 [P] RED→GREEN: `AppProviders` in `apps/web/src/AppProviders.tsx` (optional `QueryClient` prop) used by `apps/web/src/App.tsx`, and `renderWithClient` in `apps/web/test/renderWithClient.tsx` (new client per call, retries off); `apps/web/test/App.test.tsx` keeps passing (research R8)
- [x] T018 RED: store tests in `apps/web/test/state/modal.test.ts` — `brandKitOpen`, `contextAgentId`, `openBrandKit`, `closeBrandKit`, `openContext(agentId)`, `closeContext`, and `isModalOpen()` true with the editor, the brand kit form or the context dialog open; opening the form from the context closes the context (ui-contract "Formulario")
- [x] T019 GREEN: implement those fields and actions in `apps/web/src/state/store.ts`
- [x] T020 RED: in `apps/web/test/input/keyboard.test.ts` and `apps/web/test/input/mouse.test.ts`, replace `isEditorOpen` by `isModalOpen` and add cases: with the brand kit form or the context open no shortcut (`Space`, `Esc`, `Tab`, `1`–`9`, arrows/WASD, `+`/`-`, `0`, `G`) nor gesture (click, drag, wheel, hover) acts; held keys are released (ui-contract "Teclado")
- [x] T021 GREEN: rename to `isModalOpen` in `apps/web/src/input/keyboard.ts` and `apps/web/src/input/mouse.ts`, and pass `store.getState().isModalOpen` from `apps/web/src/render/OfficeCanvas.tsx`
- [x] T022 [P] RED→GREEN: `NETWORK_COLORS` (5 own colors, distinct from the agent palette and from each other) in `apps/web/src/render/palette.ts` with tests in `apps/web/test/render/palette.test.ts` (FR-012)

### Integración del Bloque A (Claude)

- [x] T023 Merge the Block A bundle (`merge: integrate Codex brand domain`), marking T005–T015; RED→GREEN: add the brand functions and constants of contracts/domain-api.md to `packages/domain/test/exports.test.ts` and re-export `brand/*` from `packages/domain/src/index.ts`; `pnpm exec vitest run --project domain` and coverage of `packages/domain/src/brand/**` ≥ 95 %

### Bloque B — contratos y servidor (Codex, después de T023)

- [x] T024 [P] (Codex) RED: shape and parse tests in `packages/shared/test/brandKit.test.ts` — `brandKitShapeSchema` strict (unknown keys → `unknown_key` with full path; wrong JSON types → `invalid_shape`; catalogs not enforced); `parseBrandKit` returns all shape issues and stops, else all domain issues, else the normalized kit; mixed case (`languages: ['ru']` + 121-char niche → both issues); `completenessSchema`, `storedStateSchema`, `issueSchema` accept domain and transport codes (contracts/http-api.md "Esquemas compartidos"; data-model.md `BrandKit`)
- [x] T025 (Codex) GREEN: implement `packages/shared/src/brandKit.ts`
- [x] T026 [P] (Codex) RED: envelope tests in `packages/shared/test/exportEnvelope.test.ts` — `parseExportFile` steps of contracts/http-api.md: `invalid_json`, `invalid_format`, `unknown_version` stop early; then `unknown_key` (envelope and sections), `invalid_date`, `missing_section` and prefixed brand kit issues all together; valid file → normalized kit; round trip of an export with every field at its maximum and data in inactive networks is identical (data-model.md `AiHqExport.format`, `AiHqExport.version`, `AiHqExport.exportedAt`, `AiHqExport.sections`; FR-027–FR-029, SC-003, SC-004)
- [x] T027 (Codex) GREEN: implement `packages/shared/src/exportEnvelope.ts` (`aiHqExportSchema`, `parseExportFile`, `EXPORT_FORMAT`, `EXPORT_VERSION`, `IMPORT_MAX_BYTES`) per data-model.md `AiHqExport.format`, `AiHqExport.version`, `AiHqExport.exportedAt`, `AiHqExport.sections` (`sections.brandKit` required in v1)
- [x] T028 (Codex) RED→GREEN (after T025, T027): the input schema `generationCheckRequestSchema` (strict `{ network: NetworkId }`) and the response schemas of the endpoint matrix (`healthResponseSchema`, `brandKitResponseSchema`, `invalidResponseSchema`, `errorResponseSchema`, `importResponseSchema`, `generationCheckResponseSchema`) in `packages/shared/src/api.ts` with tests in `packages/shared/test/api.test.ts` (contracts/http-api.md "Matriz de endpoints")
- [x] T029 [P] (Codex) RED: database tests in `apps/server/test/db.test.ts` — `openDatabase(':memory:')` migrates from `user_version = 0` to 1 and creates `brand_kit`; a file path creates its directory; a future `user_version` is rejected; the `sqlite-proxy` adapter handles `run`, `get` with and without row, `all`/`values` (research R4)
- [x] T030 (Codex) GREEN: implement `apps/server/src/db/client.ts`, `apps/server/src/db/migrate.ts`, `apps/server/src/db/schema.ts` (data-model.md "Persistencia": `brand_kit.id`, `brand_kit.data`, `brand_kit.updated_at`)
- [x] T031 [P] (Codex) RED: repository tests in `apps/server/test/brandKitRepository.test.ts` — `missing`; save then read `stored`; rows with unreadable JSON (`invalid_json`), wrong shape, non-canonical kit (`not_canonical`, `path []`) or non-ISO `updated_at` (`invalid_date`) → `invalid` with issues; single UPSERT (second save replaces); close and reopen the same temp file reads the same kit (FR-023, FR-025)
- [x] T032 (Codex) GREEN: implement `createBrandKitRepository(db)` in `apps/server/src/brandKit/repository.ts`
- [x] T033 [P] (Codex) RED: brand kit route tests in `apps/server/test/brandKitRoutes.test.ts` with `createApp` — `GET` three states and `500 read_failed`; `PUT` complete and incomplete → `storedState` with completeness; several issues together and in order (domain mixed case: `languages: ['ru']` + 121-char niche + frequency `22`; a shape error such as `frequency: '4'` returns only shape issues); `invalid_json`; `413` above 262 144 bytes; `500 write_failed` with a failing repository and the stored kit unchanged; two concurrent `PUT`s both 200 and the last wins; `GET /api/health`; unknown `/api/*` → `404` (contracts/http-api.md; FR-008, FR-024, FR-026)
- [x] T034 (Codex) GREEN: implement `createApp({ repository, clock })` in `apps/server/src/app.ts` and the routes in `apps/server/src/brandKit/routes.ts`
- [x] T035 (Codex) RED (after T034): exchange route tests in `apps/server/test/exchange.test.ts` — export without kit (`EMPTY_BRAND_KIT`), with kit (header and `ai-hq-export-AAAA-MM-DD.json` from the fixed clock), invalid stored kit → `409`; import valid → `{ imported: ['brandKit'], state }` and identical round trip; incomplete kit importable; SC-004 battery leaves the stored kit unchanged; `413` above 1 048 576 bytes; `500 write_failed` (FR-027–FR-029)
- [x] T036 (Codex) GREEN: implement `apps/server/src/exchange/routes.ts`
- [x] T037 (Codex) RED (after T034): gate tests in `apps/server/test/generationGate.test.ts` — `generationGate(repository).check` and `POST /api/generation/check`: `allowed`, `brand_incomplete`, `network_unavailable`, `brand_kit_missing`, `brand_kit_invalid`, brand and network gaps together in `missing`, unknown network or extra key → `400 invalid_request` via `generationCheckRequestSchema`, `invalid_json`, `413` above 262 144 bytes, `500` (FR-016, US3-7)
- [x] T038 (Codex) GREEN: implement `apps/server/src/generation/gate.ts`
- [x] T039 (Codex) RED→GREEN (after T030, T032, T034): `startServer({ port, dbPath })` in `apps/server/src/server.ts` with a test in `apps/server/test/server.test.ts` (ephemeral port, `GET /api/health` answers, `close()` frees the port and closes the database)

### Integración del Bloque B (Claude)

- [x] T040 Merge the Block B bundle (`merge: integrate Codex brand kit server`), marking T024–T039; re-export from `packages/shared/src/index.ts`; write `apps/server/src/main.ts` (reads `AI_HQ_PORT`, default 8787, and `AI_HQ_DB`, default `data/ai-hq.sqlite` resolved from the package; calls `startServer`); check `pnpm dev` serves `GET /api/health` through the Vite proxy; coverage of `packages/shared/src` and `apps/server/src` ≥ 80 %
- [x] T041 RED: a first `apps/web/e2e/brand-kit.spec.ts` test that `GET /api/brand-kit` through the preview proxy answers `{ state: 'missing' }` (fails today: no server, no project). GREEN: `@types/node` (dev) in `apps/web` with `apps/web/tsconfig.node.json` for `playwright.config.ts` and `e2e/**` (plan, Dependencias nuevas) and the web `typecheck` script running both tsconfigs; Playwright in `apps/web/playwright.config.ts`: `webServer` list (server with `cwd` `apps/server`, `AI_HQ_PORT=8788`, unique temp `AI_HQ_DB`, `url` `/api/health`; then the e2e build + preview with `AI_HQ_API_URL=http://127.0.0.1:8788` and the secret sentinel in the build env), `reuseExistingServer: false`; projects `chromium` (`testIgnore: ['perf.spec.ts', 'brand-kit.spec.ts']`) → `brand-kit` (`testMatch: brand-kit.spec.ts`, `dependencies: ['chromium']`) → `perf` (`dependencies: ['brand-kit']`); existing e2e still pass (research R9, R10, R10a)
- [x] T042 RED→GREEN: `apps/web/e2e/secrets.spec.ts` scans `apps/web/dist/**` and fails if the sentinel value appears (constitución IV, research R10a)
  > Hecho (Claude): RED demostrado inyectando `ANTHROPIC_API_KEY` en el bundle con un `define` temporal (el test falla) y revirtiéndolo; sin fuga real el test pasa.
- [x] T043 RED: API client tests in `apps/web/test/api/brandKit.test.tsx` with MSW and `renderWithClient` — `useBrandKit` maps responses to the six UI states (data-model.md "Estado del brand kit en la web"), a response that breaks the contract → `read_error`, no automatic retries; `useSaveBrandKit` returns issues on 400, cancels queries and writes `storedState` to the cache on 200; `useImport` writes `state` to the cache; mutations expose `isPending`
- [x] T044 GREEN: implement `apps/web/src/api/client.ts` (fetch + schemas of `@ai-hq/shared`) and `apps/web/src/api/brandKit.ts` (`useBrandKit`, `useSaveBrandKit`, `useImport`, `brandKitUiState`)

**Checkpoint**: dominio, contratos, servidor y capa de datos listos; las historias pueden empezar.

---

## Phase 3: User Story 1 - Definir mi marca y guardarla (Priority: P1) 🎯 MVP

**Goal**: formulario modal con los campos de marca, guardado parcial, errores junto a cada campo y
persistencia tras recargar y reiniciar.

**Independent Test**: rellenar todos los campos de marca, guardar, recargar y ver lo mismo (US1).

- [x] T045 [P] [US1] RED→GREEN: draft reducer in `apps/web/src/ui/brandKit/draft.ts` with tests in `apps/web/test/ui/brandKit/draft.test.ts` — set text fields, add/remove/move list items (respecting the maxima of data-model.md `BrandKit.pillars`, `BrandKit.ctas`, `BrandKit.bannedWords`, `BrandKit.links`, `BrandKit.languages`, `VoiceAndTone.doExamples`, `VoiceAndTone.dontExamples`), frequency text → `null`/`Number` (data-model.md `NetworkProfile.frequency`), `dirty` against the saved kit, `hydrate` (FR-003, FR-017)
- [x] T046 [P] [US1] RED→GREEN: `ListField` in `apps/web/src/ui/brandKit/ListField.tsx` with tests in `apps/web/test/ui/brandKit/ListField.test.tsx` — labelled textboxes ("Pilar 1"), "Añadir …" disabled at the maximum, "Quitar/Subir/Bajar …" buttons, character counter, error and warning per item via `aria-describedby`/`aria-invalid` (ui-contract "Formulario")
- [x] T047 [P] [US1] RED→GREEN: `ConfirmDialog` (`alertdialog`, "Confirmar"/"Cancelar", `Esc` closes only it) in `apps/web/src/ui/brandKit/ConfirmDialog.tsx` with tests in `apps/web/test/ui/brandKit/ConfirmDialog.test.tsx`
- [x] T048 [US1] RED: dialog tests in `apps/web/test/ui/brandKit/BrandKitDialog.test.tsx` (MSW) — opens with `refetch` and hydrates the draft; brand fields (niche, audience, voice with "sí/no" examples, pillars, CTAs, banned words, links, languages with "(principal)"); "Completo/Incompleto" indicator recomputed while editing, with the "Qué falta" list of the draft when incomplete (US1-1); "Cargando…" until the refetch resolves, then hydrate; save → "Brand kit guardado" and cache updated; 400 → nothing saved, errors next to each field (original indices), focus on the first error; save failure → "No se pudo guardar" + "Reintentar", draft kept; banned-word warnings; close with unsaved changes asks for confirmation; `Esc` closes; focus returns to the trigger or to "Brand kit"; "Guardar" disabled while pending (US1-1–US1-7; FR-001–FR-008, FR-017, FR-024, FR-030, FR-031)
- [x] T049 [US1] GREEN: implement `apps/web/src/ui/brandKit/BrandKitDialog.tsx` (brand sections) using `draft.ts`, `ListField`, `ConfirmDialog`, the domain (`validateBrandKit`, `evaluateCompleteness`, `bannedWordWarnings`) and `useSaveBrandKit`
- [x] T050 [P] [US1] RED→GREEN: `BrandKitButton` ("Brand kit", bottom-right column above "Recentrar") in `apps/web/src/ui/brandKit/BrandKitButton.tsx` with tests in `apps/web/test/ui/brandKit/BrandKitButton.test.tsx`; mount the button and the dialog in `apps/web/src/App.tsx` (ui-contract "Ubicación")
- [x] T051 [US1] E2E in `apps/web/e2e/brand-kit.spec.ts` (serial): first run shows the form empty, "Incompleto" and the list of what is missing; fill the brand fields, save, reload → same values in the same order; partial save keeps the niche; invalid link and duplicated pillar block the save with errors; office shortcuts do not act while the form is open (US1)

**Checkpoint**: US1 funciona y persiste por sí sola.

---

## Phase 4: User Story 2 - Configurar mis redes (Priority: P2)

**Goal**: perfil de las 5 redes con activación, handle, objetivo, frecuencia y formatos.

**Independent Test**: activar Instagram y LinkedIn con su perfil, guardar, recargar y ver solo esas
dos activas (US2).

- [x] T052 [US2] RED: network tests in `apps/web/test/ui/brandKit/NetworkFields.test.tsx` — 5 groups with name, own color (`data-network`) and status "Lista / No disponible: … / Inactiva"; "Usar …" checkbox; handle, objective (empty + catalog), frequency spinbutton (empty allowed), only the formats of that network (data-model.md `NetworkProfile.handle`, `NetworkProfile.objective`, `NetworkProfile.frequency`, `NetworkProfile.formats`); deactivating keeps the data; errors next to each field (US2-1–US2-6; FR-009–FR-012, FR-017)
- [x] T053 [US2] GREEN: implement `apps/web/src/ui/brandKit/NetworkFields.tsx` and add it to `BrandKitDialog.tsx`
- [x] T054 [US2] E2E in `apps/web/e2e/brand-kit.spec.ts`: activate Instagram (`mi.marca` → `@mi.marca`) and LinkedIn, save, reload → only those two active with their data; frequency `22` rejected; deactivate and reactivate keeps the data; a kit with every brand field and data in an inactive network set through `PUT` reloads identical in the form, same order (SC-002) (US2)

---

## Phase 5: User Story 3 - Saber si la generación está bloqueada y por qué (Priority: P3)

**Goal**: aviso persistente con los 6 estados, lista de faltas y acciones; desaparece al guardar un kit
completo.

**Independent Test**: con un kit sin pilares el aviso lista "Pilares de contenido"; al añadir uno y
guardar, desaparece (US3).

- [x] T055 [P] [US3] RED→GREEN: `BlockedReason` (text and actions per state: `missing`, `incomplete`, `invalid`, `read_error`, `loading`; the `invalid` "Importar JSON" action is a slot wired in T065) in `apps/web/src/ui/brandKit/BlockedReason.tsx` with tests in `apps/web/test/ui/brandKit/BlockedReason.test.tsx` (ui-contract state table)
- [x] T056 [US3] RED: notice tests in `apps/web/test/ui/brandKit/GenerationNotice.test.tsx` (MSW) — each of the 6 states; collapsed "Qué falta (N)" list; "Completar brand kit" opens the form focused on `firstMissingField` (first checkbox "Usar Instagram" when no network is active); "Reintentar" refetches; "Corregir brand kit" opens an empty draft; disappears after a save that completes the kit, without reload; reappears when a required field is removed; a half-filled network next to a ready one shows no notice (US3-1–US3-6; FR-013a, FR-015)
- [x] T057 [US3] GREEN: implement `apps/web/src/ui/brandKit/GenerationNotice.tsx`, mount it in `apps/web/src/App.tsx` (bottom-right column), and focus targeting in `BrandKitDialog.tsx`
- [x] T058 [US3] RED→GREEN: `brandKitState()` in `apps/web/src/testHook.ts` with tests in `apps/web/test/testHook.test.ts` (ui-contract "Hook de pruebas")
- [x] T059 [US3] E2E in `apps/web/e2e/brand-kit.spec.ts`: notice on first run; "Completar brand kit" focus; save a complete kit → notice gone < 1 s; remove a pillar → notice back; TikTok half-filled next to ready Instagram → no notice and TikTok "No disponible"; `POST /api/generation/check` for `tiktok` → 409 `network_unavailable` and for `instagram` → 200; 1024 px layout with the list expanded and debug mode on does not cover the team panel, the agent panel, "Recentrar" or the debug toggle (US3, FR-016, FR-032)
- [ ] T060 [US3] Run the full `chromium` project (001–002 e2e) against the empty database with the notice visible and fix any overlap with their click/drag points (FR-032, research R10)

---

## Phase 6: User Story 4 - Comprobar qué sabe cada agente de mi marca (Priority: P4)

**Goal**: "Ver contexto" en el panel del agente con el contexto de `buildAgentContext` o el bloqueo.

**Independent Test**: con un kit completo, el contexto de los 6 agentes tiene la regla una vez, el
bloque una vez y su prompt (US4).

- [x] T061 [US4] RED: tests in `apps/web/test/ui/AgentContextDialog.test.tsx` and `apps/web/test/ui/AgentPanel.test.tsx` — "Ver contexto" opens `dialog` "Contexto de Nombre" with a read-only "Contexto para la IA" textbox equal to `buildAgentContext(kit, systemPrompt)` (refetch on open; session prompt after an edit); blocked → `BlockedReason`; "Completar brand kit" closes the context and opens the form; `Esc` and "Cerrar" close (US4-1–US4-5; FR-018–FR-021)
- [x] T062 [US4] GREEN: implement `apps/web/src/ui/AgentContextDialog.tsx`, add "Ver contexto" to `apps/web/src/ui/AgentPanel.tsx`, mount the dialog in `apps/web/src/App.tsx`
- [x] T063 [US4] E2E in `apps/web/e2e/brand-kit.spec.ts`: with a complete kit (set through the API), open the context of the Copywriter and of the Head of Marketing: rule, block and their own prompt in that order, no inactive or unavailable network; with an incomplete kit the context shows the blocked reason (US4)

---

## Phase 7: User Story 5 - Exportar e importar mi brand kit (Priority: P5)

**Goal**: exportar el sobre "AI HQ export" e importarlo con validación previa y confirmación.

**Independent Test**: exportar, cambiar el kit, importar el archivo y obtener el original (US5).

- [x] T064 [US5] RED: exchange tests in `apps/web/test/ui/brandKit/exchange.test.tsx` (MSW) — "Exportar JSON" downloads `ai-hq-export-AAAA-MM-DD.json` and warns when there are unsaved changes; "Importar JSON": file > 1 MB rejected before reading; `parseExportFile` errors listed without confirmation; valid file → confirmation (mentions unsaved changes) → `POST /api/import` → "Brand kit importado", form hydrated, notice updated; cancel changes nothing; server 400 errors listed; "Importar JSON" from `BlockedReason` in the `invalid` state (notice and context) runs the same validation and confirmation (US5-1–US5-6; FR-015, FR-027–FR-029)
- [x] T065 [US5] GREEN: implement `apps/web/src/ui/brandKit/exchange.ts` (download, file reading, size check) and the export/import buttons in `BrandKitDialog.tsx` using `useImport`, plus an `ImportJsonButton` reused by `BlockedReason` (ui-contract, estado `invalid`)
- [x] T066 [US5] E2E in `apps/web/e2e/brand-kit.spec.ts`: export (download event and file name), change the niche and save, import the downloaded file and confirm → original niche back; import an invalid file → errors and nothing changes (US5)

---

## Phase 8: Polish & Cross-Cutting Concerns

- [x] T067 [P] (Codex) Coverage and refactor of Block A: missing tests until `packages/domain/src/brand/**` ≥ 95 % and a `refactor:` pass with tests green (no API change)
- [x] T068 [P] (Codex) Coverage and refactor of Block B: missing tests until `packages/shared/src/**` and `apps/server/src/**` ≥ 80 % and a `refactor:` pass with tests green (no API change)
- [ ] T069 Perf: `apps/web/e2e/perf.spec.ts` imports an incomplete kit through the API before measuring, so the notice is visible (SC-007 smoke of the 002 protocol: every 1 s sample ≥ 50 fps for 10 s; the 30 s / 60 fps check is manual in T072); run it isolated (`--project=perf --no-deps`)
- [x] T070 (Codex) Final read-only review of `git diff main...HEAD` against spec, contracts and constitution; verify and apply only confirmed findings (TDD for code fixes; any spec.md change stops for user approval)
  > Hecho (Claude): 12 hallazgos de Codex verificados y aplicados (escrituras solo JSON con `415`, carrera del guardado, lectura cancelada por una escritura, import desde el contexto, sin `maxLength` que trunque, valores multilínea, errores de lista enlazados y con foco, lista del aviso acotada a 1024 × 600, rutas en los errores de import, test de secretos también en la build de producción, e2e de teclado con teclas reales y test de caché sin espera fija). Ningún cambio de spec.md; el `415` se añadió a contracts/http-api.md.
- [ ] T071 Quality gate: `pnpm lint && pnpm typecheck && pnpm test && pnpm e2e --workers=3`, isolated perf, `pnpm test:coverage` with the per-package thresholds; record the results
- [ ] T072 Write `specs/003-brand-kit/validation.md` (manual validation template from quickstart.md, including SC-001 with brand + 2 networks, SC-002 after a server restart, SC-006 and the 30 s / 60 fps SC-007 check) and close the feature with the summary

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (T001–T004)**: sin dependencias; bloquea a Codex (entorno listo).
- **Bloque A (T005–T015)** tras Setup; **T016–T022** en paralelo al A (archivos de la web).
- **T023** (integración A) bloquea el **Bloque B (T024–T039)** y la UI que usa el dominio.
- **T040–T044** tras el B. Mientras Codex hace el B, Claude puede hacer **T045–T047** (solo dominio).
- **US1 (T045–T051)** → **US2 (T052–T054)** (mismo diálogo) → **US3 (T055–T060)** → **US4
  (T061–T063)** → **US5 (T064–T066)**. US3 y US4 comparten `BlockedReason` (T055); US4 y US5 no
  dependen entre sí salvo por `BrandKitDialog.tsx` (US5).
- **Polish (T067–T072)** al final; T067/T068 pueden empezar en cuanto se integra su bloque.

### Parallel Opportunities

- Codex A (T005–T015) ‖ Claude T016–T022.
- Codex B (T024–T039) ‖ Claude T045–T047 (y T050 sin montar en App hasta T044).
- Dentro de cada bloque de Codex, los pares RED/GREEN de módulos distintos son independientes.
- T067 ‖ T068 (bloques distintos), en worktrees separados.

### Parallel Example: mientras Codex hace el Bloque A

```text
Codex:  T006→T007, T008→T009, T010→T011, T012→T013, T014→T015 (worktree ../ai-hq-codex-a)
Claude: T016 MSW, T017 AppProviders, T018→T019 store, T020→T021 isModalOpen, T022 NETWORK_COLORS
```

## Implementation Strategy

### MVP (User Story 1)

Setup → Bloque A → integración → Bloque B → integración → US1: el usuario puede definir su marca y
recuperarla tras recargar. Validar con T051 antes de seguir.

### Incremental Delivery

US2 (redes) completa los datos; US3 hace visible el bloqueo (requisito de seguridad de la feature);
US4 lo hace verificable por agente; US5 añade copia de seguridad. Cada historia añade sus e2e al
archivo serial `brand-kit.spec.ts`.
