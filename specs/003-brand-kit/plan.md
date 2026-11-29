# Implementation Plan: Brand kit (contexto de marca)

**Branch**: `003-brand-kit` | **Date**: 2026-11-28 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-brand-kit/spec.md`

## Summary

Primera feature con servidor y estado persistente. Las reglas del brand kit (catálogos, normalización,
validación, completitud por marca y por red, bloque de marca, contexto del agente y puerta de
generación) son funciones puras en `packages/domain/src/brand/`. `packages/shared` define los esquemas
Zod del cable, que delegan la validación en el dominio. `apps/server` pasa de vacío a una app Hono con
SQLite (`node:sqlite` + Drizzle `sqlite-proxy`) que guarda el brand kit como un único documento JSON y
expone `GET/PUT /api/brand-kit`, export/import del sobre "AI HQ export" y el punto de control `POST
/api/generation/check`. `apps/web` añade TanStack Query, el formulario modal, el aviso de generación
bloqueada y "Ver contexto"; los tests de componentes usan MSW. Codex implementa el dominio (bloque A) y
después shared + servidor (bloque B); Claude, la infraestructura, la web, los e2e y la integración.

## Technical Context

**Language/Version**: TypeScript 5.x (`strict`), Node ^22.22.2, ^24.15 o ≥ 26 (`StatementSync.setReturnArrays` desde la
22.16; jsdom 31 exige ese rango; `engines` se actualiza; el equipo usa Node 26)

**Primary Dependencies**: las de la 001–002 más, en `apps/server`: `hono`, `@hono/node-server`,
`drizzle-orm` (y `tsx` y `@types/node` de desarrollo); en `packages/shared`: `zod`; en `apps/web`:
`@tanstack/react-query` (y `msw` de desarrollo). Justificación en la tabla de dependencias

**Storage**: SQLite (archivo `apps/server/data/ai-hq.sqlite`, `AI_HQ_DB`), tabla `brand_kit` de una
fila con el documento JSON (research R4); `:memory:` en tests

**Testing**: Vitest (proyectos `domain`, `web` y nuevos `shared` y `server`; cobertura v8), Testing Library +
jsdom + MSW, Playwright (Chromium; perf con GPU)

**Target Platform**: navegador de escritorio moderno (ventana ≥ 1024 px) + servidor Node local

**Project Type**: web app en monorepo pnpm (frontend + backend + dominio + contratos compartidos)

**Performance Goals**: aviso actualizado < 1 s tras confirmar el guardado (SC-006); 60 fps con el
formulario cerrado y el aviso visible (SC-007, protocolo de la 002)

**Constraints**: dominio puro; misma validación en web y servidor; guardado atómico; import ≤ 1 MB;
ninguna clave ni secreto en el cliente (no hay secretos en esta feature); las e2e de la 001–002 deben
seguir pasando con el aviso en pantalla

**Scale/Scope**: 1 usuario, 1 brand kit (≤ ~60 KB de JSON con todo al máximo), 5 redes, 5 historias,
~35 requisitos funcionales, 5 endpoints

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Cómo se cumple | Estado |
|---|---|---|
| I. Spec primero | Spec aprobada tras `clarify` (2026-11-28); contratos fijados antes de delegar; cada FR se traza a tests | ✅ |
| II. TDD | Dominio puro probado primero; servidor con tests de integración sobre `:memory:`; web con MSW; umbrales **por paquete** en `vitest.config.ts`: `packages/domain/src/**` ≥ 95 %, `packages/shared/src/**` ≥ 80 %, `apps/server/src/**` ≥ 80 % (además del 80 % global); `pnpm test:coverage` forma parte del cierre; `main.ts` excluido (ver Complexity Tracking) | ✅ |
| III. Humano en el bucle | No se genera ni publica contenido; el import sustituye datos solo tras confirmación explícita | ✅ |
| IV. Secretos en el servidor | Sin secretos en esta feature; el cliente solo habla con `/api`; se añade ya el test automatizado del bundle (`secrets.spec.ts`: build con un valor centinela en `ANTHROPIC_API_KEY` y `AI_HQ_SECRET_SENTINEL`, y búsqueda en `dist/`, research R10a) | ✅ |
| V. Cero invenciones | `buildAgentContext` incluye `ZERO_INVENTION_RULE` exactamente una vez para los 6 agentes (tests, SC-005); un campo con la regla literal se rechaza (FR-022) | ✅ |
| VI. IA detrás de una interfaz | Sin LLM; `generationGate` queda listo para que la 005 lo llame antes de `LLMProvider`; todo lo que entra al servidor se valida con Zod | ✅ |
| VII. Simplicidad | Dependencias solo del stack fijado, más `tsx`; sin `drizzle-kit`, `better-sqlite3`, `concurrently` ni librerías de formularios (research R4, R7, R9) | ✅ |
| VIII. Gráficos originales | Redes identificadas por nombre y color propio, sin logos | ✅ |
| Restricciones técnicas | Hono + Drizzle + SQLite, Zod en `shared`, TanStack Query y MSW: exactamente el stack de la constitución | ✅ |

### Dependencias nuevas

| Paquete | Dónde | Problema que resuelve | Alternativa sin dependencia descartada |
|---|---|---|---|
| `hono` | server | router, validación de cuerpos, `bodyLimit`, `app.request` para tests | `node:http` a mano (más código y sin router) — además es stack fijado |
| `@hono/node-server` | server | servir la app Hono en Node | adaptador propio sobre `node:http` (reinventar) |
| `drizzle-orm` | server | ORM fijado; esquema tipado y consultas | SQL a mano con `node:sqlite` (válido hoy, pero la 004+ tendrá tablas relacionales) |
| `zod` | shared | contratos compartidos web/servidor (constitución) | validadores a mano (duplicarían el contrato) |
| `@tanstack/react-query` | web | estado del servidor: carga, error, reintento, caché | `useEffect` + `fetch` a mano (estados de carga/errores frágiles) — stack fijado |
| `msw` (dev) | web | mock de la API en tests de componentes | stubs de `fetch` (no validan el contrato) — stack fijado |
| `tsx` (dev) | server | ejecutar el servidor en desarrollo con paquetes del workspace en TypeScript fuente | `tsc` + build previo de domain/shared, o type stripping de Node (no resuelve imports sin extensión) |
| `@types/node` (dev) | server | tipos de `node:sqlite`, `node:fs`, `node:path`, `process` en el servidor | ninguna: TypeScript no trae los tipos de Node |
| `@types/node` (dev) | web | tipos de `node:os`/`node:path`/`node:fs` en `playwright.config.ts` (base temporal) y `e2e/secrets.spec.ts` (leer `dist/`), en un `tsconfig.node.json` aparte para que `src/` siga sin tipos de Node | `globalThis` con casts (no sirve para importar `node:fs`) |

El driver SQLite es `node:sqlite`, integrado en Node: **no** se añade `better-sqlite3` (nativo).

Resultado del gate: **PASA**. Re-evaluación tras la Fase 1 (data-model y contratos): sigue **PASA**,
sin violaciones.

## Project Structure

### Documentation (this feature)

```text
specs/003-brand-kit/
├── plan.md              # Este archivo
├── research.md          # Fase 0
├── data-model.md        # Fase 1
├── quickstart.md        # Fase 1
├── contracts/
│   ├── domain-api.md    # API brand de @ai-hq/domain (fijada antes de delegar el bloque A)
│   ├── http-api.md      # endpoints y esquemas de @ai-hq/shared (fijados antes del bloque B)
│   └── ui-contract.md   # aviso, formulario, contexto, teclado, hook de pruebas
├── checklists/
│   └── requirements.md
└── tasks.md             # Fase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
packages/domain/
├── src/brand/                     # NUEVO — Bloque A (Codex)
│   ├── types.ts  catalog.ts  normalize.ts  validate.ts  completeness.ts  context.ts
├── src/index.ts                   # + reexportaciones de brand (Claude)
└── test/brand/*.test.ts           # Bloque A (Codex); test/exports.test.ts ampliado (Claude)

packages/shared/                   # Bloque B (Codex), index.ts (Claude)
├── package.json                   # + zod, @ai-hq/domain
├── src/brandKit.ts  api.ts  exportEnvelope.ts  index.ts
└── test/*.test.ts                 # NUEVO proyecto de Vitest 'shared'

apps/server/                       # Bloque B (Codex) salvo main.ts (Claude)
├── package.json                   # + hono, @hono/node-server, drizzle-orm, @ai-hq/shared/domain; scripts dev
├── src/
│   ├── app.ts                     # createApp({ repository, clock })
│   ├── db/client.ts  db/migrate.ts  db/schema.ts
│   ├── brandKit/repository.ts  brandKit/routes.ts
│   ├── exchange/routes.ts         # export / import
│   ├── generation/gate.ts         # generationGate + ruta check
│   ├── server.ts                  # startServer({ port, dbPath }) — Bloque B
│   └── main.ts                    # lee el entorno y llama a startServer (Claude)
└── test/*.test.ts                 # integración con app.request y :memory:

apps/web/
├── vite.config.ts                 # + server.proxy y preview.proxy de /api (AI_HQ_API_URL)
├── playwright.config.ts           # webServer: [servidor :8788 con base temporal, vite preview]
├── src/
│   ├── main.tsx                   # sin cambios de lógica
│   ├── AppProviders.tsx           # NUEVO: QueryClientProvider (QueryClient opcional, para tests)
│   ├── App.tsx                    # + AppProviders, BrandKitButton, GenerationNotice, diálogos
│   ├── api/client.ts  api/brandKit.ts         # NUEVO: fetch + Zod, hooks de TanStack Query
│   ├── state/store.ts             # + brandKitOpen, contextAgentId, isModalOpen
│   ├── input/keyboard.ts, mouse.ts   # isEditorOpen → isModalOpen (mismo predicado del store)
│   ├── render/OfficeCanvas.tsx    # pasa isModalOpen a teclado y ratón
│   ├── render/palette.ts          # + NETWORK_COLORS
│   ├── ui/brandKit/               # NUEVO
│   │   ├── BrandKitButton.tsx  GenerationNotice.tsx  BrandKitDialog.tsx
│   │   ├── draft.ts               # reducer del borrador (puro, testeado)
│   │   ├── ListField.tsx  NetworkFields.tsx  ConfirmDialog.tsx  exchange.ts
│   ├── ui/AgentContextDialog.tsx  # NUEVO
│   ├── ui/AgentPanel.tsx          # + "Ver contexto"
│   └── testHook.ts                # + brandKitState()
├── test/msw/server.ts  test/msw/handlers.ts  test/renderWithClient.tsx   # NUEVO; setup.ts arranca MSW
├── test/ui/brandKit/*.test.tsx  test/api/*.test.ts
├── e2e/brand-kit.spec.ts          # NUEVO: proyecto 'brand-kit' (serial, tras 'chromium')
└── e2e/secrets.spec.ts            # NUEVO: el bundle no contiene el centinela

package.json                        # dev: web + server en paralelo; engines ^22.22.2 || ^24.15.0 || >=26
vitest.config.ts                    # + proyectos 'server' y 'shared'; umbrales por paquete; coverage excluye main.ts
```

**Structure Decision**: misma estructura del monorepo. Se activan por primera vez `apps/server` y
`packages/shared`. La web depende de `shared` (esquemas) y `domain` (reglas para el formulario y el
contexto); el servidor, de ambos; `shared` depende de `domain`.

## Enfoque de implementación (orden TDD sugerido para `/speckit-tasks`)

1. **Infraestructura** (Claude): dependencias y `pnpm install`; proyectos `server`/`shared` de Vitest
   con un test humo; scripts `dev`; proxy de Vite; umbrales de cobertura (el `webServer` doble de
   Playwright va en la integración B, T041, porque necesita `/api/health`). Así Codex encuentra el entorno listo.
2. **Bloque A (Codex)**: dominio del brand kit según [domain-api.md](./contracts/domain-api.md), TDD,
   cobertura ≥ 95 %. En paralelo, **Claude**: MSW en el setup de la web, cliente API con fetch
   (contra los esquemas una vez existan; hasta entonces, su esqueleto y el store/teclado `isModalOpen`),
   `BrandKitButton` y el esqueleto del diálogo.
3. **Integración A** (Claude): merge, `index.ts`, `exports.test.ts`.
4. **Bloque B (Codex)**: shared + servidor según [http-api.md](./contracts/http-api.md), tests de
   integración, cobertura ≥ 80 %. En paralelo, **Claude**: reducer del borrador, `ListField`,
   secciones del formulario, `NetworkFields` y "Ver contexto" (todo sobre el dominio ya integrado).
5. **Integración B** (Claude): merge, `shared/index.ts`, `main.ts`, hooks de TanStack Query contra los
   esquemas reales, aviso (`GenerationNotice`) con los 6 estados, guardado, export/import.
6. **Historias de punta a punta** (Claude): US1 → US5 con tests de componentes (MSW) y e2e en
   `brand-kit.spec.ts` (proyecto `brand-kit`, después de `chromium`); las e2e de la 001–002 corren
   antes con la base vacía y el aviso visible (FR-032); `secrets.spec.ts`; el perf importa un kit
   incompleto para medir con el aviso visible.
7. **Cierre**: tests de cobertura y refactor de los bloques (Codex), revisión final de Codex en solo
   lectura de `git diff main...HEAD`, quality gate completo + perf aislado, `validation.md`.

US1 (guardar) es el MVP; US2 amplía el formulario; US3 necesita completitud y el estado de la consulta;
US4 necesita contexto y el panel del agente; US5 necesita export/import del servidor.

## Complexity Tracking

| Excepción | Por qué | Alternativa descartada |
|---|---|---|
| `apps/server/src/main.ts` fuera de la cobertura | Solo lee `AI_HQ_PORT`/`AI_HQ_DB` y llama a `startServer` (3 líneas); `startServer` sí está cubierto con un puerto efímero, y `main.ts` se ejecuta en cada e2e | Testear `main.ts` lanzando un proceso hijo (lento y frágil para 3 líneas sin lógica) |
