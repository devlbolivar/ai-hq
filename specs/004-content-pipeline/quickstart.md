# Quickstart: validar 004-content-pipeline

## Requisitos

- Node `^22.22.2 || ^24.15.0 || >=26` (`engines` del `package.json`; el equipo usa Node 26), pnpm del
  `packageManager`.
- `pnpm install` (sin dependencias nuevas en esta feature).

## Desarrollo

```bash
pnpm dev            # web (Vite) + servidor (8787, base apps/server/data/ai-hq.sqlite)
```

La primera ejecución sobre una base de la 003 la migra a la versión 2 (crea `content_tasks`) sin
tocar el brand kit.

## Escenarios

1. **Tablero (US1)**: `B` abre el tablero → "Nueva tarea" (`N`) → título, Instagram, Reel, brief y
   pilar → aparece en "Brief". Cambiar a "Por red" → está en Instagram. Recargar → sigue igual.
2. **Asignar soltando (US2)**: con el brand kit completo e Instagram lista, arrastrar la tarjeta sobre
   el Scriptwriter → se resalta "Asignar a Scriptwriter" → al soltar camina a su escritorio, la tarjeta
   pasa a "Redactando" y, unos segundos después de llegar, a "En revisión" con la versión 1 ("Borrador
   simulado"); el agente va a la pizarra.
3. **Bloqueo (FR-017/018)**: con TikTok desactivada, intentar asignar una tarea de TikTok → rechazo
   "Red no disponible" con lo que falta y nadie se mueve.
4. **Revisión (US3)**: abrir la tarea → "Pedir cambios" con "Hook más corto" → vuelve a "Redactando",
   el agente vuelve al escritorio → versión 2 con "Cambios aplicados: Hook más corto" → "Aprobar".
5. **Arrastre inválido (US4)**: arrastrar una tarjeta de "Idea" a "Aprobada" → vuelve con el motivo.
6. **Salida (US5)**: en la tarea aprobada, "Copiar" → "Copiado"; "Exportar .md" → descarga
   `ai-hq-instagram-reel-<slug>-AAAA-MM-DD.md`; "Programar" mañana → "Programada"; "Marcar publicada"
   con un link → "Publicada".
7. **Handoff (US6)**: tarea del Trend Scout en revisión → "Pasar a…" Scriptwriter → versión 2 "Parte
   de la versión anterior".
8. **Export/import v2 (FR-040)**: "Exportar JSON" del brand kit → el archivo trae `version: 2` con
   `brandKit` y `contentTasks`; importarlo en una base vacía deja el mismo kit y las mismas tareas;
   importar un export de la 003 (v1) solo cambia el brand kit.

## Pruebas

```bash
pnpm exec vitest run --project domain packages/domain/test/content
pnpm exec vitest run --project shared
pnpm exec vitest run --project server
pnpm exec vitest run --project web apps/web/test/ui/board apps/web/test/state/taskDirector.test.ts
pnpm e2e --workers=3                                   # incluye el proyecto 'content'
pnpm --filter @ai-hq/web exec playwright test --project=perf --no-deps   # perf aislado (SC-007)
```

Quality gate de cierre: `pnpm lint && pnpm typecheck && pnpm test && pnpm test:coverage && pnpm e2e
--workers=3` + perf aislado (ver [plan.md](./plan.md)).
