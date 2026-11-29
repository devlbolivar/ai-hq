# Implementation Plan: Content pipeline (tareas de contenido)

**Branch**: `004-content-pipeline` | **Date**: 2026-11-28 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-content-pipeline/spec.md`

## Summary

Las tareas de contenido son agregados que el servidor guarda en SQLite (una fila por tarea con su
documento JSON y una revisión para la concurrencia). Toda la lógica es pura en
`packages/domain/src/content/`: tipos, máquina de estados con guardas y códigos de rechazo, reglas por
plataforma y su validador (grafemas y hashtags), generador provisional determinista de borradores,
formateadores de copia/exportación y orden de las tarjetas. `packages/shared` añade los contratos Zod
de las tareas, de cada comando y del sobre de exportación v2 (acepta v1). `apps/server` expone una API
por comandos (`assign`, `produce`, `approve`, …) que aplica el dominio, pasa por la puerta de
generación de la 003 y produce los borradores con un `DraftGenerator` que la 005 sustituirá por
Claude. `apps/web` añade el tablero plegable (vista por estado y por red), arrastrar y soltar nativo
(también sobre los personajes del canvas), el detalle y la revisión con vista previa de teléfono, y un
`taskDirector` puro que proyecta el estado de las tareas en la oficina (escritorio → `working` →
pizarra). Codex implementa el dominio (bloque A) y shared + servidor (bloque B); Claude, la web, las
e2e y la integración.

## Technical Context

**Language/Version**: TypeScript 5.x (`strict`), Node ^22.22.2, ^24.15 o ≥ 26 (sin cambios)

**Primary Dependencies**: las de la 003, **sin dependencias nuevas** (DnD nativo, `Intl.Segmenter`,
`crypto.randomUUID`, `navigator.clipboard`, `Blob`; research R7–R9)

**Storage**: SQLite (`node:sqlite` + Drizzle `sqlite-proxy`), migración `user_version` 1 → 2 con la
tabla `content_tasks` (research R2); transacción explícita para el import (R3)

**Testing**: Vitest (proyectos `domain`, `shared`, `server`, `web`; cobertura v8 con los umbrales por
paquete de la 003), Testing Library + jsdom + MSW, Playwright (nuevo proyecto `content`)

**Target Platform**: navegador de escritorio moderno (ventana ≥ 1024 px) + servidor Node local

**Project Type**: web app en monorepo pnpm (sin cambios de estructura)

**Performance Goals**: 60 fps con el tablero abierto, 200 tareas y 6 agentes (SC-007); el agente
empieza a caminar < 1 s tras soltar la tarjeta (SC-008); idea → aprobado y copiado < 2 min (SC-001)

**Constraints**: dominio puro; transiciones solo por comandos validados en el servidor; copiar/exportar
solo la versión aprobada; export ≤ 32 MiB con todo al máximo y ≤ 150 KiB por tarea; las e2e de la 001–003 siguen pasando con
el botón del tablero en pantalla

**Scale/Scope**: 1 usuario, ≤ 200 tareas, ≤ 20 versiones por tarea, 6 historias, ~43 requisitos
funcionales, 15 endpoints nuevos

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo se cumple | Estado |
|---|---|---|
| I. Spec primero | Spec aprobada tras `clarify` (2026-11-28); contratos fijados antes de delegar; valores de reglas con fuente y diferencias llevadas al usuario antes de `/speckit-tasks` | ✅ |
| II. TDD | Dominio puro probado primero (≥ 95 %); servidor con integración sobre `:memory:` (≥ 80 %); web con MSW; umbrales por paquete ya en `vitest.config.ts`; `pnpm test:coverage` en el cierre | ✅ |
| III. Humano en el bucle | "Aprobada/Programada/Publicada" solo por comandos del usuario (FR-008); sin `PUT` genérico ni `PATCH {status}` (R10); los formateadores de copia/export exigen versión aprobada (R9); aprobar con incumplimientos pide confirmación (FR-021). El import (FR-040) restaura aprobaciones que el usuario ya dio y exportó; restaurar es en sí una acción explícita del usuario (elige el archivo y confirma qué secciones se sustituyen), como el import del brand kit de la 003; la v1 es local y de un solo usuario, sin otra vía de escritura | ✅ |
| IV. Secretos en el servidor | Sin secretos nuevos; `secrets.spec.ts` sigue verificando el bundle; el generador vive en el servidor | ✅ |
| V. Cero invenciones | `buildProvisionalDraft` solo recompone datos de la tarea, el feedback y la versión de partida (sin cifras ni citas); test que lo verifica; la regla de cero invenciones sigue en el contexto de la 003 para la 005 | ✅ |
| VI. IA detrás de una interfaz | `DraftGenerator` en el servidor; la 004 usa `ProvisionalDraftGenerator` (sin LLM) y valida su salida con `parseDraftOutput` antes de guardar, igual que la 005; ningún test llama a una API externa | ✅ |
| VII. Simplicidad | Sin dependencias nuevas; sin cadenas de handoff planificadas ni imágenes (clarificación Q4) | ✅ |
| VIII. Gráficos originales | Redes con nombre y color propio (`NETWORK_COLORS` de la 003); vista previa de teléfono dibujada con CSS propio, sin logos | ✅ |
| Restricciones técnicas | Hono + Drizzle + SQLite, Zod en `shared`, TanStack Query, MSW, Playwright | ✅ |

### Dependencias nuevas

Ninguna. Alternativas con dependencia descartadas en research: `@dnd-kit` (R7), `twitter-text` (R8).

Resultado del gate: **PASA**. Re-evaluación tras la Fase 1 (data-model y contratos): sigue **PASA**.

## Project Structure

### Documentation (this feature)

```text
specs/004-content-pipeline/
├── plan.md              # Este archivo
├── research.md          # Fase 0
├── data-model.md        # Fase 1 (tarea, borrador, máquina de estados, reglas con fuentes, tamaños)
├── quickstart.md        # Fase 1
├── contracts/
│   ├── domain-api.md    # API content de @ai-hq/domain (fijada antes de delegar el bloque A)
│   ├── http-api.md      # endpoints y esquemas de @ai-hq/shared (fijados antes del bloque B)
│   └── ui-contract.md   # tablero, arrastre, revisión, teclado, director, hook de pruebas
├── checklists/
│   └── requirements.md
└── tasks.md             # Fase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
packages/domain/
├── src/content/                    # NUEVO — Bloque A (Codex)
│   ├── types.ts  catalog.ts        # tipos; límites; estados y columnas; etiquetas
│   ├── text.ts                     # countGraphemes, extractHashtags
│   ├── rules.ts                    # PLATFORM_RULES, checkDraft
│   ├── draft.ts                    # validateDraftOutput, buildProvisionalDraft
│   ├── task.ts                     # validateTaskInput, normalizeTaskInput, createTask, editTask
│   ├── stateMachine.ts             # applyCommand, availableMoves, rejection codes
│   ├── format.ts                   # formatForClipboard, formatMarkdown, formatPlainText, exportFileName
│   └── board.ts                    # sortCards, isOverdue
├── src/index.ts                    # + reexportaciones de content (Claude)
└── test/content/*.test.ts          # Bloque A (Codex); test/exports.test.ts ampliado (Claude)

packages/shared/                    # Bloque B (Codex), index.ts (Claude)
├── src/contentTask.ts              # forma Zod de tarea, borrador, comandos; parseTaskInput, parseDraftOutput
├── src/exportEnvelope.ts           # v2 + v1, IMPORT_MAX_BYTES 32 MiB, parse de contentTasks
├── src/api.ts                      # respuestas de tareas y import ampliado
└── test/*.test.ts

apps/server/                        # Bloque B (Codex) salvo main.ts
├── src/db/migrate.ts  db/schema.ts db/client.ts   # 1 → 2, content_tasks, transaction()
├── src/content/repository.ts       # createContentTaskRepository(db)
├── src/content/generator.ts        # DraftGenerator, ProvisionalDraftGenerator
├── src/content/service.ts          # comandos: lee, aplica dominio, puerta, generador, escribe con revisión
├── src/content/routes.ts           # /api/tasks…
├── src/exchange/routes.ts          # export v2, import v1/v2 atómico
├── src/app.ts  server.ts           # createApp({ repository, contentTasks, generator, clock, newId })
└── test/*.test.ts

apps/web/
├── src/api/contentTasks.ts         # NUEVO: hooks de TanStack Query por comando
├── src/state/store.ts              # + boardOpen, boardView, taskDialog, drag, fases; isModalOpen
├── src/state/taskDirector.ts       # NUEVO: proyección pura tareas → órdenes (R6)
├── src/input/keyboard.ts  mouse.ts # + B, N; ignora gestos durante un arrastre
├── src/render/OfficeCanvas.tsx     # + dragover/drop sobre personajes; resaltado del destino
├── src/ui/board/                   # NUEVO
│   ├── BoardToggle.tsx  Board.tsx  Column.tsx  TaskCard.tsx  MoveMenu.tsx
│   ├── TaskForm.tsx  TaskDetail.tsx  ReviewDialog.tsx  PhonePreview.tsx  DraftView.tsx
│   ├── FeedbackDialog.tsx  HandoffDialog.tsx  ScheduleDialog.tsx  PublishDialog.tsx  CopyFallback.tsx
├── src/ui/AgentPanel.tsx           # + tarea en curso del agente
├── src/ui/brandKit/ImportJsonButton.tsx  exchange.ts   # confirmación por secciones (v2)
├── src/testHook.ts                 # + contentTasks(), dropTaskOnAgent()
├── test/…                          # componentes con MSW; taskDirector puro
└── e2e/content.spec.ts             # NUEVO proyecto 'content' (serial, tras 'brand-kit')

vitest.config.ts                    # sin cambios (umbrales ya por paquete)
apps/web/playwright.config.ts       # + proyecto 'content'; perf depende de 'content'
```

**Structure Decision**: misma estructura del monorepo; nuevo subdirectorio `content/` en dominio y
servidor y `ui/board/` en la web.

## Enfoque de implementación (orden TDD sugerido para `/speckit-tasks`)

1. **Contratos primero** (Claude): data-model y contracts fijados (este plan). Infraestructura mínima:
   proyecto `content` en Playwright con un test humo, `testHook` ampliado.
2. **Bloque A (Codex)**: dominio `content/` según [domain-api.md](./contracts/domain-api.md), TDD,
   cobertura ≥ 95 %, bundle verificado. En paralelo, **Claude**: store (tablero, diálogos, arrastre,
   `isModalOpen`), atajos `B`/`N`, `BoardToggle`, esqueleto del tablero con datos de prueba.
3. **Integración A** (Claude): merge, `domain/index.ts`, `exports.test.ts`.
4. **Bloque B (Codex)**: shared + servidor según [http-api.md](./contracts/http-api.md), integración
   sobre `:memory:`, cobertura ≥ 80 %, bundle verificado. En paralelo, **Claude**: tarjetas, columnas,
   orden, formulario, `MoveMenu`, `taskDirector` puro y sus tests, `PhonePreview`/`DraftView`.
5. **Integración B** (Claude): merge, `shared/index.ts`, `main.ts`/`server.ts`, hooks de TanStack
   Query contra los esquemas reales, MSW handlers de tareas.
6. **Historias de punta a punta** (Claude): US1 → US6 con componentes (MSW) y e2e en
   `content.spec.ts`; arrastre sobre personajes; import/export v2 en la web; perf con 200 tareas.
7. **Cierre**: revisión de Codex en solo lectura de `git diff main...HEAD`, arreglos con TDD, quality
   gate completo + perf aislado, `validation.md`.

US1 (tablero) es el MVP; US2 necesita dominio + servidor + director; US3 y US4 reutilizan los comandos;
US5 necesita los formateadores; US6, el comando `handoff`.

## Complexity Tracking

Sin violaciones. Se mantiene la excepción de la 003 (`apps/server/src/main.ts` fuera de cobertura).
