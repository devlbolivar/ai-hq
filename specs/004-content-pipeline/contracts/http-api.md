# Contract: API HTTP y esquemas compartidos (feature 004)

Amplía la API de la 003 (sin cambios en `/api/health`, `/api/brand-kit` ni `/api/generation/check`).
Todos los cuerpos son JSON UTF-8; las escrituras exigen `content-type: application/json` (415 si no) y
un cuerpo ≤ 256 KB (413), salvo `/api/import` (≤ 32 MiB). Cada cuerpo de entrada y salida tiene su
esquema Zod en `@ai-hq/shared`; la web valida las respuestas con esos mismos esquemas. Errores de
forma: `{ error: 'invalid_request', issues: Issue[] }` (400) con el `Issue` de la 003.

| Archivo | Contenido | Responsable |
|---|---|---|
| `packages/shared/src/contentTask.ts` | `taskInputShapeSchema`, `parseTaskInput`, `draftOutputShapeSchema`, `parseDraftOutput`, `contentTaskSchema` (forma estricta de la tarea guardada), `parseStoredTask`, `taskEnvelopeSchema`, esquemas de cada comando | Codex (B) |
| `packages/shared/src/exportEnvelope.ts` | v2 + v1, `EXPORT_VERSION = 2`, `IMPORT_MAX_BYTES = 33_554_432`, `parseExportFile` | Codex (B) |
| `packages/shared/src/api.ts` | respuestas de tareas, errores ampliados, `importResponseSchema` v2 | Codex (B) |
| `packages/shared/src/index.ts` | reexportaciones | Claude |
| `apps/server/src/db/*` | migración 1 → 2, `contentTasksTable`, `transaction(fn)` | Codex (B) |
| `apps/server/src/content/repository.ts` | `createContentTaskRepository(db)` | Codex (B) |
| `apps/server/src/content/generator.ts` | `DraftGenerator`, `createProvisionalDraftGenerator()` | Codex (B) |
| `apps/server/src/content/service.ts` | `createContentService({ repository, brandKit, generator, clock, newId })` | Codex (B) |
| `apps/server/src/content/routes.ts` | rutas `/api/tasks…` | Codex (B) |
| `apps/server/src/exchange/routes.ts` | export v2, import v1/v2 atómico | Codex (B) |
| `apps/server/src/app.ts`, `server.ts` | `createApp` y `startServer` ampliados | Codex (B) |
| `apps/server/src/main.ts` | sin cambios salvo lo que exija `startServer` | Claude |

## Esquemas

- `taskEnvelopeSchema = { task: contentTaskSchema, revision: int ≥ 1 }` — forma de cada tarea en el
  cable.
- `contentTaskSchema`: objeto **estricto** con la forma de `ContentTask` (enums de estado, prioridad,
  red, formato, `kind`, ratio, regla; textos `string`; números enteros). El contenido (límites,
  invariantes) lo comprueba `validateStoredTask` del dominio: `parseStoredTask(input)` = forma →
  dominio, como `parseBrandKit` en la 003.
- `taskInputShapeSchema`: `{ title, brief, platform, format, pillar, priority: string; dueDate: string
  | null; tags: string[] }` estricto; `parseTaskInput(input, ctx)` = forma → `validateTaskInput` →
  `normalizeTaskInput`.
- `taskPatchShapeSchema`: subconjunto opcional de los mismos campos + `expectedRevision`.
- `draftOutputShapeSchema`: unión discriminada por `kind`, estricta; `parseDraftOutput(format, input)`
  = forma → `validateDraftOutput`. El servidor la aplica a toda salida de `DraftGenerator` antes de
  guardar (constitución VI).
- Comandos (todos estrictos, con `expectedRevision: int ≥ 1`):
  `assign { agentId }`, `produce {}`, `retry {}`, `approve { confirmViolations: boolean }`,
  `request-changes { feedback }`, `handoff { toAgentId, note }`, `reject { reason }`,
  `schedule { date, time: string | null }`, `unschedule {}`, `publish { url: string | null }`.

## Endpoints

| Método y ruta | Cuerpo | Éxito | Errores |
|---|---|---|---|
| `GET /api/tasks` | — | 200 `{ tasks: TaskEnvelope[] }` (orden `created_at`) | 500 `read_failed`; 409 `invalid_tasks` con issues si una fila guardada no es válida (la web lo muestra; no se ocultan filas) |
| `POST /api/tasks` | `TaskInput` | 201 `TaskEnvelope` | 400 `invalid_task` issues; 409 `task_limit` |
| `PATCH /api/tasks/:id` | `TaskPatch` | 200 `TaskEnvelope` | 400 `invalid_task`; 404; 409 `transition_rejected` (`not_editable`); 409 `stale_revision` |
| `DELETE /api/tasks/:id?expectedRevision=n` | — | 204 | 404; 409 `transition_rejected` (en drafting); 409 `stale_revision` |
| `POST /api/tasks/:id/assign` | `{ agentId, expectedRevision }` | 200 | 409 `transition_rejected` / `generation_blocked` / `stale_revision`; 404 |
| `POST /api/tasks/:id/produce` | `{ expectedRevision }` | 200 (review, o drafting bloqueada) | 409 `transition_rejected` / `stale_revision`; 500 `generation_failed` si la salida del generador no pasa `parseDraftOutput` (la tarea no cambia) |
| `POST /api/tasks/:id/retry` | `{ expectedRevision }` | 200 | 409 |
| `POST /api/tasks/:id/approve` | `{ confirmViolations, expectedRevision }` | 200 | 409 |
| `POST /api/tasks/:id/request-changes` | `{ feedback, expectedRevision }` | 200 | 400 / 409 |
| `POST /api/tasks/:id/handoff` | `{ toAgentId, note, expectedRevision }` | 200 | 400 / 409 |
| `POST /api/tasks/:id/reject` | `{ reason, expectedRevision }` | 200 | 400 / 409 |
| `POST /api/tasks/:id/schedule` | `{ date, time, expectedRevision }` | 200 | 400 / 409 |
| `POST /api/tasks/:id/unschedule` | `{ expectedRevision }` | 200 | 409 |
| `POST /api/tasks/:id/publish` | `{ url, expectedRevision }` | 200 | 400 / 409 |
| `GET /api/export` | — | 200 sobre v2 (`brandKit` + `contentTasks`), `Content-Disposition` como en la 003 | 500; 409 si el kit o alguna tarea guardada no son válidos |
| `POST /api/import` | sobre v1 o v2 | 200 `{ imported: ('brandKit' \| 'contentTasks')[], brandKit?: StoredState, contentTasks?: TaskEnvelope[] }` | 400 `invalid_export` issues; 413; 415; 500 `write_failed` (nada cambia) |

Cuerpos de error de comandos:
- `409 { error: 'transition_rejected', code: RejectionCode, message }`
- `409 { error: 'generation_blocked', reason, missing: string[], message }`
- `409 { error: 'stale_revision', current: TaskEnvelope }`
- `409 { error: 'task_limit', message }`

## Servicio (orden de cada comando)

1. Parsear el cuerpo (400 si falla). 2. Leer la fila (404). 3. Comparar `expectedRevision` (409
`stale_revision`). 4. Calcular el contexto: `busyAgentIds` desde todas las tareas; `gate =
generationGate(brandKitRepository).check(task.platform)` solo para `assign`, `produce`, `retry`,
`request-changes`, `handoff`; `today` = fecha local del reloj. 5. En `produce`, si el gate permite:
`generator.generate(request)` → `parseDraftOutput` (500 `generation_failed` si falla). 6.
`applyCommand` (409 si rechaza). 7. `UPDATE … WHERE revision = expected` (409 `stale_revision` si 0
filas) y responder la tarea con su nueva revisión. Lectura del agente (nombre y rol) desde
`SEED_AGENTS` de la 002 (las ediciones de agentes no persisten, spec Assumptions).

`POST /api/tasks` y `PATCH` leen los pilares del brand kit guardado (lista vacía si no hay kit o no es
válido) para `validateTaskInput`.

## Import v2

`parseExportFile(text)`:
1. JSON, `format`, `version ∈ {1, 2}` (si no, `unknown_version`).
2. v1: reglas de la 003 (solo `brandKit`, obligatorio).
3. v2: `sections` estricto con `brandKit?` y `contentTasks?`, al menos uno (`missing_section`); claves
   desconocidas → `unknown_key` con path.
4. `contentTasks`: array ≤ 200 de `TaskEnvelope` sin `revision` (`{ task }`) — cada uno pasa
   `parseStoredTask`; ids únicos (`duplicate_id`); `assigneeId`, `agentId`, `fromAgentId`, `toAgentId`
   del catálogo (`unknown_agent`, con path). Tras validar, toda tarea en drafting se guarda con
   `blocked = { reason: 'imported', missing: [], at: <ahora> }` (FR-041).
5. Todos los errores juntos; nada cambia si hay alguno.

> Nota (FR-041): `Blocked.reason` tiene el valor `'imported'` (mensaje "Importada mientras se
> redactaba: pulsa Reintentar") para no inventar un motivo de bloqueo; `retry` la desbloquea si el gate
> lo permite.

Escritura: dentro de `transaction()`: si trae `brandKit`, UPSERT; si trae `contentTasks`, `DELETE FROM
content_tasks` + INSERT de cada tarea con `revision = 1`. Respuesta con el estado de cada sección
importada.

Export: `{ format: 'ai-hq-export', version: 2, exportedAt, sections: { brandKit, contentTasks: [{ task
}] } }` (sin revisiones).
