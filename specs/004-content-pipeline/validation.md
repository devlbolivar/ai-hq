# Validación: 004-content-pipeline (T081)

Resultados automáticos del cierre y protocolo de la validación manual de los criterios que solo se
pueden juzgar a mano: SC-001 en las 5 redes, SC-004 tras reiniciar el servidor, los 30 s / 60 fps de
SC-007 con el tablero abierto y 200 tareas, y SC-008 con el ratón real. La feature se cierra cuando
todos los escenarios están en ✅ o sus desviaciones están anotadas y aceptadas.

## Entorno

Usa una base temporal para no tocar la habitual y bórrala al terminar:

```bash
AI_HQ_DB=/tmp/ai-hq-validacion-004.sqlite pnpm dev   # web http://localhost:5173 + servidor :8787
rm /tmp/ai-hq-validacion-004.sqlite                  # al terminar
```

`window.__AIHQ__` (`fps`, `contentTasks()`, `taskPhase(id)`) solo existe fuera de la build de
producción: con `pnpm dev` está disponible en la consola.

| Campo                                 | Valor |
| ------------------------------------- | ----- |
| Fecha                                 |       |
| Commit (`git rev-parse --short HEAD`) |       |
| Equipo (modelo, CPU, GPU)             |       |
| Sistema operativo                     |       |
| Resolución y escala de pantalla       |       |
| Navegador (versión)                   |       |
| Node (`node --version`)               |       |

Leyenda: ✅ cumple · ⚠️ cumple con observaciones · ❌ no cumple · — no probado.

Preparación común: con el brand kit completo (marca y las 5 redes activas con handle, objetivo,
frecuencia y formatos), la oficina sin pausar y el tablero abierto (`B`).

## Escenarios

| #   | Historia / criterio | Qué hacer | Resultado esperado | Resultado | Notas |
| --- | ------------------- | --------- | ------------------ | --------- | ----- |
| 1   | US1-1 | Abrir la app con la base nueva y pulsar `B` | 8 columnas vacías, «Por estado» marcado, «Nueva tarea»; no hay tareas de ejemplo | | |
| 2   | US1-2–US1-5 | `N` → solo título, Instagram, Reel → «Guardar»; otra con brief y pilar | La primera en «Idea» con prioridad media; la segunda en «Brief»; al cambiar de red el formato se vacía | | |
| 3   | US1-6, US1-7 | «Por red»; recargar | 5 columnas con el estado en cada tarjeta; tras recargar, las mismas tareas | | |
| 4   | US2-1, US2-2, SC-008 | Arrastrar la tarjeta en «Brief» por encima de varios personajes y soltarla sobre el Scriptwriter | Cada personaje bajo el puntero se resalta con «Asignar a <Nombre>»; al soltar, el Scriptwriter empieza a caminar en < 1 s | | |
| 5   | US2-3, US2-4 | Esperar sin tocar | «Redactando» → «En revisión» con la versión 1 «Simulado»; el agente va a la pizarra y vuelve a su rutina | | |
| 6   | US2-5–US2-7 | Soltar una «Idea» sobre un agente; una segunda tarea sobre el agente ocupado; con TikTok desactivada, una tarea de TikTok | Motivo en el aviso del tablero en cada caso («Completa el brief…», «… está ocupado con «…»», «Red no disponible: …»); nadie se mueve | | |
| 7   | US2-8 | Recargar mientras una tarea está en «Redactando» | El mismo agente vuelve a su escritorio y termina | | |
| 8   | US3, SC-006 | Abrir la tarea en revisión → «Pedir cambios» «Hook más corto» → esperar → «Aprobar» | Vista previa de teléfono con el color de la red; la versión 2 incluye «Cambios aplicados: Hook más corto»; queda «Aprobada» | | |
| 9   | US3-3, FR-021 | Aprobar una tarea con incumplimientos (p. ej. un post de X con más de 280 caracteres en el brief) | `alertdialog` que lista cada incumplimiento con campo, valor y límite; «Aprobar igualmente» | | |
| 10  | US3-8 | Con la revisión abierta, pulsar `Space`, `1`, `B`, `N`; luego `Esc` dos veces con «Pedir cambios» abierto | Los atajos no actúan sobre la oficina; cada `Esc` cierra solo el diálogo de arriba | | |
| 11  | US4 | Arrastrar una «Idea» a «Aprobada»; una tarea en revisión a «Aprobada»; mover otra con el teclado («Mover…», flechas, `Enter`) | Motivo y la tarjeta se queda; aprobada; el movimiento por teclado abre el mismo diálogo | | |
| 12  | US5 | En la aprobada: «Copiar», «Exportar .md», «Programar» mañana, «Marcar publicada» con `https://example.com/p/1` | «Copiado» y el texto pegado es el de la versión aprobada; archivo `ai-hq-<red>-<formato>-<slug>-AAAA-MM-DD.md`; «Programada» con la fecha; «Publicada» con el link | | |
| 13  | US6 | Tarea del Trend Scout en revisión → «Pasar a…» Scriptwriter con una nota | El Trend Scout no aparece en la lista; la versión 2 tiene «Parte de la versión 1 de Trend Scout» | | |
| 14  | FR-040, FR-041 | «Exportar JSON» con una tarea en «Redactando»; borrar una tarea; «Importar JSON» con el archivo | Pregunta «¿Sustituir el brand kit y todas las tareas (n)?»; vuelve la tarea borrada; la que se redactaba vuelve «Bloqueada» con «Importada mientras se redactaba: pulsa Reintentar» | | |
| 15  | SC-004 | Parar `pnpm dev` y arrancarlo con la misma base; recargar | Todas las tareas con sus versiones, feedback, handoffs e historial, idénticas | | |

## Mediciones

| Criterio | Protocolo | Valor | Cumple |
| -------- | --------- | ----- | ------ |
| SC-001 | Para cada red (Instagram Reel, TikTok Short, YouTube Video, LinkedIn Post, X Hilo): con el brief escrito de antemano en un texto aparte, cronometrar desde pulsar «Nueva tarea» hasta ver «Copiado» (crear pegando el brief, soltar sobre un agente, esperar la revisión, aprobar, copiar). Objetivo < 2 min por red | IG: · TT: · YT: · LI: · X: | |
| SC-007 | Importar 200 tareas (archivo de `apps/web/e2e/support/contentTasks.ts` o `tasksExport(200, …)`), abrir el tablero, activar la patrulla (`__AIHQ__.test.patrol(true)`), seleccionar un agente con `1` y anotar `__AIHQ__.fps` cada segundo durante 30 s con el panel de rendimiento del navegador | Mínimo: | |
| SC-008 | Soltar 10 tarjetas sobre agentes en movimiento con el ratón; anotar cuántas se asignan al agente bajo el puntero y si empieza a caminar en < 1 s | n/10 | |

## Resultados automáticos (cierre de la feature)

Registrados el 2026-11-29 sobre la rama `004-content-pipeline` (Node 26.13.1, macOS).

| Comando | Resultado |
| ------- | --------- |
| `pnpm lint` | ✅ sin errores |
| `pnpm typecheck` | ✅ domain, shared, server y web (incluido `tsconfig.node.json`) |
| `pnpm test` | ✅ 124 archivos, 1764 tests (línea base de la 004: 94 archivos, 1150 tests) |
| `pnpm test:coverage` | ✅ líneas: `packages/domain/src/content` 100 %, `packages/shared/src` 100 %, `apps/server/src/content` 100 %, `db` 95,1 %, `exchange` 97,6 % (global 99,7 %) |
| `pnpm e2e --workers=3` | ✅ 93 tests en 5,0 min (`chromium` → `brand-kit` → `content` → `perf`) |
| Perf aislado (`--project=perf --no-deps`) | ✅ pan/zoom/hover 60–61 fps; 6 agentes caminando 60–61 fps; tablero abierto con 200 tareas y 6 agentes caminando 60–61 fps (10 muestras de 1 s) |

Re-ejecutados el 2026-11-30 sobre `004-amendments` tras las enmiendas y el endurecimiento:

| Comando | Resultado |
| ------- | --------- |
| `pnpm lint` · `pnpm typecheck` | ✅ sin errores |
| `pnpm test:coverage` (mismas suites que `pnpm test`) | ✅ 124 archivos, 1805 tests; líneas: `packages/domain/src/content` 100 %, `packages/shared/src` 100 %, `apps/server/src/content` 100 %, `db` 95,3 %, `exchange` 100 % (global 99,7 %) |
| `pnpm e2e --workers=3` | ✅ 93 tests en 4,8 min |
| Perf aislado | ✅ pan/zoom/hover 60–61 fps; 6 agentes 60–61 fps; tablero + 200 tareas 60–61 fps |

Cobertura automática de los criterios: SC-002 (8 × 10 pares no válidos en el dominio y por HTTP),
SC-003 (batería de reglas por red y formato en el dominio), SC-004 (ida y vuelta de 200 tareas al
máximo en shared y servidor; recarga en e2e), SC-005 (sin copiar/exportar fuera de aprobada en
dominio, web y HTTP), SC-006 (e2e US3), SC-007 (perf: 10 s ≥ 50 fps con el tablero y 200 tareas),
SC-008 (e2e: una tarjeta sobre cada uno de los 6 agentes, con la oficina en pausa al soltar y el
«< 1 s» medido desde la reanudación).

## Desviaciones y decisiones pendientes

- **Decidido el 2026-11-30 (T079-01)**: el import restaura tareas aprobadas, programadas o
  publicadas tal como estaban en el archivo; restaurar una copia propia es una acción explícita del
  usuario con confirmación por secciones (plan.md, Constitution Check, III). Anotado en FR-040.
- **Decidido el 2026-11-30 (T079-06)**: «Exportar JSON» es una copia de seguridad privada con todas
  las versiones y queda exceptuada de FR-033/SC-005, que se refieren a «Copiar» y «Exportar .md/.txt»
  (solo la versión aprobada). No es exportación pública según la constitución III; no se enmienda.
- **Decidido el 2026-11-30 (SC-004)**: «… se recupera idéntico tras recargar la página, tras
  reiniciar el servidor y tras exportar e importar, salvo el bloqueo de FR-041 en las tareas que
  estaban en Redactando». Aplicado en spec.md.
- Riesgos bajos de T079, resueltos el 2026-11-30 en la rama `004-amendments` (TDD):
  - T079-02 (Codex): las revisiones son monótonas y no se reutilizan. Migración `user_version 3` con
    la tabla de una fila `content_task_revision_floor` y un disparador al borrar (data-model.md,
    "Persistencia"). Desviación del plan, aceptada: un valor derivado del reloj o del máximo de la
    tabla no basta (con el tablero vacío se pierde el máximo; el reloj puede repetirse o retroceder).
  - T079-04 (Codex): el import exige el margen de las acciones que quedan (en revisión, 6 191 bytes
    para aprobar o rechazar; en Redactando, `VERSION_RESERVE_BYTES` sin el bloqueo previo). Las filas
    ya guardadas se leen con el máximo original (data-model.md, "Tamaños").
  - T079-07 (Claude): la caché de tareas descarta una respuesta de escritura o un `stale.current` con
    una revisión menor que la que ya tiene.
  - T079-12 (Codex + Claude): un único predicado `isPublicationUrl` en `@ai-hq/domain` (http/https
    absoluta, ≤ 2048, aceptada por `new URL`, hosts numéricos solo como IPv4 canónica); lo usan
    shared, el servidor y `PublishDialog`. El servidor ya no recorta el link de `publish`: uno con
    espacios alrededor se rechaza (la web ya lo recortaba).
  - Sigue abierto, por diseño: T079-10 (el borrador simulado solo declara el feedback en sus notas,
    FR-015); desaparece con la IA real de la 005.
- En pantallas de 1280 px el tablero muestra unas 3 columnas a la vez y se desplaza en horizontal:
  arrastrar entre columnas lejanas obliga a desplazar; «Mover…» es la alternativa (FR-032).
- `pnpm install --offline` termina con `ERR_PNPM_IGNORED_BUILDS` (script de esbuild, pnpm 12); los
  `node_modules` quedan completos y no hace falta el script (binario por dependencia opcional).
- `Tab` con el foco en la página sigue ciclando agentes (decisión pendiente del usuario, heredada).
- Validación manual de la 002 y la 003 (sus `validation.md`): pendiente del usuario, sin cambios.
