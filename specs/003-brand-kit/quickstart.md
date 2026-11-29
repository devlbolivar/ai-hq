# Quickstart: 003-brand-kit

Guía para comprobar la feature de punta a punta. Contratos en [contracts/](./contracts/) y tipos en
[data-model.md](./data-model.md).

## Requisitos

- Node ^22.22.2, ^24.15 o ≥ 26 (`node:sqlite` con `setReturnArrays` y el rango de jsdom 31; el equipo usa Node 26) y
  pnpm 12.
- `pnpm install` desde la raíz.

## Arrancar

```bash
pnpm dev                 # web (Vite, 5173) + servidor (Hono, 8787); Vite redirige /api al servidor
# base de datos: apps/server/data/ai-hq.sqlite (AI_HQ_DB para cambiarla)
```

## Pruebas automáticas

```bash
pnpm exec vitest run --project domain packages/domain/test/brand    # reglas puras
pnpm exec vitest run --project shared --project server            # esquemas + integración HTTP + SQLite :memory:
pnpm exec vitest run --project web apps/web/test/ui/brandKit        # componentes con MSW
pnpm --filter @ai-hq/web exec playwright test --project=brand-kit --no-deps   # e2e del brand kit (serial)
pnpm lint && pnpm typecheck && pnpm test && pnpm e2e --workers=3    # quality gate
pnpm --filter @ai-hq/web exec playwright test --project=perf --no-deps   # perf aislado (SC-007)
pnpm test:coverage       # umbrales por paquete: domain ≥ 95 %, shared y server ≥ 80 % (falla si no)
```

## Validación manual (resumen; la plantilla completa irá en `validation.md`)

Para no tocar tu base habitual, arranca con una base temporal:
`AI_HQ_DB=/tmp/ai-hq-validacion.sqlite pnpm dev` (bórrala al terminar).

1. **Primera ejecución** (base temporal nueva): abajo a la derecha aparece "Generación
   bloqueada: crea tu brand kit" y el botón "Brand kit" (US3-1).
2. **Completar**: "Completar brand kit" abre el formulario con el foco en Nicho. Rellena la marca y
   activa Instagram con handle `mi.marca`, objetivo Comunidad, 4/semana, Reel y Carrusel, y LinkedIn
   con su perfil completo (SC-001 mide marca + 2 redes). El indicador
   pasa a "Completo"; al guardar, el aviso desaparece en < 1 s y el handle se muestra `@mi.marca`
   (US1-2, US2-2, US2-4, US3-4).
3. **Persistencia**: recarga la página y reinicia `pnpm dev`: todo sigue igual (US1-2, US1-3).
4. **Red a medias**: activa TikTok con handle, objetivo y frecuencia pero sin formatos, y guarda: no hay aviso; TikTok aparece "No disponible:
   formatos preferidos" (US3-3).
5. **Contexto**: selecciona el Copywriter → "Ver contexto": regla de cero invenciones, bloque de marca
   (sin TikTok) y su system prompt, en ese orden (US4-1, US4-2).
6. **Errores**: un link `ejemplo.com` y un pilar repetido → "Guardar" no guarda y marca ambos campos
   (US1-5).
7. **Export/import**: "Exportar JSON" descarga `ai-hq-export-AAAA-MM-DD.json`; cambia el nicho y
   guarda; importa el archivo y confirma: vuelve el nicho original. Importa un `.txt` renombrado a
   `.json`: error y nada cambia (US5).
8. **Servidor caído**: para el servidor y recarga: aviso "no se pudo cargar el brand kit" con
   "Reintentar"; arráncalo y pulsa "Reintentar" (US3-6).
9. **Mediciones**: cronometra el paso 2 con el contenido preparado en un texto aparte (SC-001, < 10
   min); el aviso desaparece < 1 s tras "Brand kit guardado" (SC-006); SC-007 sigue el protocolo de la 002: el
   smoke e2e exige ≥ 50 fps por muestra durante 10 s con el aviso visible, y la validación manual
   observa 30 s a 60 fps con el panel de rendimiento.
10. **Comprobación de generación** (FR-016):
   `curl -s -X POST localhost:8787/api/generation/check -H 'content-type: application/json' -d '{"network":"tiktok"}'`
   → `409` `network_unavailable` mientras TikTok esté a medias.
