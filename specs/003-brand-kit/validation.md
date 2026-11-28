# Validación manual: 003-brand-kit (T072)

Plantilla para registrar la validación manual de [quickstart.md](./quickstart.md), con los criterios
que solo se pueden juzgar a mano (SC-001, SC-006 y los 30 s de SC-007) y la comprobación de SC-002
tras reiniciar el servidor. Rellénala con lo que observes; la feature se cierra cuando todos los
escenarios están en ✅ (o las desviaciones están anotadas y aceptadas).

## Entorno

Usa una base temporal para no tocar la habitual y bórrala al terminar:

```bash
AI_HQ_DB=/tmp/ai-hq-validacion.sqlite pnpm dev   # web http://localhost:5173 + servidor :8787
rm /tmp/ai-hq-validacion.sqlite                  # al terminar
```

`window.__AIHQ__` (FPS y `brandKitState()`) solo existe fuera de la build de producción: con
`pnpm dev` está disponible en la consola.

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

## Escenarios

| #   | Historia / criterio | Qué hacer | Resultado esperado | Resultado | Notas |
| --- | ------------------- | --------- | ------------------ | --------- | ----- |
| 1   | US3-1 | Abrir la app con la base temporal nueva | Abajo a la derecha, encima de «Recentrar»: botón «Brand kit» y aviso «Generación bloqueada: crea tu brand kit» con «Qué falta (9)» plegado | | |
| 2   | US3-2, US1-1 | «Completar brand kit» | Se abre el formulario con el foco en Nicho; indicador «Incompleto» y lista «Qué falta» | | |
| 3   | US1-2, US2-2, US2-4, SC-001 | Rellenar toda la marca (2 ejemplos «sí», 2 «no», 3 pilares, 2 CTAs, 1 palabra prohibida, 1 link, Español) y activar Instagram (`mi.marca`, Comunidad, 4/semana, Reel y Carrusel) y LinkedIn con su perfil completo, cronometrando con el contenido preparado en un texto aparte | El indicador pasa a «Completo» al editar; tiempo < 10 min | | Tiempo: |
| 4   | US3-4, SC-006 | «Guardar» | «Brand kit guardado»; el aviso desaparece en < 1 s sin recargar; el handle se muestra `@mi.marca` | | |
| 5   | US1-2, SC-002 | Recargar la página y abrir el brand kit | Todos los valores, en el mismo orden | | |
| 6   | US1-3, SC-002 | Parar `pnpm dev`, arrancarlo de nuevo con la misma base, recargar | Todo sigue igual, incluidos los datos de una red desactivada | | |
| 7   | US3-3 | Activar TikTok con handle, objetivo y frecuencia pero sin formatos; guardar | No hay aviso; TikTok aparece «No disponible: formatos preferidos» | | |
| 8   | FR-016 | `curl -s -X POST localhost:8787/api/generation/check -H 'content-type: application/json' -d '{"network":"tiktok"}'` | `409` `network_unavailable` con «TikTok: formatos preferidos»; con `instagram`, `200 {"allowed":true}` | | |
| 9   | US4-1, US4-2 | Seleccionar al Copywriter → «Ver contexto» | Regla de cero invenciones, bloque de marca (sin TikTok ni redes inactivas) y su system prompt, en ese orden | | |
| 10  | US4-4 | Editar el system prompt del Copywriter («Editar»), guardar y volver a «Ver contexto» | El contexto termina con el prompt nuevo | | |
| 11  | US1-5 | Link `ejemplo.com` y un pilar repetido; «Guardar» | No se guarda; error junto a cada campo; foco en el primero | | |
| 12  | US2-6 | Frecuencia `22`; «Guardar» | Se rechaza con el motivo junto al campo | | |
| 13  | US1-6, US1-7 | Cambiar algo y pulsar `Esc`; luego `Space`, `1`–`9` y `Tab` con el formulario abierto | Pide confirmar el descarte; los atajos escriben o navegan en el formulario y no actúan sobre la oficina | | |
| 14  | US5-1, US5-3 | «Exportar JSON»; cambiar el nicho y guardar; «Importar JSON» con el archivo y confirmar | Se descarga `ai-hq-export-AAAA-MM-DD.json`; tras importar vuelve el nicho original | | |
| 15  | US5-4, US5-5 | Importar un `.txt` renombrado a `.json` y un archivo > 1 MB | Errores listados sin confirmación; «Archivo demasiado grande (máximo 1 MB)»; nada cambia | | |
| 16  | US3-6 | Parar el servidor (solo el proceso de `apps/server`) y recargar; arrancarlo y pulsar «Reintentar» | Aviso «no se pudo cargar el brand kit» con «Reintentar»; al reintentar vuelve el estado real | | |
| 17  | FR-032 | Ventana de 1024 px, modo depuración (`G`), un agente seleccionado y «Qué falta» desplegado | El aviso no tapa el panel de equipo, el del agente, «Recentrar» ni el interruptor de depuración | | |
| 18  | SC-007 | Con el aviso visible (brand kit incompleto), seleccionar un agente y observar 30 s con el panel de rendimiento | ≥ 60 fps sin caídas perceptibles con la cámara siguiendo | | FPS: |

## Mediciones

| Criterio | Medición | Valor | Cumple |
| -------- | -------- | ----- | ------ |
| SC-001 | Tiempo para completar el brand kit desde cero (marca + 2 redes) | | |
| SC-006 | Tiempo desde «Brand kit guardado» hasta que desaparece el aviso | | |
| SC-007 | FPS mínimo en 30 s con 6 agentes caminando y la cámara siguiendo | | |

## Resultados automáticos (cierre de la feature)

Se rellenan en el cierre (T071) con la salida real de cada comando.

Registrados el 2026-11-28 sobre la rama `003-brand-kit` (Node 26.13.1, macOS, 12 núcleos).

| Comando | Resultado |
| ------- | --------- |
| `pnpm lint` | ✅ sin errores |
| `pnpm typecheck` | ✅ domain, shared, server y web (incluido `tsconfig.node.json`) |
| `pnpm test` | ✅ 94 archivos, 1150 tests (Vitest con `--maxWorkers=50%`) |
| `pnpm e2e --workers=3` | ✅ 82 tests en 3,0 min (proyectos `chromium` → `brand-kit` → `perf`) |
| Perf aislado (`--project=perf --no-deps`) | ✅ pan/zoom/hover 60–61 fps; 6 agentes caminando con la cámara siguiendo 60–61 fps, con el aviso visible |
| `pnpm test:coverage` | ✅ umbrales por paquete cumplidos: `packages/domain/src/brand` 100 % de líneas, `packages/shared/src` y `apps/server/src` ≥ 95 % (global 99,6 %) |

Notas del entorno: dos ejecuciones previas de las e2e quedaron congeladas porque la Mac entró en
reposo («Maintenance Sleep») durante la prueba; la ejecución válida se hizo con `caffeinate -dims`.
Con un worker de Vitest por núcleo, la suite saturaba la máquina y dos tests lentos (uno de la 002)
agotaban su tiempo: por eso `test` y `test:coverage` usan la mitad de los núcleos.

## Desviaciones y decisiones pendientes

- `Tab` con el foco en la página sigue ciclando agentes (decisión pendiente del usuario, ui-contract
  "Teclado"): el botón «Brand kit» se alcanza con el ratón o con `Tab` desde otro control.
