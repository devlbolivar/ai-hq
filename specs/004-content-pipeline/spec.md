# Feature Specification: Content pipeline (tareas de contenido)

**Feature Branch**: `004-content-pipeline`

**Created**: 2026-11-28

**Status**: Approved (2026-11-28, aprobada por el usuario tras `/speckit-clarify`)

**Input**: User description: "004-content-pipeline — Tareas de contenido (PROMPT.md §004). ContentTask {id,
title, brief, platform: instagram|tiktok|youtube|linkedin|x, format:
reel|carousel|story|post|short|video|thread, pillar, priority: low|med|high, status:
idea|brief|drafting|review|approved|scheduled|published|rejected, assigneeId?, outputs: ContentOutput[],
feedback: Feedback[], dueDate?, tags, createdAt, updatedAt}. Kanban por estado + vista por red. Drag &
drop; arrastrar tarjeta sobre un personaje = asignar. Reglas por plataforma en packages/domain (límites
de caracteres, nº máx. de hashtags, duración de video, nº de slides, ratio de aspecto) con validador y
tests; el output que viole reglas se marca antes de review. Flujo: asigno → el agente camina al
escritorio → working → genera → review (camina a la pizarra). Apruebo, pido cambios (feedback, vuelve a
drafting y el agente reescribe usando el feedback) o rechazo. Aprobado → copiar al portapapeles /
exportar (.md, .txt, imágenes de slides 1080x1350 opcional) y marcar scheduled (fecha) → published
(manual, opcional link). Una tarea puede encadenar agentes (Trend Scout → Scriptwriter → Copywriter) vía
handoff. La generación real con Claude es la 005; persistencia en SQLite como la 003; export/import con
el sobre AI HQ export."

## Clarifications

### Session 2026-11-28

Preguntas elegidas cruzando la spec con el análisis independiente de Codex (solo lectura); sus
hallazgos confirmados que no requerían decisión del usuario ya están aplicados en el texto.

- Q: En la 004 todavía no hay IA real; cuando un agente redacta una tarea, ¿de dónde sale el borrador?
  → A: De un generador provisional y determinista en el servidor, detrás de una interfaz que la 005
  sustituirá por Claude; el borrador se marca como "simulado" y una reescritura tras pedir cambios
  refleja el feedback de forma comprobable.
- Q: ¿En qué momentos se aplica el bloqueo de generación de la 003 a una tarea? → A: Al asignar, al
  pedir cambios y al pasar a otro agente (se rechaza sin mover a nadie) y otra vez justo antes de
  producir cada borrador (si falla, la tarea queda "Bloqueada" en "Redactando" con "Reintentar"); crear
  y editar tareas nunca se bloquea.
- Q: ¿Cómo entran las tareas en el archivo de export/import "AI HQ export"? → A: El sobre pasa a la
  versión 2 con las secciones del brand kit y de las tareas; importar acepta archivos v1 (solo brand
  kit) y v2 y sustituye solo las secciones que trae; el límite de import sube a 10 MB (enmendado a 32 MB
  en la sesión del plan) y los límites de
  las tareas garantizan que todo lo exportado se puede reimportar.
- Q: ¿Qué alcance tienen en la 004 el handoff y la exportación de slides como imágenes 1080x1350? → A:
  Handoff manual desde la revisión ("Pasar a…", el agente nuevo parte de la versión revisada); la
  exportación es solo `.md` y `.txt` y las imágenes de slides quedan fuera de la 004.
- Q: ¿Qué reglas por plataforma entran, con qué valores y qué pasa al aprobar un borrador que las
  incumple? → A: Los 5 tipos de regla (texto, hashtags, duración, slides, ratio) con los valores de la
  tabla de FR-019, que el plan verifica con su fuente oficial; cualquier valor que difiera vuelve al
  usuario para aprobación antes de `/speckit-tasks`. Todo incumplimiento se marca y aprobar exige
  confirmación explícita (no bloquea).

### Session 2026-11-28 (plan)

Enmiendas aprobadas por el usuario durante `/speckit-plan`, tras la verificación cruzada con Codex.

- Q: ¿Se actualiza FR-019 con los valores verificados con fuentes oficiales? → A: Sí: FR-019 pasa a la
  tabla verificada (Instagram 5 hashtags, Reel ≤ 1200 s, YouTube ≤ 60 hashtags entre título y
  descripción, LinkedIn vídeo ≤ 900 s, TikTok vídeo ≤ 3600 s, ratios a partir de los rangos oficiales)
  y se quitan las reglas sin fuente oficial (Story: texto y hashtags; YouTube Post: texto y hashtags).
- Q: ¿Qué límites de tamaño garantizan que todo lo exportado se reimporta, si FR-002 permite tareas que
  no caben en 10 MB? → A: Cada tarea completa ocupa como máximo 150 KB (al alcanzarlo, "Pedir cambios"
  y "Pasar a…" se deshabilitan) y el límite de import sube a 32 MB.

### Session 2026-11-30 (cierre)

Enmiendas aprobadas por el usuario el 2026-11-30 tras la revisión final de Codex (T079).

- Q: ¿Puede el import restaurar tareas aprobadas, programadas o publicadas tal como vienen en el
  archivo (T079-01)? → A: Sí. Restaurar una copia propia es una acción explícita del usuario (elige el
  archivo y confirma qué secciones se sustituyen); la justificación está en plan.md (Constitution
  Check, principio III). Se anota en FR-040.
- Q: ¿"Exportar JSON" incumple FR-033/SC-005 porque incluye borradores sin aprobar (T079-06)? → A: No.
  "Copiar" y "Exportar .md/.txt" son la salida editorial y solo usan la versión aprobada; "Exportar
  JSON" es una copia de seguridad privada con todas las versiones, queda exceptuada y no es una
  exportación pública según la constitución (principio III), que no se enmienda. Se aclara en FR-033,
  FR-040 y SC-005.
- Q: ¿Cómo se lee SC-004 con el bloqueo de FR-041? → A: "Idéntico" salvo el bloqueo de FR-041 en las
  tareas que estaban en "Redactando"; SC-004 se redacta con esa excepción.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Crear tareas de contenido y verlas en un tablero (Priority: P1)

Como dueño de AI HQ, abro el tablero de contenido (un panel plegable en la parte inferior de la oficina,
con un botón siempre visible o la tecla `B`) y creo una tarea (botón "Nueva tarea" o tecla `N`): le pongo
un título, elijo la red y el formato, y opcionalmente escribo el brief, elijo un pilar de mi brand kit,
la prioridad, una fecha límite y etiquetas. La tarea aparece como tarjeta en la columna de su estado.
Puedo cambiar entre la vista por estado (una columna por estado) y la vista por red (una columna por
red). Al recargar o reiniciar la aplicación, las tareas siguen ahí.

**Why this priority**: sin tareas no hay pipeline; crear, ver y conservar tareas es el MVP sobre el que
se montan la asignación, la revisión y la publicación.

**Independent Test**: crear una tarea "Reel de lanzamiento" para Instagram (Reel) con brief y pilar,
comprobar que aparece en la columna "Brief", cambiar a la vista por red y verla en la columna Instagram,
recargar la página y comprobar que sigue igual.

**Acceptance Scenarios**:

1. **Given** una instalación sin tareas, **When** abro el tablero, **Then** veo las 8 columnas de estado
   (Idea, Brief, Redactando, En revisión, Aprobada, Programada, Publicada, Rechazada) vacías y un botón
   "Nueva tarea".
2. **Given** el formulario de nueva tarea, **When** escribo solo el título "Ideas de verano", elijo
   Instagram y Reel y guardo, **Then** la tarea aparece en la columna "Idea" con su título, el color de
   Instagram, el formato y la prioridad media por defecto.
3. **Given** el formulario de nueva tarea, **When** relleno título, red, formato, brief y pilar y guardo,
   **Then** la tarea se crea directamente en "Brief".
4. **Given** el selector de formato, **When** elijo una red, **Then** solo puedo elegir los formatos que
   existen en esa red (tabla FR-011 de la 003); si cambio a una red donde el formato elegido no existe,
   el formato se vacía y se me pide elegir otro.
5. **Given** el selector de pilar, **When** lo abro, **Then** veo los pilares del brand kit guardado; si
   no hay ninguno, el selector está vacío con el aviso "Añade pilares en el brand kit".
6. **Given** tareas en varias redes, **When** cambio a la vista por red, **Then** veo 5 columnas
   (Instagram, TikTok, YouTube, LinkedIn, X) con cada tarjeta en la de su red y su estado visible en la
   tarjeta.
7. **Given** tareas guardadas, **When** recargo la página o se reinicia el servidor, **Then** el tablero
   muestra las mismas tareas con los mismos datos.
8. **Given** una tarea en "Idea" o "Brief", **When** la abro y edito sus datos y guardo, **Then** los
   cambios se reflejan en la tarjeta; si completo el brief y el pilar de una tarea en "Idea", pasa a
   "Brief".
9. **Given** un valor no válido (título vacío, texto demasiado largo, fecha límite no válida), **When**
   guardo, **Then** no se guarda nada y veo el motivo junto al campo.

---

### User Story 2 - Asignar una tarea a un agente y verlo trabajar (Priority: P2)

Arrastro una tarjeta en "Brief" desde el tablero y la suelto sobre un personaje de la oficina (o la
asigno desde el detalle de la tarea eligiendo el agente). El agente deja lo que estaba haciendo, camina a
su escritorio y se pone a trabajar (`working`); la tarea pasa a "Redactando". Cuando el agente termina,
la tarea tiene un borrador nuevo, el agente camina a la pizarra de contenido para presentarlo
(`waiting_review`) y la tarea pasa a "En revisión". Si el borrador incumple alguna regla de su
plataforma, la tarjeta y el borrador quedan marcados antes de que yo lo revise.

**Why this priority**: es el corazón del producto (asignar trabajo a personajes y verlos trabajar) y el
paso que la 005 conectará a la IA real.

**Independent Test**: con el brand kit completo e Instagram lista, soltar una tarea Reel en "Brief" sobre
el Scriptwriter, ver que camina a su escritorio, que la tarea pasa a "Redactando" y después a "En
revisión" con un borrador versión 1, y que el Scriptwriter va a la pizarra.

**Acceptance Scenarios**:

1. **Given** una tarea en "Brief" y el tablero abierto, **When** arrastro su tarjeta y la suelto sobre el
   Scriptwriter, **Then** la tarea queda asignada al Scriptwriter, pasa a "Redactando" y el Scriptwriter
   camina a su escritorio y se pone en `working`.
2. **Given** que arrastro una tarjeta por encima de los personajes, **When** paso sobre uno, **Then** ese
   personaje se resalta y veo su nombre como destino de la asignación; si suelto fuera de un personaje y
   fuera de una columna, no cambia nada.
3. **Given** un agente trabajando en una tarea, **When** termina de redactar, **Then** la tarea pasa a
   "En revisión" con un borrador nuevo (versión 1, autor el agente), el agente camina a la pizarra y,
   tras presentarlo, vuelve a su comportamiento autónomo.
4. **Given** un borrador que incumple una regla de su plataforma (p. ej. un caption de X de más de 280
   caracteres), **When** la tarea llega a "En revisión", **Then** la tarjeta muestra un aviso con el
   número de incumplimientos y el borrador lista cada uno (regla, valor encontrado y límite).
5. **Given** una tarea en "Idea" (sin brief o sin pilar), **When** la suelto sobre un agente, **Then** la
   asignación se rechaza con el motivo "Completa el brief y el pilar antes de asignar" y la tarea no
   cambia.
6. **Given** un agente que ya está redactando otra tarea, **When** le suelto una segunda tarea, **Then**
   la asignación se rechaza con el motivo "<Agente> está ocupado con «<tarea>»" y la tarea no cambia.
7. **Given** el brand kit incompleto o la red de la tarea no lista, **When** intento asignar la tarea,
   **Then** la asignación se rechaza con el motivo del bloqueo de la 003 ("brand kit incompleto" o "red
   no disponible") y la lista de lo que falta, y ningún agente se mueve.
8. **Given** una tarea en "Redactando", **When** recargo la página antes de que el agente termine,
   **Then** la tarea sigue en "Redactando" asignada al mismo agente y el agente vuelve a su escritorio a
   terminarla.

---

### User Story 3 - Revisar: aprobar, pedir cambios o rechazar (Priority: P3)

Abro una tarea "En revisión" y veo el borrador en una vista previa con forma de teléfono y el color de su
red, con los incumplimientos de reglas si los hay y el historial de versiones anteriores con su
feedback. Decido: **aprobar** (pasa a "Aprobada"), **pedir cambios** escribiendo un feedback (vuelve a
"Redactando", el mismo agente reescribe teniendo en cuenta el feedback y produce una versión nueva que
vuelve a "En revisión") o **rechazar** con un motivo opcional (pasa a "Rechazada").

**Why this priority**: materializa el principio de humano en el bucle: nada avanza a aprobado sin mi
decisión, y el feedback es el mecanismo para mejorar el contenido.

**Independent Test**: con una tarea en revisión, pedir cambios con el feedback "Hook más corto",
comprobar que vuelve a "Redactando", que el agente vuelve a trabajar y que la versión 2 en revisión
refleja ese feedback; después aprobarla.

**Acceptance Scenarios**:

1. **Given** una tarea "En revisión", **When** la abro, **Then** veo la última versión del borrador en la
   vista previa de su red, su número de versión, el agente autor, los incumplimientos de reglas y los
   botones "Aprobar", "Pedir cambios" y "Rechazar".
2. **Given** una tarea en revisión sin incumplimientos, **When** pulso "Aprobar", **Then** la tarea pasa a
   "Aprobada" y la versión aprobada queda fijada.
3. **Given** una tarea en revisión con incumplimientos, **When** pulso "Aprobar", **Then** se me pide
   confirmar que apruebo pese a los incumplimientos listados; si confirmo, pasa a "Aprobada"; si cancelo,
   no cambia nada.
4. **Given** una tarea en revisión, **When** pulso "Pedir cambios" y escribo "Hook más corto, sin
   emojis", **Then** el feedback queda registrado junto a la versión revisada, la tarea vuelve a
   "Redactando", el agente asignado camina a su escritorio y la versión siguiente incorpora ese feedback.
5. **Given** el diálogo de pedir cambios, **When** intento enviarlo con el feedback vacío, **Then** no se
   envía y se me indica que el feedback es obligatorio.
6. **Given** una tarea en revisión, **When** pulso "Rechazar" (con o sin motivo) y confirmo, **Then** la
   tarea pasa a "Rechazada" y deja de poder asignarse, revisarse o exportarse.
7. **Given** una tarea con varias versiones, **When** abro su historial, **Then** veo todas las versiones
   en orden, cada una con su autor, fecha, incumplimientos y el feedback que recibió.
8. **Given** el diálogo de revisión abierto, **When** pulso teclas que son atajos de la oficina (`Space`,
   `1`–`9`, `Tab`, `B`, `N`), **Then** no actúan sobre la oficina, y `Esc` cierra el diálogo sin cambiar
   la tarea.

---

### User Story 4 - Mover tareas arrastrando entre columnas (Priority: P4)

En la vista por estado, arrastro una tarjeta a otra columna para cambiar su estado cuando ese cambio es
válido: soltarla en "Aprobada", "Rechazada" o "Redactando" desde "En revisión" equivale a aprobar,
rechazar o pedir cambios (abre el mismo diálogo de confirmación o de feedback); soltarla en "Programada"
pide la fecha; en "Publicada", el link opcional. Un cambio no válido se rechaza y la tarjeta vuelve a su
sitio con el motivo.

**Why this priority**: acelera el trabajo diario sobre el tablero, pero todo lo que hace también se puede
hacer desde el detalle de la tarea (US1–US3, US5).

**Independent Test**: arrastrar una tarjeta de "Idea" a "Aprobada" y comprobar que vuelve a "Idea" con el
motivo; arrastrar una tarea en revisión a "Aprobada" y comprobar que queda aprobada.

**Acceptance Scenarios**:

1. **Given** una tarea en "En revisión", **When** la suelto en "Aprobada", **Then** se aplica la misma
   aprobación que con el botón (incluida la confirmación si tiene incumplimientos).
2. **Given** una tarea en "En revisión", **When** la suelto en "Redactando", **Then** se abre el diálogo
   de pedir cambios; si lo cancelo, la tarjeta vuelve a "En revisión".
3. **Given** una tarea en "Idea", **When** la suelto en "Aprobada", **Then** el cambio se rechaza, la
   tarjeta vuelve a "Idea" y veo el motivo ("Una tarea solo se aprueba desde En revisión").
4. **Given** una tarea en "Brief" con agente elegido, **When** la suelto en "Redactando", **Then** equivale
   a asignarla (US2); sin agente, se me pide elegir uno.
5. **Given** el tablero, **When** uso solo el teclado, **Then** puedo mover una tarjeta a otra columna con
   una acción equivalente al arrastre (menú "Mover a…" con solo los estados válidos).

---

### User Story 5 - Sacar el contenido aprobado y llevarlo a publicado (Priority: P5)

Con una tarea aprobada, copio el contenido al portapapeles o lo exporto a un archivo `.md` o `.txt`. Lo
publico yo a mano en la red y después marco la tarea como "Programada" con una fecha y, cuando sale, como
"Publicada", pegando opcionalmente el link de la publicación.

**Why this priority**: cierra el ciclo idea → publicado de la v1 (publicación manual) respetando que solo
sale contenido aprobado.

**Independent Test**: con una tarea aprobada, copiar al portapapeles y comprobar el texto; exportar `.md`
y comprobar el archivo; marcarla programada para mañana y después publicada con un link.

**Acceptance Scenarios**:

1. **Given** una tarea "Aprobada", "Programada" o "Publicada", **When** pulso "Copiar", **Then** el
   contenido de la versión aprobada se copia al portapapeles como texto listo para pegar en la red y veo
   la confirmación "Copiado".
2. **Given** una tarea aprobada, **When** pulso "Exportar .md" o "Exportar .txt", **Then** se descarga un
   archivo con el título, la red, el formato y el contenido de la versión aprobada.
3. **Given** una tarea en cualquier estado anterior a "Aprobada" o en "Rechazada", **When** la abro,
   **Then** no hay opción de copiar ni exportar su contenido.
4. **Given** una tarea aprobada, **When** pulso "Programar" y elijo una fecha (hoy o posterior) y hora
   opcional, **Then** pasa a "Programada" con esa fecha visible en la tarjeta.
5. **Given** una tarea programada, **When** cambio su fecha o pulso "Desprogramar", **Then** la fecha se
   actualiza o la tarea vuelve a "Aprobada".
6. **Given** una tarea programada, **When** pulso "Marcar publicada" y pego un link `https://…` (o lo dejo
   vacío), **Then** pasa a "Publicada" con la fecha de publicación y el link (si lo hay) visibles.
7. **Given** el diálogo de publicar, **When** pego un link que no es una dirección web `http`/`https`,
   **Then** no se acepta y veo el motivo.
8. **Given** una tarea aprobada, **When** pulso "Marcar publicada" sin programarla antes, **Then** se
   acepta (la programación es opcional) y pasa a "Publicada".

---

### User Story 6 - Encadenar agentes con un handoff (Priority: P6)

En una tarea en revisión, en lugar de aprobar, paso el borrador a otro agente ("Pasar a…"): por ejemplo,
la investigación del Trend Scout pasa al Scriptwriter, que escribe el guion a partir de ella, y el guion
pasa al Copywriter para el caption. El agente nuevo recibe el borrador anterior como punto de partida, la
tarea vuelve a "Redactando" asignada a él y su resultado vuelve a mi revisión. Cada paso de la cadena pasa
por mi revisión: no hay cadenas planificadas que avancen solas entre agentes.

**Why this priority**: amplía el flujo para piezas que requieren varios roles, pero una tarea de un solo
agente ya entrega valor completo.

**Independent Test**: con una tarea del Trend Scout en revisión, pasarla al Scriptwriter, comprobar que
la tarea queda asignada a él en "Redactando", que camina a su escritorio y que la versión 2 indica que
parte de la versión 1 del Trend Scout.

**Acceptance Scenarios**:

1. **Given** una tarea en revisión, **When** pulso "Pasar a…" y elijo al Scriptwriter (con una nota
   opcional), **Then** la tarea queda asignada al Scriptwriter, vuelve a "Redactando" y el historial
   registra el handoff (de quién, a quién, nota, versión de partida).
2. **Given** un handoff, **When** el agente nuevo termina, **Then** la versión nueva registra que partió
   de la versión anterior y la tarea vuelve a "En revisión".
3. **Given** el selector de "Pasar a…", **When** lo abro, **Then** no aparece el agente que ya tiene la
   tarea, y los agentes ocupados aparecen deshabilitados con el motivo.

---

### Edge Cases

- **Primera ejecución**: no hay tareas; el tablero está vacío y no se crea ninguna tarea de ejemplo.
- **Espacios**: título, brief, feedback, motivo, nota de handoff y etiquetas se guardan recortados; un
  campo con solo espacios cuenta como vacío; las etiquetas vacías se descartan y las repetidas (sin
  distinguir mayúsculas) se rechazan señalando la repetida.
- **Pilar que ya no existe**: la tarea guarda una copia del nombre del pilar (asunción de la 003); si
  después se borra o renombra en el brand kit, la tarea conserva el nombre antiguo y lo muestra marcado
  como "ya no está en el brand kit", sin bloquearla.
- **Brand kit que se vuelve incompleto con tareas en curso**: las tareas que ya están en "Redactando" no
  se cancelan; cuando su agente vaya a producir el borrador, la comprobación de generación se repite y,
  si falla, la tarea queda en "Redactando" marcada como "Bloqueada" con el motivo y la opción
  "Reintentar" (FR-018).
- **Agente desviado**: si el usuario da una orden manual a un agente que está redactando (orden de
  depuración de la 001–002), la tarea sigue en "Redactando" y el agente retoma el camino a su escritorio
  cuando la orden termina.
- **Pizarra ocupada**: la pizarra tiene un único sitio; si está ocupada cuando un agente termina, la
  tarea pasa igualmente a "En revisión" y el agente espera su turno (o, si no lo consigue en un tiempo
  razonable, vuelve a su comportamiento autónomo sin presentar). La animación nunca bloquea el estado de
  la tarea.
- **Simulación en pausa** (`Space`): los agentes no se mueven, así que una tarea en "Redactando" no avanza
  hasta reanudar; las acciones del usuario sobre las tareas siguen funcionando.
- **Dos pestañas abiertas**: el servidor valida cada cambio de estado contra el estado guardado; un
  cambio que ya no es válido (p. ej. aprobar una tarea que la otra pestaña rechazó) se rechaza con el
  motivo y la pestaña recarga la tarea. Un mismo borrador no se produce dos veces aunque dos pestañas
  animen al mismo agente.
- **Fallo al guardar** (servidor caído): la acción no se aplica, la tarjeta vuelve a su estado anterior
  y veo "No se pudo guardar" con "Reintentar".
- **Borrado de tareas**: se puede borrar una tarea, con confirmación, en cualquier estado salvo
  "Redactando"; el borrado es definitivo.
- **Copiar sin permiso de portapapeles**: si el navegador no deja copiar, se muestra el contenido
  seleccionado en un cuadro de texto para copiarlo a mano y el aviso del motivo.
- **Fecha límite pasada**: una tarea cuya fecha límite ya pasó y no está publicada ni rechazada muestra
  la fecha marcada como vencida; no cambia su estado.
- **Tarjeta soltada sobre un personaje y una columna a la vez**: no ocurre; el tablero y la escena no se
  solapan en el punto de soltar, y gana el elemento que está bajo el puntero.
- **Muchas tareas**: con el máximo de tareas (FR-004) el tablero sigue usable (columnas con desplazamiento
  propio) y la oficina mantiene su rendimiento.

## Requirements *(mandatory)*

### Functional Requirements

**Tareas**

- **FR-001**: El sistema MUST mantener tareas de contenido con: identificador, título, brief, red
  (`instagram`, `tiktok`, `youtube`, `linkedin`, `x`), formato (`reel`, `carousel`, `story`, `post`,
  `short`, `video`, `thread`, solo los que existen en la red según FR-011 de la 003), pilar (copia del
  nombre), prioridad (baja, media, alta; media por defecto), estado, agente asignado (opcional),
  borradores (versiones), feedback, handoffs, fecha límite (opcional), etiquetas, fecha de programación
  y de publicación y link de publicación (opcionales), y fechas de creación y última modificación.
- **FR-002**: El sistema MUST aplicar estos límites, rechazando el guardado si se superan:

  | Campo | Límite |
  |---|---|
  | Título | 1–120 caracteres |
  | Brief | 0–2000 caracteres (≥ 1 para estar en "Brief" o posterior) |
  | Pilar | uno de los pilares del brand kit al elegirlo (después se conserva la copia) |
  | Etiquetas | 0–10, de 1–30 caracteres cada una |
  | Fecha límite | fecha de calendario válida (puede ser pasada) |
  | Feedback (pedir cambios) | 1–1000 caracteres |
  | Motivo de rechazo / nota de handoff | 0–1000 caracteres |
  | Link de publicación | dirección web absoluta `http`/`https`, 1–2048 caracteres |
  | Versiones por tarea | 1–20 |
  | Tamaño de la tarea completa (con versiones, feedback, handoffs e historial) | ≤ 150 KB |

- **FR-003**: Una tarea MUST crearse en "Idea" si le falta el brief o el pilar, y en "Brief" si los tiene;
  completar brief y pilar de una tarea en "Idea" la pasa a "Brief", y vaciarlos en "Brief" la devuelve a
  "Idea".
- **FR-004**: La instalación MUST admitir al menos 200 tareas; crear más allá del máximo se rechaza con
  el motivo.
- **FR-005**: Solo las tareas en "Idea" y "Brief" MUST poder editarse en sus datos (título, brief, red,
  formato, pilar); prioridad, fecha límite y etiquetas MUST poder editarse en cualquier estado salvo
  "Rechazada" y "Publicada".
- **FR-006**: Una tarea MUST poder borrarse, con confirmación, en cualquier estado salvo "Redactando".

**Estados y transiciones**

- **FR-007**: El estado de una tarea MUST cambiar solo por estas transiciones; cualquier otra MUST
  rechazarse con el motivo, tanto en la interfaz como en el servidor:

  | Desde | Hacia | Acción | Quién |
  |---|---|---|---|
  | Idea | Brief | completar brief y pilar | usuario |
  | Brief | Idea | vaciar brief o pilar | usuario |
  | Brief | Redactando | asignar a un agente libre (pasa la comprobación de FR-017) | usuario |
  | Redactando | En revisión | el agente produce un borrador | sistema |
  | En revisión | Aprobada | aprobar | usuario |
  | En revisión | Redactando | pedir cambios (con feedback) o pasar a otro agente (handoff) | usuario |
  | En revisión | Rechazada | rechazar | usuario |
  | Aprobada | Programada | programar con fecha | usuario |
  | Programada | Aprobada | desprogramar | usuario |
  | Aprobada o Programada | Publicada | marcar publicada | usuario |

- **FR-008**: "Aprobada", "Programada" y "Publicada" MUST alcanzarse solo por una acción explícita del
  usuario (constitución, principio III); ninguna acción del sistema ni del agente puede producirlas.
- **FR-009**: "Rechazada" y "Publicada" MUST ser estados finales: la tarea se puede consultar y borrar,
  pero no cambia de estado.
- **FR-010**: Cada transición MUST registrar su fecha; la tarjeta muestra el tiempo en el estado actual.

**Asignación y trabajo del agente**

- **FR-011**: Asignar una tarea MUST poder hacerse soltando su tarjeta sobre un personaje de la oficina o
  eligiendo el agente en el detalle de la tarea; durante el arrastre, el personaje bajo el puntero MUST
  resaltarse con su nombre, y arrastrar una tarjeta MUST NOT mover la cámara ni seleccionar agentes.
- **FR-012**: Cualquiera de los 6 agentes MUST poder recibir cualquier tarea (el rol orienta, no
  restringe); un agente MUST tener como máximo una tarea en "Redactando" a la vez.
- **FR-013**: Al pasar una tarea a "Redactando", el agente asignado MUST interrumpir su actividad
  autónoma, caminar a su escritorio y ponerse en `working`; al producirse el borrador, MUST caminar a la
  pizarra de contenido y ponerse en `waiting_review` para presentarlo y después volver a su
  comportamiento autónomo. La animación del agente refleja el estado de la tarea pero nunca lo bloquea.
- **FR-014**: Mientras una tarea está en "Redactando", la tarjeta y el panel del agente MUST indicar qué
  agente la redacta y en qué fase está (camino al escritorio, redactando, bloqueada).
- **FR-015**: En la 004, producir un borrador MUST hacerlo un **generador provisional** del servidor,
  determinista (la misma tarea, versión anterior y feedback producen siempre el mismo borrador), detrás
  de la misma interfaz de generación que la 005 implementará con la IA real. El borrador provisional
  MUST: tener el contenido estructurado de su formato (texto principal y hashtags; hilo; guion con hook,
  partes, CTA y duración; carrusel con slides y ratio), construirse a partir del título, el brief, el
  pilar y la red y formato de la tarea, incluir de forma visible cada feedback recibido como cambio
  aplicado y, en un handoff, la referencia a la versión de partida, y mostrarse en la revisión y en la
  tarjeta como "Borrador simulado". No inventa métricas ni datos (constitución, principio V). El
  borrador MUST validarse con el mismo esquema de salida que usará la 005 antes de guardarse.
- **FR-016**: Un borrador MUST producirse exactamente una vez por paso de "Redactando" a "En revisión",
  aunque haya varias pestañas abiertas o el agente se interrumpa y retome.

**Bloqueo de generación (integración con la 003)**

- **FR-017**: Asignar, pedir cambios y pasar a otro agente MUST comprobar en el servidor la regla de
  generación de la 003 (marca completa y red de la tarea lista, FR-013a/FR-016 de la 003) y rechazarse,
  sin mover a ningún agente, con el motivo y la lista de lo que falta si no se cumple. Crear, editar,
  borrar, revisar (aprobar, rechazar), copiar, exportar, programar y publicar tareas MUST NOT
  bloquearse por el brand kit.
- **FR-018**: Justo antes de producir cada borrador, la comprobación de FR-017 MUST repetirse; si falla,
  la tarea MUST quedarse en "Redactando" marcada como "Bloqueada" con el motivo y la lista de lo que
  falta, el agente vuelve a su comportamiento autónomo y la tarea ofrece "Reintentar" (que repite la
  comprobación y, si pasa, el agente vuelve a su escritorio).

**Reglas por plataforma**

- **FR-019**: El sistema MUST tener reglas por red y formato sobre: longitud del texto principal
  (caption, post o cada post del hilo, título y descripción en YouTube), número máximo de hashtags,
  duración del video, número de slides y ratio de aspecto. Los valores MUST ser estos (verificados con
  fuentes oficiales el 2026-11-28; fuente de cada uno en data-model.md):

  | Red | Formato | Texto | Hashtags | Duración | Slides / posts | Ratio |
  |---|---|---|---|---|---|---|
  | Instagram | Reel | caption ≤ 2200 | ≤ 5 | ≤ 1200 s | — | 9:16, 4:5, 1:1 o 16:9 |
  | Instagram | Carrusel | caption ≤ 2200 | ≤ 5 | — | 2–20 slides | 4:5, 1:1 o 16:9 |
  | Instagram | Story | — | — | ≤ 60 s | — | — |
  | Instagram | Post | caption ≤ 2200 | ≤ 5 | — | — | 4:5, 1:1 o 16:9 |
  | TikTok | Short | caption ≤ 4000 | — | ≤ 3600 s | — | — |
  | TikTok | Carrusel | descripción ≤ 4000 | — | — | 2–35 slides | — |
  | YouTube | Video | título ≤ 100, descripción ≤ 5000 | ≤ 60 entre título y descripción | ≤ 43 200 s | — | — |
  | YouTube | Short | título ≤ 100, descripción ≤ 5000 | ≤ 60 entre título y descripción | ≤ 180 s | — | 9:16, 4:5 o 1:1 |
  | YouTube | Post | — | — | — | — | — |
  | LinkedIn | Post | texto ≤ 3000 | — | — | — | — |
  | LinkedIn | Carrusel | texto ≤ 3000 | — | — | 2–300 slides | — |
  | LinkedIn | Video | texto ≤ 3000 | — | ≤ 900 s | — | — |
  | X | Post | ≤ 280 | — | — | — | — |
  | X | Hilo | ≤ 280 por post | — | — | 2–25 posts | — |
  | X | Video | ≤ 280 | — | ≤ 140 s | — | — |

  "—" significa que no hay regla (la red no fija un tope oficial). Los hashtags se cuentan por
  aparición en los campos publicados.

- **FR-020**: Cada borrador MUST validarse contra las reglas de su red y formato al producirse, y el
  resultado (lista de incumplimientos con regla, valor encontrado y límite) MUST guardarse con esa
  versión. Los incumplimientos se muestran en la tarjeta (número) y en la revisión (detalle) antes de que
  el usuario revise.
- **FR-021**: Un borrador con incumplimientos MUST poder llegar a "En revisión"; aprobarlo MUST exigir
  una confirmación explícita que liste los incumplimientos (FR-008).
- **FR-021a**: Aprobar MUST fijar la versión concreta revisada (la última); toda versión nueva necesita su
  propia aprobación, y las versiones guardadas no cambian nunca.
- **FR-022**: La validación de reglas MUST ser determinista y la misma en la interfaz y en el servidor; la
  longitud del texto se cuenta en caracteres tal como los ve una persona (un emoji cuenta como uno).

**Revisión y feedback**

- **FR-023**: La revisión MUST mostrar la última versión en una vista previa con forma de teléfono y el
  color propio de la red (sin logos oficiales), con: número de versión, agente autor, fecha,
  incumplimientos e historial de versiones anteriores con su feedback y handoffs.
- **FR-024**: "Pedir cambios" MUST exigir un feedback no vacío, guardarlo asociado a la versión revisada
  y devolver la tarea a "Redactando" con el mismo agente; la versión siguiente MUST producirse teniendo en
  cuenta todo el feedback recibido por la tarea.
- **FR-025**: "Rechazar" MUST pedir confirmación y admitir un motivo opcional, que queda en el historial.
- **FR-026**: Al alcanzar el máximo de versiones o el tamaño máximo de la tarea (FR-002), "Pedir
  cambios" y "Pasar a…" MUST deshabilitarse con el motivo; la tarea solo puede aprobarse o rechazarse.
  Ninguna acción puede dejar una tarea por encima de su tamaño máximo.

**Handoff**

- **FR-027**: "Pasar a…" MUST asignar la tarea a otro agente libre, con una nota opcional, devolverla a
  "Redactando" y registrar el handoff (agente de origen, agente de destino, nota, versión de partida y
  fecha); la versión siguiente MUST partir de la versión revisada. El handoff es siempre manual desde la
  revisión; no hay cadenas de agentes planificadas de antemano.

**Tablero y arrastre**

- **FR-028**: El tablero MUST abrirse y cerrarse con un botón siempre visible y con la tecla `B`, y "Nueva
  tarea" con la tecla `N`; los atajos no actúan mientras se escribe en un campo o hay un diálogo abierto.
  Abierto, el tablero ocupa la parte inferior de la pantalla y deja visible y usable la oficina por
  encima, sin tapar los controles existentes (panel de equipo, panel del agente, recentrar, depuración,
  aviso de generación, botón del brand kit).
- **FR-029**: El tablero MUST ofrecer la vista por estado (8 columnas en el orden de FR-007) y la vista
  por red (5 columnas); dentro de cada columna las tarjetas se ordenan por prioridad (alta primero),
  luego fecha límite (más próxima primero, sin fecha al final) y luego fecha de creación.
- **FR-030**: Cada tarjeta MUST mostrar título, red (nombre y color), formato, prioridad, agente asignado,
  fecha límite (marcada si está vencida), número de incumplimientos de la última versión y, en la vista
  por red, el estado.
- **FR-031**: En la vista por estado, soltar una tarjeta en otra columna MUST equivaler a la acción de esa
  transición (FR-007) con sus mismos diálogos (confirmación, feedback, fecha, link, agente); si la
  transición no es válida, la tarjeta vuelve a su sitio y se muestra el motivo. En la vista por red,
  arrastrar solo sirve para asignar soltando sobre un personaje (la red no se cambia arrastrando).
- **FR-032**: Todo lo que se puede hacer arrastrando MUST poderse hacer también con teclado (menú "Mover
  a…" con solo las transiciones válidas y selector de agente), con etiquetas accesibles.

**Salida del contenido**

- **FR-033**: Copiar y exportar MUST estar disponibles solo en tareas "Aprobada", "Programada" o
  "Publicada", y siempre sobre la versión aprobada (constitución, principio III). "Copiar" y "Exportar
  .md/.txt" son la salida editorial; "Exportar JSON" (FR-040) es una copia de seguridad privada con
  todas las versiones y queda exceptuado de esta regla.
- **FR-034**: "Copiar" MUST poner en el portapapeles el contenido de la versión aprobada como texto listo
  para pegar en la red (texto principal y hashtags; en hilos, los posts separados; en guiones y
  carruseles, la estructura por partes o slides).
- **FR-035**: "Exportar .md" y "Exportar .txt" MUST descargar un archivo
  `ai-hq-<red>-<formato>-<título-normalizado>-AAAA-MM-DD.<ext>` con título, red, formato, pilar y el
  contenido de la versión aprobada. La 004 no exporta imágenes (las slides en 1080x1350 quedan fuera de
  alcance).
- **FR-036**: "Programar" MUST pedir una fecha de hoy o posterior (hora local) y una hora opcional;
  "Desprogramar" devuelve la tarea a "Aprobada" y borra la fecha.
- **FR-037**: "Marcar publicada" MUST registrar la fecha de publicación (ahora) y un link opcional válido
  (FR-002).

**Persistencia y export/import**

- **FR-038**: Las tareas, con todas sus versiones, feedback y handoffs, MUST persistir en el servidor de
  la aplicación y sobrevivir a recargas y reinicios; cada cambio MUST ser atómico.
- **FR-039**: El servidor MUST validar todo lo que recibe con las mismas reglas que la interfaz y rechazar
  lo no válido con la lista de errores (campo y motivo).
- **FR-040**: El sobre de exportación "AI HQ export" MUST pasar a la **versión 2**, con dos secciones: el
  brand kit (como en la 003) y las tareas de contenido. "Exportar JSON" MUST escribir siempre la
  versión 2 con ambas secciones (todas las tareas, con versiones, feedback y handoffs). "Importar JSON"
  MUST aceptar archivos de la versión 1 (solo brand kit, como los de la 003) y de la versión 2 con una o
  ambas secciones; validar el archivo entero (sobre, versión conocida, al menos una sección conocida, sin
  secciones ni campos desconocidos, valores según la 003 y FR-002) y, si es válido, pedir confirmación
  indicando qué secciones se sustituirán y sustituir de forma atómica **solo** esas secciones (un archivo
  con solo el brand kit no toca las tareas, y viceversa). Si no es válido, MUST mostrar todos los errores
  juntos y no cambiar nada. "Exportar JSON" es una copia de seguridad privada (no una exportación
  pública según la constitución, principio III): incluye borradores sin aprobar y queda fuera de la
  restricción de FR-033. El import restaura las tareas "Aprobada", "Programada" o "Publicada" tal como
  vienen en el archivo: restaurar una copia propia es una acción explícita del usuario, con
  confirmación por secciones (plan.md, Constitution Check, III).
- **FR-040a**: El límite de tamaño del archivo de import MUST subir de 1 MB (FR-028 de la 003) a 32 MB,
  y los límites de las tareas (FR-002 y FR-004, incluido el tamaño máximo por tarea) MUST garantizar
  que el archivo exportado con todo al máximo cabe en ese límite y se reimporta sin pérdidas.
- **FR-041**: Al importar tareas, toda tarea en "Redactando" MUST importarse como "Bloqueada" a la espera
  de "Reintentar" (no se retoma sola), y los agentes asignados MUST existir en el equipo; si no, el
  archivo se rechaza indicando qué tarea y qué agente.

### Key Entities

- **Tarea de contenido**: una pieza para una red y formato, con título, brief, pilar, prioridad, estado,
  agente asignado, etiquetas, fechas (límite, programación, publicación, creación, modificación), link de
  publicación, y sus versiones, feedback y handoffs.
- **Borrador (versión)**: el contenido producido por un agente para una tarea, numerado desde 1, con
  autor, fecha, versión de la que parte (si es reescritura o handoff), contenido según el formato (texto
  principal y hashtags; hilo como lista de posts; guion con hook, partes, CTA y duración; carrusel como
  lista de slides con su ratio) y el resultado de validar las reglas de la plataforma.
- **Feedback**: un comentario del usuario al pedir cambios o al rechazar, asociado a una versión.
- **Handoff**: el paso de una tarea de un agente a otro, con nota opcional y versión de partida.
- **Regla de plataforma**: un límite por red y formato (texto, hashtags, duración, slides, ratio) con su
  valor.
- **Incumplimiento**: una regla que un borrador no cumple, con el valor encontrado y el límite.
- **Sección de tareas del archivo de exportación**: la lista completa de tareas dentro del sobre "AI HQ
  export".

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Con el brand kit completo, un usuario lleva una tarea desde "Nueva tarea" hasta contenido
  aprobado y copiado en menos de 2 minutos (sin contar el tiempo de escribir el brief), para cada una de
  las 5 redes.
- **SC-002**: El 100 % de las transiciones no válidas de FR-007 se rechazan con motivo, tanto desde la
  interfaz como directamente contra el servidor; verificado por pruebas automáticas.
- **SC-003**: Las reglas de plataforma detectan el 100 % de los incumplimientos de la batería de pruebas
  (un caso por debajo, en y por encima de cada límite de cada red y formato) y no marcan ningún borrador
  que las cumple.
- **SC-004**: El 100 % de las tareas (con versiones, feedback y handoffs) se recupera idéntico tras
  recargar la página, tras reiniciar el servidor y tras exportar e importar, salvo el bloqueo de
  FR-041 en las tareas que estaban en "Redactando".
- **SC-005**: Ningún contenido se puede copiar o exportar (.md/.txt) desde una tarea que no esté
  aprobada (0 casos en las pruebas), y ninguna tarea llega a "Aprobada", "Programada" o "Publicada" sin
  acción del usuario. La copia de seguridad "Exportar JSON" (FR-040) queda exceptuada.
- **SC-006**: Tras pedir cambios con un feedback, la versión siguiente lo incorpora de forma verificable
  en el 100 % de los casos de prueba.
- **SC-007**: Con el tablero abierto y 200 tareas, la oficina mantiene 60 cuadros por segundo durante 30
  segundos con los 6 agentes caminando y la cámara siguiendo a uno (protocolo de la 002).
- **SC-008**: Soltar una tarjeta sobre un personaje lo asigna al agente bajo el puntero en el 100 % de
  los intentos de prueba, y el agente empieza a caminar a su escritorio en menos de 1 segundo.

## Assumptions

- Hay un único usuario; las tareas no tienen permisos ni dueños.
- Los agentes son los 6 de la 002 con sus identificadores estables; sus ediciones siguen sin persistir
  (la 003 lo dejó para la 004–005): una tarea guarda el identificador del agente y muestra su nombre
  vigente. Persistir las ediciones de agentes queda fuera de la 004 (llega con la 005).
- La animación de los agentes vive en la interfaz y la tarea en el servidor; en la 004 el paso
  "Redactando → En revisión" se dispara cuando el agente termina de trabajar en su escritorio. En la 005
  el progreso real del servidor sustituirá este disparo (PROMPT.md §005).
- El contenido de cada formato tiene la forma estructurada que usará la 005 (texto principal, hashtags,
  hilo, guion, slides), para que las reglas puedan validarse y la 005 solo cambie quién la produce.
- Las reglas de plataforma son límites oficiales de cada red (o de producto donde la red no fija uno) y
  se pueden actualizar en versiones posteriores; los valores son los de FR-019 y su fuente se documenta
  en el plan. Un valor "sin límite propio" significa que la red no fija tope y no hay regla.
- Programar y publicar son marcas manuales: la v1 no publica ni programa en las redes (fuera de alcance
  de la v1).
- El orden de las tarjetas es automático (FR-029); no hay ordenación manual dentro de una columna.
- La interfaz está en español; el contenido de las tareas se guarda tal cual en el idioma del usuario.
- Fuera de alcance: exportar slides como imágenes 1080x1350, cadenas de agentes planificadas que avanzan
  solas, generación con IA real (005), progreso por eventos del servidor (005), feed de
  updates y toasts (006), calendario (007), métricas (008), publicar o programar vía APIs de las redes,
  generación de imágenes o video, edición colaborativa.
