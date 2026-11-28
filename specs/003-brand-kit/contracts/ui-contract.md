# Contract: interfaz de usuario (feature 003)

Amplía los contratos de UI de la [001](../../001-office-engine/contracts/ui-contract.md) y la
[002](../../002-marketing-team/contracts/ui-contract.md), que se mantienen. Textos en español.

## Ubicación (FR-032)

La 001–002 ocupan: arriba-izquierda panel de equipo, arriba-derecha panel del agente, arriba-centro
etiqueta de hover e indicador de pausa, abajo-izquierda depuración, abajo-centro estado de ruta y
avisos, abajo-derecha "Recentrar". La 003 añade, en una columna **abajo-derecha encima de
"Recentrar"** (`right-4`, ancho ≤ 18 rem):

1. Botón "Brand kit" (siempre visible).
2. Aviso de generación bloqueada (solo si el estado no es `complete`), con la lista de faltas
   **plegada** por defecto (`<details>`) para tapar lo mínimo de la escena.

Las e2e de la 001–002 deben seguir pasando con el aviso visible (base vacía en e2e).

## Controles

| Control | Rol accesible / nombre | Efecto |
|---|---|---|
| Botón "Brand kit" | `button` / "Brand kit" | abre el formulario |
| Aviso | `region` / "Generación bloqueada" | según el estado (tabla siguiente) |
| Lista de faltas del aviso | `list` dentro de `group` "Qué falta" (`<details>`, resumen "Qué falta (N)") | `missingLabels` |
| "Completar brand kit" | `button` | abre el formulario con el foco en el primer hueco |
| "Reintentar" | `button` | repite la carga del brand kit |
| Panel del agente: "Ver contexto" | `button` / "Ver contexto" | abre el diálogo de contexto del agente seleccionado |

| Estado (data-model) | Texto del aviso | Acciones |
|---|---|---|
| `loading` | "Cargando brand kit…" | — |
| `missing` | "Generación bloqueada: crea tu brand kit" | lista de faltas, "Completar brand kit" |
| `incomplete` | "Generación bloqueada: completa el brand kit" | lista de faltas, "Completar brand kit" |
| `invalid` | "Generación bloqueada: el brand kit guardado no es válido" | lista de errores, "Corregir brand kit" (abre el formulario con un borrador vacío), "Importar JSON" (selector de archivo propio: mismo flujo de validación y confirmación que el del formulario) |
| `read_error` | "Generación bloqueada: no se pudo cargar el brand kit" | "Reintentar" |
| `complete` | (sin aviso) | — |

El diálogo de contexto, cuando no hay contexto, muestra **el mismo texto y las mismas acciones** que
el aviso para el estado actual (un componente compartido `BlockedReason`).

## Formulario del brand kit (diálogo modal, FR-030–FR-031)

| Elemento | Rol / nombre |
|---|---|
| Diálogo | `dialog` / "Brand kit" (`<dialog>` con `showModal()`) |
| Indicador | `status` / "Completo" o "Incompleto" (se recalcula al editar, FR-017); con "Incompleto", lista "Qué falta" con `missingLabels` del borrador (US1-1) |
| Nicho, Audiencia, Voz y tono | `textbox` con esos nombres (Audiencia y Voz multilínea), contador |
| Listas | `group` por lista: "Ejemplos «sí»", "Ejemplos «no»", "Pilares de contenido", "CTAs", "Palabras prohibidas", "Links", "Idiomas" |
| Elemento de lista | `textbox` "Pilar 1", "CTA 2", "Ejemplo «sí» 1", "Palabra prohibida 3"; links: "Link 1: dirección" y "Link 1: etiqueta"; botones "Quitar Pilar 1", "Subir Pilar 2", "Bajar Pilar 1" |
| Añadir | `button` "Añadir pilar", "Añadir CTA", … (deshabilitado al llegar al máximo) |
| Idiomas | `combobox` "Añadir idioma" con los idiomas no elegidos; el primero se marca "(principal)" |
| Red | `group` / nombre de la red, con muestra de color (`data-network`) y estado "Lista" / "No disponible: …" / "Inactiva" |
| Activa | `checkbox` / "Usar Instagram" (etc.) |
| Handle | `textbox` / "Instagram: handle" |
| Objetivo | `combobox` / "Instagram: objetivo" (vacío + catálogo) |
| Frecuencia | `spinbutton` / "Instagram: publicaciones por semana" (vacío permitido) |
| Formatos | `group` "Instagram: formatos preferidos" con un `checkbox` por formato de la red |
| Errores | texto junto al campo, enlazado con `aria-describedby`, y `aria-invalid="true"` |
| Advertencias | texto ámbar junto al campo ("Contiene la palabra prohibida «gratis»") |
| Botones | "Guardar", "Cerrar", "Exportar JSON", "Importar JSON" (abre selector de archivo `.json`) |
| Confirmación | `alertdialog`: "¿Descartar los cambios sin guardar?" / "¿Sustituir el brand kit actual?" (avisa si hay cambios sin guardar) con "Confirmar" y "Cancelar" |
| Resultado | `status`: "Brand kit guardado", "No se pudo guardar" + "Reintentar", "Brand kit importado", errores de import en una lista `alert` |

- Al abrir: se refresca el brand kit (`refetch`); mientras llega, el formulario muestra "Cargando…"
  sin campos editables. El borrador se hidrata con esa lectura y el foco se calcula **después**, sobre
  ella: Nicho o, si se abrió desde el aviso o el contexto, `firstMissingField` (la casilla "Usar
  Instagram" si no hay ninguna red activa). Si la lectura falla, "No se pudo cargar" + "Reintentar".
- Solo un modal de la 003 a la vez: "Completar brand kit" desde el contexto cierra el contexto y abre
  el formulario.
- Al guardar con errores: nada se guarda, foco en el primer campo con error (FR-008).
- `Esc` o "Cerrar": cierra; con cambios sin guardar, pide confirmación. Con una confirmación abierta,
  `Esc` solo cierra la confirmación. Al cerrar, el foco vuelve al control que abrió el diálogo o, si ya
  no existe (el aviso desapareció al guardar), al botón "Brand kit".
- "Guardar" e "Importar JSON" se deshabilitan mientras hay una mutación en curso.
- Import: se comprueba el tamaño (≤ 1 MB) y se ejecuta `parseExportFile` en el navegador; un archivo
  inválido muestra sus errores sin pedir confirmación; uno válido pide confirmación y entonces se
  envía.
- Mientras está abierto no actúa ningún atajo ni gesto de la oficina (`Space`, `Esc`, `Tab`, `1`–`9`,
  flechas y `WASD`, `+`/`-`, `0`, `G`, clic, arrastre, rueda).

## Diálogo "Contexto del agente" (FR-021)

| Elemento | Rol / nombre |
|---|---|
| Diálogo | `dialog` / "Contexto de Nombre" |
| Contexto | `textbox` de solo lectura (multilínea) / "Contexto para la IA" con el texto de `buildAgentContext` (se refresca el brand kit al abrir) |
| Bloqueo | si no hay contexto: `BlockedReason` (mismo texto y acciones que el aviso para el estado actual) |
| Cerrar | `button` "Cerrar"; `Esc` cierra |

## Teclado

`isEditorOpen()` pasa a `isModalOpen()` en **teclado y ratón** (`OfficeCanvas` les pasa el mismo
predicado del store): verdadero con el editor de agentes, el formulario del brand kit o el diálogo de
contexto abiertos. Sin otros cambios en los atajos. En particular, `Tab` con el foco en la página
sigue ciclando agentes (US2-4/FR-029 de la 002; el cambio está pendiente de decisión del usuario): el
botón "Brand kit" se alcanza con el ratón o con `Tab` una vez que el foco está en otro control.

## Hook de pruebas (`window.__AIHQ__`, solo en modo e2e)

Se añade `brandKitState(): 'loading' | 'missing' | 'incomplete' | 'complete' | 'invalid' |
'read_error'` para que las e2e esperen a que el estado se estabilice sin depender de textos.
