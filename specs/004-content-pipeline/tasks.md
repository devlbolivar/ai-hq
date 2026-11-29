---

description: "Task list for 004-content-pipeline"
---

# Tasks: Content pipeline (tareas de contenido)

**Input**: Design documents from `/specs/004-content-pipeline/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Status**: Approved (2026-11-28, aprobado por el usuario tras `/speckit-tasks`); ajustado tras `/speckit-analyze` (2026-11-29, cruzado con Codex: solo tareas, plan y contratos, sin cambios de spec). Siguiente paso:
`/speckit-implement` desde T001.

**Tests**: OBLIGATORIOS (constitución, principio II — TDD). Cada tarea `RED` escribe tests que DEBEN
fallar antes de su tarea `GREEN`. Commits: `test:` (RED) → `feat:` (GREEN) → `refactor:` (opcional).

**Organization**: tareas agrupadas por historia de usuario para implementar y probar cada una por
separado.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: se puede hacer en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: historia a la que pertenece (US1–US6)
- **(Codex)**: tarea delegada a Codex (`gpt-6.2-sol`, esfuerzo `medium`) en un worktree propio
  (`../ai-hq-codex-<x>`, rama `codex/<x>`, `pnpm install --offline`, `-s workspace-write`, sin
  `--add-dir`). **Bloque A** = `packages/domain/src/content/*` y `packages/domain/test/content/*`;
  **Bloque B** = `packages/shared/src/*` y `apps/server/src/*` con sus tests (salvo los `index.ts` y
  `main.ts`). La API está fijada en contracts/domain-api.md y contracts/http-api.md. Codex no toca
  `specs/`, `tasks.md`, los `index.ts` de los paquetes, `main.ts`, `apps/web` ni archivos fuera de su
  bloque; entrega un bundle verificado en `/tmp/codex-<x>.bundle` (tests, lint y typecheck en verde en
  el worktree) y Claude integra con `git merge --no-ff -m "merge: integrate Codex …"` y marca sus
  casillas en ese commit (excepción acordada con el usuario a la regla de AGENTS.md de marcar en el
  commit `feat:`/`refactor:`, porque Codex no edita `tasks.md`).
- **RED / GREEN**: RED = tests que fallan; GREEN = mínimo código para pasarlos
- **Hecho** = tests de la tarea en verde + `pnpm lint && pnpm typecheck` sin errores + casilla marcada

## Path Conventions

Monorepo pnpm (plan.md): `packages/domain/{src,test}/content`, `packages/shared/{src,test}`,
`apps/server/{src,test}`, `apps/web/{src,test,e2e}`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: partir de una línea base en verde (constitución: no se empieza con tests en rojo). Sin
dependencias nuevas (plan).

- [x] T001 Baseline on the `004-content-pipeline` branch: `pnpm install --offline`, then `pnpm lint && pnpm typecheck && pnpm test` green (Vitest alone, never alongside e2e); record the counts in the session notes; no code change
> Baseline (Claude, 2026-11-29): `pnpm install --offline` stops with `ERR_PNPM_IGNORED_BUILDS` (esbuild build script, pnpm 12) but the existing `node_modules` is complete; lint, typecheck and `pnpm test` green — 94 files, 1150 tests.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: dominio de las tareas (Bloque A), contratos y servidor (Bloque B), estado y teclado del
tablero en la web, capa de datos y proyecto e2e. Lo necesitan todas las historias.

**⚠️ CRITICAL**: la UI consume el dominio (A) y la API (B). Mientras Codex hace el A, Claude hace
T018–T022; mientras hace el B, Claude hace T040–T042.

### Bloque A — dominio puro (Codex)

- [x] T002 [P] (Codex) Define the content types in `packages/domain/src/content/types.ts` per data-model.md (type-only, no runtime code: committed inside the first `test:` commit of T003, whose tests need them to compile) — `TaskStatus`, `Priority`, `ContentTask` (data-model.md `ContentTask.id` (UUID v4), `ContentTask.title`, `ContentTask.brief`, `ContentTask.platform`, `ContentTask.format`, `ContentTask.pillar`, `ContentTask.priority`, `ContentTask.status`, `ContentTask.assigneeId`, `ContentTask.blocked`, `ContentTask.outputs`, `ContentTask.approvedVersion`, `ContentTask.feedback`, `ContentTask.handoffs`, `ContentTask.dueDate`, `ContentTask.tags`, `ContentTask.schedule`, `ContentTask.published`, `ContentTask.history`, `ContentTask.createdAt`, `ContentTask.updatedAt`), `Blocked` (`Blocked.reason` incl. `'imported'`, `Blocked.missing`), `Feedback` (`Feedback.kind`, `Feedback.text`, `Feedback.version`), `Handoff` (`Handoff.note`, `Handoff.fromVersion`), `Transition` (`Transition.from`, `Transition.to`, `Transition.at`), `DraftVersion` (`DraftVersion.version`, `DraftVersion.source`, `DraftVersion.basedOn`, `DraftVersion.notes`, `DraftVersion.violations`, `DraftVersion.createdAt`), `DraftOutput` (4 kinds; `text` with `aspectRatio: AspectRatio | null`), `AspectRatio` (`'9:16' | '4:5' | '1:1' | '16:9'`), `PlatformRule`, `Violation`, `TaskCommand` (`busy: BusyAgents`, `produce.draft` nullable), `BusyAgents`, `GateResult`, `Rejection`, `RejectionCode`, `TaskInput`, `NormalizedTaskInput`, `DraftRequest` (with `handoff`), `ProvisionalDraft`, `TaskIssue`, `DraftIssue` — all `readonly`
- [x] T003 [P] (Codex) RED: catalog tests in `packages/domain/test/content/catalog.test.ts` — `TASK_STATUSES` column order, Spanish `STATUS_LABELS` and `PRIORITY_LABELS`, `PRIORITIES` order, `TASK_LIMITS` values (incl. `taskBytes` = 153 600, data-model.md "Tamaños"), `TASK_MAX_BYTES`, `DRAFT_MAX_BYTES` = 49 152, `VERSION_RESERVE_BYTES` = 81 920, `DRAFT_LIMITS` = data-model.md "Validez estructural" (incl. `durationSec` ≤ 86 400, ≤ 400 slides, `notes`), `DRAFT_KIND` mapping of the 7 formats, `DEFAULT_ASPECT_RATIO` per format (contracts/domain-api.md "Catálogo")
- [x] T004 (Codex) GREEN: implement `packages/domain/src/content/catalog.ts`
- [x] T005 [P] (Codex) RED: text tests in `packages/domain/test/content/text.test.ts` — `countGraphemes` (ASCII, accents NFC/NFD, `👨‍👩‍👧‍👦` = 1, flags, newlines count); `extractHashtags`/`countHashtags` per the regex of research R8 (`#café_2`, `#1`, repeated tags counted each time, `a#b`, `##`, URL fragments excluded, list `hashtags` added, YouTube sums title + caption); `publishedFields` per kind (hashtags appended after a blank line to the field that carries them, one field per thread post, YouTube `title` + `description`); `taskByteSize` equals `new TextEncoder().encode(JSON.stringify(task)).length`
- [x] T006 (Codex) GREEN: implement `packages/domain/src/content/text.ts`
- [x] T007 [P] (Codex) RED: rules tests in `packages/domain/test/content/rules.test.ts` — `PLATFORM_RULES` equals the FR-019 table (data-model.md "Reglas: valores y fuentes", `PlatformRule.textMax`, `PlatformRule.hashtagsMax`, `PlatformRule.durationMaxSec`, `PlatformRule.slides`, `PlatformRule.posts`, `PlatformRule.aspectRatios`); for every network × format and every rule: one case at the limit (no violation), one just above/below (violation with `Violation.rule`, `Violation.field`, `Violation.actual`, `Violation.limit` and Spanish `Violation.message`), and "—" rows never produce that violation (SC-003); violation order of contracts/domain-api.md; thread posts by index (`posts.3`); lengths measured on `publishedFields` (a 280-grapheme X post plus its hashtags violates); ratio checked only when the draft ratio is not null (Instagram Post `text` with `4:5` ok, `9:16` violation); "todos" ratio rows have no rule
- [x] T008 (Codex) GREEN: implement `PLATFORM_RULES` and `checkDraft` in `packages/domain/src/content/rules.ts`
- [x] T009 [P] (Codex) RED: draft tests in `packages/domain/test/content/draft.test.ts` — `validateDraftOutput` boundaries of data-model.md "Validez estructural" (each field just inside / just outside, wrong `kind` for the format, total ≤ 12 000 graphemes); `buildProvisionalDraft`: deterministic (same request → deep-equal), right `kind` per `DRAFT_KIND`, passes `validateDraftOutput` and `checkDraft` (no violations) for all 15 network × format pairs, returns `{ content, notes }` with the `notes` of data-model.md (`DraftVersion.notes`: "[Borrador simulado de <agente>]", the latest feedback literally as "Cambios aplicados: …" plus "Cambios anteriores mantenidos: k", "Parte de la versión n de <agente>: …" and "Nota: …" only in a handoff round, including an empty note), notes within their limits with 19 feedbacks of 1000 characters, notes never inside `content`, no digits/percentages/quotes not present in the request (battery of 10 tasks; constitución V), does not mutate the request (FR-015)
- [x] T010 (Codex) GREEN: implement `validateDraftOutput` and `buildProvisionalDraft` in `packages/domain/src/content/draft.ts`
- [x] T011 [P] (Codex) RED: task tests in `packages/domain/test/content/task.test.ts` — `validateTaskInput` per field limit (data-model.md `ContentTask.title`, `ContentTask.brief`, `ContentTask.pillar`, `ContentTask.tags`, `ContentTask.dueDate`, `ContentTask.format` ∈ network), all issues together in form order, pillar from `ctx.pillars` or the previous copy; `normalizeTaskInput` trims and drops empty tags, duplicate tags rejected case-insensitively; `createTask` → `idea` without brief or pillar and `brief` with both, priority `med` default, history `[{from: null}]` (FR-001–FR-003); `editTask` editability per status (FR-005, `not_editable`), idea ↔ brief recalculated with a history entry, platform change to a network without the format → issue; `validateStoredTask` covers every invariant of data-model.md "Invariantes" (incl. an illegal `history` jump, `outputs[i].version !== i + 1`); `editTask` → `task_too_large` above `TASK_MAX_BYTES`; `isCanonicalTask`
- [x] T012 (Codex) GREEN: implement `packages/domain/src/content/task.ts`
- [x] T013 [P] (Codex) RED: state machine tests in `packages/domain/test/content/stateMachine.test.ts` — every row of contracts/domain-api.md "Tabla de transiciones" (result and every field it sets: `ContentTask.assigneeId`, `ContentTask.blocked`, `ContentTask.outputs`, `DraftVersion.basedOn`, `DraftVersion.violations`, `ContentTask.approvedVersion`, `ContentTask.feedback`, `ContentTask.handoffs`, `ContentTask.schedule`, `ContentTask.published`, `ContentTask.history`, `ContentTask.updatedAt`); the full 8 × 10 matrix of invalid pairs → `invalid_transition`; each guard alone (`brief_incomplete`, `agent_busy` incl. a blocked drafting task and `request_changes` when the assignee took another task meanwhile, message "<Agente> está ocupado con «<tarea>»", `unknown_agent`, `same_agent`, `generation_blocked` with `missing`, `not_blocked`, `blocked`, `violations_unconfirmed`, `feedback_required`, `version_limit` at 20, `invalid_draft`, `date_in_past` with yesterday vs today valid, `invalid_date`, `invalid_url`, `text_too_long`, `task_too_large` at 153 600 bytes for every command, and the `VERSION_RESERVE_BYTES` reserve for assign/request_changes/handoff one byte inside and outside); `produce` with a denied gate (and `draft: null`) → ok and blocked without a version; `produce` with `draft: null` and gate allowed → `invalid_draft`; `retry` denied → ok, stays blocked with the new reason; `canProduce`, `canStartRound`, `isHandoffRound`; `publish` clears `schedule`; `rejected`/`published` final (FR-007–FR-009, FR-016–FR-018, FR-021, FR-021a, FR-024–FR-027, FR-036, FR-037; SC-002); `availableMoves` per status (idea → [brief], brief → [idea, drafting], scheduled → [approved, published]); arguments never mutated
- [x] T014 (Codex) GREEN: implement `applyCommand`, `availableMoves`, `REJECTION_MESSAGES` in `packages/domain/src/content/stateMachine.ts`
- [x] T015 [P] (Codex) RED: format and board tests in `packages/domain/test/content/format.test.ts` and `packages/domain/test/content/board.test.ts` — `formatForClipboard`/`formatMarkdown`/`formatPlainText` per `kind` exactly as contracts/domain-api.md "Formato de salida" (fields equal `publishedFields`; thread posts separated by `---` without numbering; `notes` never included), always from `outputs[approvedVersion - 1]` (not the last version), `not_approved` outside approved/scheduled/published (SC-005); `exportFileName` and `slugifyTitle` (accents, symbols, 40 chars, empty → `tarea`); `sortCards` order (FR-029), `isOverdue`, `busyAgents` (agentId → title), `agentName` (`marketingTeam`), `canDelete` (FR-006)
- [x] T016 (Codex) GREEN: implement `packages/domain/src/content/format.ts` and `packages/domain/src/content/board.ts`
- [x] T017 (Codex) Block A wrap-up: coverage of `packages/domain/src/content/**` ≥ 95 % (`pnpm exec vitest run --project domain --coverage`), a `refactor:` pass with tests green, bundle at `/tmp/codex-a.bundle`

### Web foundations en paralelo al Bloque A (Claude)

- [x] T018 RED: store tests in `apps/web/test/state/board.test.ts` — `boardOpen`/`toggleBoard`, `boardView` (`status` | `network`), `taskDialog` (`null` | `{ kind: 'new' }` | `{ kind: 'detail', taskId }`), `dragTaskId`, `dropTargetAgentId`, `taskPhases`; `isModalOpen()` true with any task dialog and false with only the board open (ui-contract "Teclado")
- [x] T019 GREEN: implement those fields and actions in `apps/web/src/state/store.ts`
- [x] T020 RED: in `apps/web/test/input/keyboard.test.ts` and `apps/web/test/input/mouse.test.ts` — `B` toggles the board, `N` opens "Nueva tarea" (and the board); neither acts with a modal open or with focus in `input`/`textarea`/`select`/`contenteditable`; while `dragTaskId` is set the mouse ignores pan, zoom, click and wheel (FR-011, FR-028)
- [x] T021 GREEN: implement in `apps/web/src/input/keyboard.ts`, `apps/web/src/input/mouse.ts` and pass the predicates from `apps/web/src/render/OfficeCanvas.tsx`
- [x] T022 [P] RED→GREEN: `BoardToggle` ("Tablero", `aria-expanded`) and an empty `Board` (`region` "Tablero de contenido", 8 empty columns, "Por estado/Por red" radios, "Nueva tarea") in `apps/web/src/ui/board/BoardToggle.tsx` and `apps/web/src/ui/board/Board.tsx`, with tests in `apps/web/test/ui/board/Board.test.tsx`, both mounted in `apps/web/src/App.tsx` (so T046 can open the board); layout does not cover the team panel, agent panel, "Recentrar", debug toggle, notice or "Brand kit" (ui-contract "Botón y tablero"; FR-028)

### Integración del Bloque A (Claude)

- [x] T023 Merge the Block A bundle (`merge: integrate Codex content domain`), marking T002–T017; RED→GREEN: add the content functions and constants of contracts/domain-api.md to `packages/domain/test/exports.test.ts` and re-export `content/*` from `packages/domain/src/index.ts`; `pnpm exec vitest run --project domain` and coverage of `packages/domain/src/content/**` ≥ 95 %

### Bloque B — contratos y servidor (Codex, después de T023)

- [x] T024 [P] (Codex) RED: shape tests in `packages/shared/test/contentTask.test.ts` — `contentTaskSchema` strict (unknown key → `unknown_key` with path, wrong types → `invalid_shape`), `parseStoredTask` (shape then `validateStoredTask`), `taskInputShapeSchema`/`parseTaskInput` (shape → domain → normalized), `taskPatchShapeSchema`, `draftOutputShapeSchema`/`parseDraftOutput` per `kind`, every command schema strict with `expectedRevision` int ≥ 1, `taskEnvelopeSchema`, `deleteTaskQuerySchema`; `issueSchema` accepts the domain `TaskIssue`/`DraftIssue` codes and `duplicate_id`, `unknown_agent`, `agent_busy`, `task_too_large` (contracts/http-api.md "Esquemas"; data-model.md `ContentTask.status`, `ContentTask.priority`, `ContentTask.platform`, `ContentTask.format`, `DraftOutput`, `AspectRatio`, `Violation.rule`)
- [x] T025 (Codex) GREEN: implement `packages/shared/src/contentTask.ts`
- [x] T026 [P] (Codex) RED: envelope tests in `packages/shared/test/exportEnvelope.test.ts` — v1 files still parse with the 003 rules (existing tests unchanged except the version constant); v2 with `brandKit`, `contentTasks` or both; no section → `missing_section`; unknown section/key → `unknown_key`; `version: 3` → `unknown_version`; tasks: > 200, duplicate ids (`duplicate_id`), unknown agents in `assigneeId`/`agentId`/`fromAgentId`/`toAgentId` (`unknown_agent` with path), two drafting tasks with the same `assigneeId` → `agent_busy` with the path of the second (FR-012); invalid task issues prefixed with `['sections','contentTasks',i,'task',…]`; `parseExportFile` does not transform tasks (FR-041 is applied by the server, T037); `IMPORT_MAX_BYTES` = 33 554 432; round trip of 200 tasks at `TASK_MAX_BYTES` + a full brand kit stays ≤ 30 970 000 bytes and parses identical (FR-040, FR-040a; SC-004)
- [x] T027 (Codex) GREEN: implement v2 in `packages/shared/src/exportEnvelope.ts` (`EXPORT_VERSION = 2`)
- [x] T028 (Codex) RED→GREEN (after T025, T027): response schemas of contracts/http-api.md "Endpoints" (task list, envelope, `transition_rejected`, `generation_blocked`, `stale_revision`, `task_limit`, `invalid_task`, `invalid_tasks`, `generation_failed`, import v2 response) in `packages/shared/src/api.ts` with tests in `packages/shared/test/api.test.ts`
- [x] T029 [P] (Codex) RED: database tests in `apps/server/test/db.test.ts` — `user_version` 0 → 2 on a new database, 1 → 2 keeps the `brand_kit` row, 3 rejected; `content_tasks` columns and index (data-model.md "Persistencia": `content_tasks.id`, `content_tasks.data`, `content_tasks.revision`, `content_tasks.created_at`, `content_tasks.updated_at`); `transaction(fn)` awaits `fn` before committing and rolls back every write when `fn` throws or rejects asynchronously; `createWriteQueue()` runs queued async jobs strictly one at a time, in order, and keeps going after a job fails (research R2, R3)
- [x] T030 (Codex) GREEN: implement in `apps/server/src/db/migrate.ts`, `apps/server/src/db/schema.ts`, `apps/server/src/db/client.ts`
- [x] T031 [P] (Codex) RED: repository tests in `apps/server/test/contentTaskRepository.test.ts` — `list` in `created_at` order, `get`, `insert` (revision 1), `update(task, expectedRevision)` bumps the revision and returns `stale` when it does not match, `remove(id, expectedRevision)`, `replaceAll(tasks)` (revision = previous revision of that id + 1, or 1 if new), `count`; rows with bad JSON, wrong shape, broken invariants or non-canonical data → `invalid` with issues; close and reopen a temp file keeps the tasks (FR-038)
- [x] T032 (Codex) GREEN: implement `createContentTaskRepository(db)` in `apps/server/src/content/repository.ts`
- [x] T033 [P] (Codex) RED: service tests in `apps/server/test/contentService.test.ts` with fake clock and ids — the order of contracts/http-api.md "Servicio" for each command; `produce` on a task that `canProduce` rejects never calls the generator; `retry` with a denied gate → 200 with the updated `blocked`; `request-changes` while the assignee drafts another task → `agent_busy`; two concurrent `assign` of different tasks to the same agent through the write queue → one 200 and one `agent_busy`; gate called with the task network only for assign/produce/retry/request-changes/handoff and its denial mapped to `generation_blocked` (or to a blocked task on produce); `busyAgents` from all tasks; `today` from the local clock; `produce` uses `DraftGenerator` with the `DraftRequest` of contracts/domain-api.md (agent name/role from `marketingTeam`, all feedback, previous version, `handoff` only when `isHandoffRound`, empty note kept) and `parseDraftOutput` (a generator returning an invalid draft → `generation_failed`, task unchanged); two concurrent `produce` with the same revision → one 200 and one `stale_revision`, one version only (FR-016); create/patch read the brand kit pillars; `task_limit` at 200 (FR-004)
- [x] T034 (Codex) GREEN: implement `apps/server/src/content/generator.ts` (`DraftGenerator` returning `ProvisionalDraft`, `createProvisionalDraftGenerator()`) and `apps/server/src/content/service.ts` with the write queue
- [x] T035 [P] (Codex) RED (after T034): route tests in `apps/server/test/contentRoutes.test.ts` with `createApp` — every endpoint of contracts/http-api.md with its success and error bodies; writes without `application/json` → 415; body > 262 144 bytes → 413; unknown id → 404; `DELETE` in drafting → `transition_rejected`, bad `expectedRevision` query → 400; every invalid status × command pair over HTTP → 409 `transition_rejected` with its code (SC-002); a direct request cannot reach approved/scheduled/published without the command (SC-002, SC-005)
- [x] T036 (Codex) GREEN: implement `apps/server/src/content/routes.ts` and extend `createApp({ repository, contentTasks, generator, clock, newId })` in `apps/server/src/app.ts`; `PUT /api/brand-kit` also goes through the shared write queue (existing brand-kit route tests stay green)
- [x] T037 [P] (Codex) RED (after T036): exchange tests in `apps/server/test/exchange.test.ts` — export v2 with both sections and no revisions; import v1 changes only the brand kit; import v2 with only tasks keeps the brand kit; both sections atomic (a failure in the tasks write leaves the kit unchanged, via a failing repository); import response per contracts/http-api.md; drafting tasks stored with `blocked = { reason: 'imported', missing: [], at: clock.now() }` (FR-041) and still ≤ `TASK_MAX_BYTES`; new ids get revision 1 and existing ids previous + 1 (a stale revision from before the import → `stale_revision`); a brand-kit `PUT` sent during an import waits for it (queue); an async failure in the middle of the tasks write rolls back both sections; 413 above 33 554 432 bytes; round trip identical except the FR-041 block (FR-040, FR-040a, FR-041)
- [x] T038 (Codex) GREEN: implement export/import v2 in `apps/server/src/exchange/routes.ts`
- [x] T039 (Codex) RED→GREEN (after T036): `startServer({ port, dbPath })` in `apps/server/src/server.ts` wires the task repository, the provisional generator, `crypto.randomUUID` and the clock, with a test in `apps/server/test/server.test.ts` (`GET /api/tasks` answers `{ tasks: [] }` on a fresh database); Block B wrap-up: coverage of `packages/shared/src/**` and `apps/server/src/**` ≥ 80 %, `refactor:` pass, bundle at `/tmp/codex-b.bundle`. The new shared modules are exposed through a temporary `export * from './contentTask';` at the end of `packages/shared/src/api.ts` (contracts/http-api.md), because Block B does not edit `index.ts`

### Web en paralelo al Bloque B (Claude, solo dominio integrado)

- [x] T040 [P] RED→GREEN: `TaskCard` and `Column` in `apps/web/src/ui/board/TaskCard.tsx` and `apps/web/src/ui/board/Column.tsx` with tests in `apps/web/test/ui/board/TaskCard.test.tsx` — card content of FR-030 (title, network name + `NETWORK_COLORS`, format, priority, assignee, due date with "Vencida", "⚠ n" with `aria-label`, "Bloqueada", "Simulado", status in the network view), `draggable`, time in the current status from `history.at(-1).at` (FR-010), assignee + phase in "Redactando" (FR-014), scheduled date in "Programada" (US5-4), column name with count and `sortCards` order (FR-029)
- [x] T041 [P] RED→GREEN: pure task director in `apps/web/src/state/taskDirector.ts` with tests in `apps/web/test/state/taskDirector.test.ts` — every rule of research R6 and ui-contract "Director de tareas": `work` order for drafting/not blocked/not at desk, none for blocked, `produce` after `DRAFT_WORK_MS` of simulated time and never twice while in flight, no progress with `elapsedMs = 0` (pause), `review` order on drafting → review with phase `working`, `finish` after `PRESENT_MS`, give up after `PRESENT_WAIT_MS` on `NO_FREE_SPOT`, re-issue `work` after a debug order leaves the agent idle, rebuild from tasks after a reload; orders are only the existing 002 `Order`s (work = `activity:'work'`, review = `activity:'review'`, release = `idle`) and release is emitted after `PRESENT_MS`, after `PRESENT_WAIT_MS` and once when the task becomes blocked, verified against the real `stepSimulation` (the agent returns to autonomy) (FR-013, FR-016, FR-018, spec edge cases)
- [x] T042 [P] RED→GREEN: `DraftView` and `PhonePreview` in `apps/web/src/ui/board/DraftView.tsx` and `apps/web/src/ui/board/PhonePreview.tsx` with tests in `apps/web/test/ui/board/DraftView.test.tsx` — each `DraftOutput` kind rendered (data-model.md `DraftOutput`), `figure` "Vista previa en <Red>" with the network color and handle, no official logos (FR-023, constitución VIII)

### Integración del Bloque B (Claude)

- [x] T043 Merge the Block B bundle (`merge: integrate Codex content server`), marking T024–T039; RED→GREEN: add the new shared exports to an exports test and move the temporary `export * from './contentTask'` from `api.ts` to `packages/shared/src/index.ts`; adjust `apps/server/src/main.ts` only if `startServer` needs it; `pnpm dev` serves `GET /api/tasks` through the Vite proxy; coverage of `packages/shared/src` and `apps/server/src` ≥ 80 %; the 003 web import still works with v2 responses (RED first in `apps/web/test/api/brandKit.test.tsx` with a v2 import response, then fix `apps/web/src/api/brandKit.ts` `useImport` to read `brandKit` from it; the confirmation by sections stays in T073–T074)
- [x] T044 RED: API tests in `apps/web/test/api/contentTasks.test.tsx` (MSW handlers for every task endpoint in `apps/web/test/msw/handlers.ts`, default `{ tasks: [] }`) — `useContentTasks`; one mutation hook per command that sends `expectedRevision`, cancels queries and writes the returned task with `setQueryData`; `409 stale_revision` replaces the cached task and returns the reason; `transition_rejected`/`generation_blocked` returned as typed rejections; contract-breaking response → error; no automatic retries; network failure or 5xx → typed `save_failed` that the UI shows as "No se pudo guardar" with "Reintentar" repeating the same mutation (spec edge case; tested in T049)
- [x] T045 GREEN: implement `apps/web/src/api/contentTasks.ts`
- [x] T046 RED: first `apps/web/e2e/content.spec.ts` test — `GET /api/tasks` through the preview proxy answers `{ tasks: [] }` and the "Tablero" button opens the board (fails today: no project). GREEN: Playwright project `content` (`testMatch: content.spec.ts`, serial, `dependencies: ['brand-kit']`), `content.spec.ts` added to the `chromium` `testIgnore`, and `perf` depending on `content` in `apps/web/playwright.config.ts` (check the selection with `playwright test --list`); `contentTasks()`, `taskPhase(taskId)` and `screenPointOfAgent(agentId)` in `apps/web/src/testHook.ts` with tests in `apps/web/test/testHook.test.ts` (research R14; ui-contract "Hook de pruebas")

**Checkpoint**: dominio, contratos, servidor, capa de datos y e2e listos; las historias pueden empezar.

---

## Phase 3: User Story 1 - Crear tareas de contenido y verlas en un tablero (Priority: P1) 🎯 MVP

**Goal**: tablero plegable con vista por estado y por red, crear y editar tareas, persistencia.

**Independent Test**: crear un Reel de Instagram con brief y pilar → columna "Brief" → vista por red →
recargar y sigue igual (US1).

- [x] T047 [US1] RED: form tests in `apps/web/test/ui/board/TaskForm.test.tsx` (MSW) — `dialog` "Nueva tarea"; fields of ui-contract "Formulario de tarea" with counters; formats limited to the network and cleared when the network changes (US1-4); pillars from the saved brand kit with the "Añade pilares en el brand kit" hint (US1-5); save title-only → `idea`, with brief + pillar → `brief` (US1-2, US1-3); 400 issues next to each field and focus on the first (US1-9; data-model.md `ContentTask.title`, `ContentTask.brief`, `ContentTask.tags`, `ContentTask.dueDate`); `Esc` closes; "Guardar" disabled while pending
- [x] T048 [US1] GREEN: implement `apps/web/src/ui/board/TaskForm.tsx` (reuse `ListField` from the 003 for tags) with `validateTaskInput` and the create mutation
- [x] T049 [US1] RED: board tests in `apps/web/test/ui/board/Board.test.tsx` (MSW) — cards from `useContentTasks` in their status column; "Por red" shows 5 columns with the status on each card (US1-6); "Nueva tarea" and `N` open the form; clicking a card opens the detail; empty state on first run (US1-1); a failed save keeps the card and shows "No se pudo guardar" + "Reintentar" (spec edge case)
- [x] T050 [US1] GREEN: wire `Board.tsx` to the query and mount the task dialogs in `apps/web/src/App.tsx` (`BoardToggle` and `Board` are already mounted by T022)
- [x] T051 [US1] RED→GREEN: detail dialog in `apps/web/src/ui/board/TaskDetail.tsx` with tests in `apps/web/test/ui/board/TaskDetail.test.tsx` — edit in idea/brief (completing brief + pillar moves to "Brief", US1-8), only priority/due date/tags after "Brief" (FR-005), old pillar shown as "(ya no está en el brand kit)" (spec edge case), "Borrar tarea" with confirmation, disabled in drafting (FR-006), history list
- [x] T052 [US1] E2E in `apps/web/e2e/content.spec.ts`: `B` opens the board; create "Reel de lanzamiento" (Instagram, Reel, brief, pillar) → "Brief"; title-only task → "Idea"; network view; reload → same tasks; restart is covered by the server tests (US1)
- [x] T053 [US1] Run the `chromium` and `brand-kit` projects with the board button visible and fix any overlap with their click/drag points (FR-028)
> Done (Claude, 2026-11-29): the button inside the brand kit column made it cover the agent panel at 1024 × 600 (003 FR-032 e2e); moved next to "Recentrar" (`ccb2ae8`) and added to that e2e's overlap list; `chromium` + `brand-kit` + `content` green (81 tests).

**Checkpoint**: US1 funciona y persiste por sí sola.

---

## Phase 4: User Story 2 - Asignar una tarea a un agente y verlo trabajar (Priority: P2)

**Goal**: soltar la tarjeta sobre un personaje (o elegir agente) → escritorio → `working` → borrador
simulado → "En revisión" → pizarra; rechazos con motivo.

**Independent Test**: soltar un Reel en "Brief" sobre el Scriptwriter y ver "Redactando" → "En
revisión" con la versión 1 y al agente en la pizarra (US2).

- [x] T054 [US2] RED: canvas drop tests in `apps/web/test/state/drop.test.ts` and `apps/web/test/render/OfficeCanvas.test.tsx` — `dragover` over a character sets `dropTargetAgentId` (ring + "Asignar a <Nombre>" label), off a character clears it; `drop` over a character calls `assign` with its id; a rejection shows the notice with its reason and no agent moves (US2-1, US2-2, US2-5–US2-7; FR-011)
- [x] T055 [US2] GREEN: implement `dragover`/`drop` in `apps/web/src/render/OfficeCanvas.tsx` with `sceneHitTest`, the drop label component in `apps/web/src/ui/board/DropTargetLabel.tsx` and the ring highlight in `apps/web/src/render/drawRing.ts`
> Done (Claude, 2026-11-29): Pixi has no WebGL in jsdom, so the DOM drag and drop lives in `apps/web/src/input/taskDrop.ts` (tested in `test/state/drop.test.ts` instead of an `OfficeCanvas.test.tsx`), the assignment and its rejection notices in `apps/web/src/ui/board/useAssignTask.ts` (tested in `test/ui/board/useAssignTask.test.tsx`) and the white drop ring in `ringColor` (`drawRing.ts`); OfficeCanvas only wires them (covered by T061).
- [x] T056 [US2] RED: director wiring tests in `apps/web/test/state/useTaskDirector.test.tsx` — the store tick runs `directTasks` with the cached tasks, applies its orders through `sendOrder` (forced), sends `produce` once with the cached revision, updates `taskPhases`, and on `produce` → review starts the whiteboard presentation (FR-013, FR-014, FR-016)
- [x] T057 [US2] GREEN: implement `apps/web/src/state/useTaskDirector.ts` and mount it in `apps/web/src/App.tsx`
- [x] T058 [P] [US2] RED→GREEN: agent panel line "Redactando «título»" with the phase (`Camino al escritorio`, `Redactando`, `Bloqueada`, `Presentando en la pizarra`) that opens the detail, in `apps/web/src/ui/AgentPanel.tsx` with tests in `apps/web/test/ui/AgentPanel.test.tsx` (FR-014)
- [x] T059 [P] [US2] RED→GREEN: "Asignar a…" dialog (radiogroup of the 6 agents, busy ones disabled with "Ocupado con «tarea»") opened from the detail (the `MoveMenu` entry is wired in T066) in `apps/web/src/ui/board/AssignDialog.tsx` with tests in `apps/web/test/ui/board/AssignDialog.test.tsx` (FR-011, FR-012, FR-032)
- [x] T060 [US2] RED→GREEN: blocked state in the detail (`alert` with reason, missing list, "Reintentar" → `retry`, "Completar brand kit" opens the 003 form focused on the first gap) in `apps/web/src/ui/board/TaskDetail.tsx` with tests in `apps/web/test/ui/board/TaskDetail.test.tsx` (FR-018)
- [x] T061 [US2] E2E in `apps/web/e2e/content.spec.ts`: complete brand kit with Instagram ready (support `e2e/support/brandKit.ts`); drag the card onto the Scriptwriter (`screenPointOfAgent`) → walks to the desk, "Redactando", then "En revisión" with version 1 "Borrador simulado" and phase "presentando"; an "Idea" card dropped on an agent → reason and nothing moves; second task to the busy Scriptwriter → "ocupado"; TikTok task with TikTok unavailable → "Red no disponible" and nobody moves; reload during "Redactando" → same agent goes back to its desk and finishes (US2); SC-008 battery: one "Brief" task dropped on each of the 6 agents in turn (`screenPointOfAgent`), each assigned to the agent under the pointer and walking (`status` leaves its previous value toward the desk) < 1 s after the drop
> Done (Claude, 2026-11-29): drops are made with the office paused (`?paused=1`) so no agent walks between reading its body position and the drop; SC-008's "< 1 s" is measured from the resume (the assignment round trip happens while paused). The e2e caught that the director needed the task query with the board closed (fixed in `useTaskDirector`).

---

## Phase 5: User Story 3 - Revisar: aprobar, pedir cambios o rechazar (Priority: P3)

**Goal**: diálogo de revisión con vista previa, incumplimientos, historial y las tres decisiones.

**Independent Test**: pedir cambios con "Hook más corto" → versión 2 con el feedback → aprobar (US3).

- [x] T062 [US3] RED: review tests in `apps/web/test/ui/board/ReviewDialog.test.tsx` (MSW) — latest version in `PhonePreview` with "Versión n de m · agente · fecha", violations list or "Cumple las reglas de <Red>", X weighting note on X tasks, version selector, history and the "Notas del borrador" list (US3-1, US3-7); decision buttons disabled while an older version is selected (FR-021a); "Aprobar" without violations → approved (US3-2); with violations → `alertdialog` listing them, confirm/cancel (US3-3; FR-021); "Pedir cambios" requires feedback and sends it (US3-4, US3-5); "Rechazar" with optional reason and confirmation (US3-6); buttons disabled at 20 versions or at the size limit with the reason (FR-026); office shortcuts inert and `Esc` closes only the innermost dialog (US3-8); `stale_revision` notice
- [x] T063 [US3] GREEN: implement `apps/web/src/ui/board/ReviewDialog.tsx` and `apps/web/src/ui/board/FeedbackDialog.tsx`, opened from cards in "En revisión"
- [x] T064 [US3] E2E in `apps/web/e2e/content.spec.ts`: on the task from T061, "Pedir cambios" with "Hook más corto, sin emojis" → back to "Redactando", the agent returns to its desk, version 2 contains "Cambios aplicados: Hook más corto, sin emojis" (PROMPT e2e 2; SC-006) → "Aprobar" → "Aprobada"; another task "Rechazar" with a reason → "Rechazada" and no copy/export (US3)

---

## Phase 6: User Story 4 - Mover tareas arrastrando entre columnas (Priority: P4)

**Goal**: soltar en otra columna = la acción de esa transición; inválidas vuelven con el motivo;
equivalente de teclado.

**Independent Test**: "Idea" → "Aprobada" vuelve con el motivo; "En revisión" → "Aprobada" aprueba
(US4).

- [x] T065 [US4] RED: column drop and move menu tests in `apps/web/test/ui/board/MoveMenu.test.tsx` and `apps/web/test/ui/board/Column.test.tsx` — valid columns highlighted from `availableMoves`; dropping on each valid target opens the same dialog as its button (approve, request changes, reject, assign, "Editar tarea" for idea ↔ brief; schedule, publish and unschedule targets are added in T068–T069 once their dialogs exist) and cancelling leaves the card; invalid drop → reason notice and card unchanged; network view columns are not drop targets; "Mover…" menu lists only `availableMoves` and runs the same actions (US4-1–US4-5; FR-031, FR-032)
- [x] T066 [US4] GREEN: implement drop targets in `apps/web/src/ui/board/Column.tsx` and `apps/web/src/ui/board/MoveMenu.tsx` (incl. the "Asignar a…" entry of T059)
- [x] T067 [US4] E2E in `apps/web/e2e/content.spec.ts`: drag an "Idea" card to "Aprobada" → reason, card stays; drag a review task to "Aprobada" → approved; move a card with the keyboard through "Mover…" (US4)

---

## Phase 7: User Story 5 - Sacar el contenido aprobado y llevarlo a publicado (Priority: P5)

**Goal**: copiar, exportar `.md`/`.txt`, programar, desprogramar y marcar publicada.

**Independent Test**: copiar y exportar una tarea aprobada, programarla para mañana y publicarla con
un link (US5).

- [x] T068 [US5] RED: output tests in `apps/web/test/ui/board/Output.test.tsx` — "Copiar" writes `formatForClipboard` with `navigator.clipboard.writeText` and shows "Copiado"; failure → `CopyFallback` with the selected text (spec edge case); "Exportar .md/.txt" downloads `exportFileName` with `formatMarkdown`/`formatPlainText`; none of them shown before "Aprobada" or in "Rechazada" (US5-1–US5-3; FR-033–FR-035); "Programar" with date ≥ today and optional time (US5-4), "Cambiar fecha" and "Desprogramar" (US5-5), "Marcar publicada" with optional valid link and from "Aprobada" directly (US5-6–US5-8; FR-036, FR-037; data-model.md `ContentTask.schedule`, `ContentTask.published`); column drops and "Mover…" to "Programada" (date dialog), "Publicada" (link dialog) and "Aprobada" from "Programada" (= "Desprogramar") (FR-031)
- [x] T069 [US5] GREEN: implement `apps/web/src/ui/board/OutputActions.tsx`, `ScheduleDialog.tsx`, `PublishDialog.tsx`, `CopyFallback.tsx` in `apps/web/src/ui/board/` and add them to the detail/review dialogs
- [x] T070 [US5] E2E in `apps/web/e2e/content.spec.ts` (clipboard permissions granted): on the approved task, "Copiar" → clipboard text equals the approved version; "Exportar .md" → download named `ai-hq-instagram-reel-…-AAAA-MM-DD.md`; "Programar" tomorrow → "Programada"; "Marcar publicada" with `https://example.com/p/1` → "Publicada" with the link (PROMPT e2e 1 end to end; US5)

---

## Phase 8: User Story 6 - Encadenar agentes con un handoff (Priority: P6)

**Goal**: "Pasar a…" desde la revisión a otro agente libre, que parte de la versión revisada.

**Independent Test**: tarea del Trend Scout en revisión → pasar al Scriptwriter → versión 2 "Parte de
la versión anterior" (US6).

- [x] T071 [US6] RED→GREEN: handoff dialog in `apps/web/src/ui/board/HandoffDialog.tsx` with tests in `apps/web/test/ui/board/HandoffDialog.test.tsx` — current agent absent, busy agents disabled with the reason, optional note, sends `handoff`; history shows the handoff (US6-1–US6-3; FR-027; data-model.md `Handoff.note`, `Handoff.fromVersion`)
- [x] T072 [US6] E2E in `apps/web/e2e/content.spec.ts`: Trend Scout task in review → "Pasar a…" Scriptwriter with a note → "Redactando" assigned to the Scriptwriter, who walks to its desk → version 2 based on version 1 with "Parte de la versión anterior" (US6)

---

## Phase 9: Export / import v2 en la web (FR-040, FR-041)

**Goal**: el botón "Importar JSON" de la 003 entiende el sobre v2 y confirma por secciones.

- [x] T073 RED: tests in `apps/web/test/ui/brandKit/exchange.test.tsx` — "Exportar JSON" saves compact JSON (no indentation; ui-contract "Import/export"); files up to 32 MiB accepted and larger rejected before reading; v1 file → "¿Sustituir el brand kit actual?"; v2 with tasks only → "¿Sustituir todas las tareas (n)?"; both → combined message; after import both queries refresh; parse errors listed without confirmation (FR-040; ui-contract "Import/export")
- [x] T074 GREEN: update `apps/web/src/ui/brandKit/exchange.ts`, `apps/web/src/ui/brandKit/ImportJsonButton.tsx` and `useImport` for the v2 response
- [x] T075 E2E in `apps/web/e2e/content.spec.ts`: export (file has `version: 2`, `brandKit` and `contentTasks`), delete a task, import the file → the task is back; a drafting task imported comes back "Bloqueada" with "Reintentar" (FR-041); importing a 003 v1 export keeps the tasks (PROMPT e2e 3 together with the reload checks of T052/T061)

---

## Phase 10: Polish & Cross-Cutting Concerns

- [x] T076 [P] (Codex) Coverage and refactor pass of Block A after integration fixes: `packages/domain/src/content/**` ≥ 95 % and a `refactor:` pass with tests green (no API change)
- [x] T077 [P] (Codex) Coverage and refactor pass of Block B: `packages/shared/src/**` and `apps/server/src/**` ≥ 80 % and a `refactor:` pass with tests green (no API change)
- [x] T078 Perf: `apps/web/e2e/perf.spec.ts` imports 200 tasks (v2 file built in `apps/web/e2e/support/contentTasks.ts`) and opens the board before measuring (SC-007 smoke: every 1 s sample ≥ 50 fps for 10 s; the 30 s / 60 fps check is manual in T081); run it isolated (`--project=perf --no-deps`)
> Done (Claude, 2026-11-29): warm-up waits until the counter reaches 50 fps (a fixed 1 s caught the start-up of a 200-task page once: samples `6, 61, 61…`); two isolated runs, every sample 60–61 fps.
- [x] T079 (Codex) Final read-only review of `git diff main...HEAD` against spec, contracts and constitution; verify and apply only confirmed findings (TDD for code fixes; any spec.md change stops for user approval)
> Done (Claude, 2026-11-29): Codex reported 15 findings. Fixed with TDD: 03 (director left agents forced at the whiteboard when a presentation was interrupted), 05/13 (approval confirmation pinned to its revision, pending state and error inside it), 08 (stale edit reloads the current values), 09 (FR-026 also on drops and "Mover…"), 11 (404 → `not_found`, removed from the cache, no retries), 14 (violations show field, value and limit), 15 (closed "Mover…" no longer swallows `B`/`N`). Pending the user's decision (spec/constitution): 01 (import restores approvals; justified in plan.md Constitution Check) and 06 (the JSON backup contains unapproved drafts, as FR-040 requires). Not fixed, low impact, recorded in validation.md: 02 (revision reuse after two imports that remove and restore the same id), 04 (crafted import of a task already at the size limit), 07 (a delayed write response can roll the cache back one revision), 10 (simulated drafts only state the feedback in their notes, by design of FR-015), 12 (web and domain URL checks differ on odd hosts such as `https://999.1/`).
- [x] T080 Quality gate: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:coverage && pnpm e2e --workers=3` and isolated perf (long runs under `caffeinate -dims`, Vitest never alongside e2e); record the results
- [x] T081 Write `specs/004-content-pipeline/validation.md` from scratch (quickstart.md only lists the scenarios): the real automatic results plus a manual protocol with setup, start/stop points and evidence for each check — SC-001 for the 5 networks (timer from "Nueva tarea" with a pre-written brief pasted, to "Copiado"), SC-004 after a server restart, SC-007 30 s / 60 fps with the board open and 200 tasks (1 s samples logged), SC-008 — and close the feature with the summary

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (T001)**: sin dependencias.
- **Bloque A (T002–T017)** tras T001; **T018–T022** en paralelo al A (archivos de la web).
- **T023** (integración A) bloquea el **Bloque B (T024–T039)** y la UI que usa el dominio.
- Mientras Codex hace el B, Claude hace **T040–T042** (solo dominio).
- **T043–T046** tras el B.
- **US1 (T047–T053)** → **US2 (T054–T061)** → **US3 (T062–T064)** → **US4 (T065–T067)** (reutiliza los
  diálogos de US2/US3/US5; sus destinos de programar/publicar se activan tras US5) → **US5
  (T068–T070)** → **US6 (T071–T072)** → **Export/import (T073–T075)**.
- **Polish (T076–T081)** al final; T076/T077 pueden empezar en cuanto se integra su bloque.

### Parallel Opportunities

- Codex A (T002–T017) ‖ Claude T018–T022.
- Codex B (T024–T039) ‖ Claude T040–T042.
- Dentro de cada bloque de Codex, los pares RED/GREEN de módulos distintos son independientes.
- T058 ‖ T059 (archivos distintos); T076 ‖ T077 en worktrees separados.

### Parallel Example: mientras Codex hace el Bloque A

```text
Codex:  T003→T004, T005→T006, T007→T008, T009→T010, T011→T012, T013→T014, T015→T016, T017
        (worktree ../ai-hq-codex-a, rama codex/content-domain)
Claude: T018→T019 store, T020→T021 teclado/ratón, T022 BoardToggle + Board vacío
```

### Parallel Example: mientras Codex hace el Bloque B

```text
Codex:  T024→T025, T026→T027, T028, T029→T030, T031→T032, T033→T034, T035→T036, T037→T038, T039
        (worktree ../ai-hq-codex-b, rama codex/content-server)
Claude: T040 TaskCard/Column, T041 taskDirector, T042 DraftView/PhonePreview
```

## Implementation Strategy

### MVP (User Story 1)

Setup → Bloque A → integración → Bloque B → integración → US1: el usuario crea tareas, las ve por
estado y por red y persisten. Validar con T052 antes de seguir.

### Incremental Delivery

US2 da vida al pipeline (asignar y ver trabajar); US3 añade la decisión humana; US4 acelera el tablero;
US5 cierra idea → publicado; US6 encadena agentes; la fase 9 completa la copia de seguridad. Cada
historia añade sus e2e al archivo serial `content.spec.ts`.
