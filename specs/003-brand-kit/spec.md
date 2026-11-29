# Feature Specification: Brand kit (contexto de marca)

**Feature Branch**: `003-brand-kit`

**Created**: 2026-11-28

**Status**: Approved (2026-11-28, aprobada por el usuario tras `/speckit-clarify`)

**Input**: User description: "003-brand-kit — Contexto de marca. Formulario de marca: nicho, audiencia,
voz y tono (con ejemplos de "sí / no"), pilares de contenido, CTAs, palabras prohibidas, links,
idioma(s). Perfil por red (Instagram, TikTok, YouTube, LinkedIn, X): handle, objetivo, frecuencia
deseada, formatos preferidos. Todo agente recibe el brand kit en su contexto (junto a la regla de cero
invenciones de la 002). Sin brand kit completo, la generación se bloquea con un aviso. Criterios de la
v1 a tener en cuenta: el estado persiste (SQLite en el server) y export/import JSON funciona."

## Clarifications

### Session 2026-11-28

Preguntas elegidas a partir de la revisión independiente de la spec por Codex (sus hallazgos
confirmados que no requerían decisión del usuario ya están aplicados en el texto).

- Q: Si la marca está completa pero una red activa tiene el perfil a medias, ¿qué bloquea la
  generación? → A: Se exige la marca completa y el perfil completo de la red de destino de la pieza;
  una red activa a medias no bloquea las demás. El aviso de la oficina aparece si la marca no está
  completa o si ninguna red activa está lista; las redes activas a medias se muestran como "no
  disponibles".
- Q: ¿Qué contiene el archivo de export/import JSON? → A: Un sobre "AI HQ export" ampliable, con
  identificador de formato, versión y secciones; en la 003 solo existe la sección del brand kit. Las
  features posteriores añadirán secciones (agentes, tareas…) al mismo formato, y un import solo
  sustituye las secciones que trae.
- Q: ¿Se persisten en la 003 las ediciones de agentes de la 002? → A: No. La 003 solo persiste el brand
  kit; "Ver contexto" usa el system prompt vigente en la sesión y la persistencia de agentes llega en
  la 004–005, cuando el servidor la necesita para generar.
- Q: ¿Qué pasa si un campo del brand kit contiene literalmente la regla de cero invenciones? → A: Es
  un error de validación de ese campo, al guardar y al importar.
- Q: ¿Qué pasa si una palabra prohibida aparece en un CTA, pilar o ejemplo "sí"? → A: Se advierte junto
  al campo y se guarda igual; en el contexto la prohibición prevalece.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Definir mi marca y guardarla (Priority: P1)

Como dueño de AI HQ, abro el brand kit desde un botón siempre visible de la oficina y relleno un
formulario con lo que define mi marca: el nicho, la audiencia, la voz y el tono (una descripción y
ejemplos de frases que "sí" y que "no" diría mi marca), los pilares de contenido, las llamadas a la
acción (CTAs) que uso, las palabras prohibidas, mis links y los idiomas en los que publico. Pulso
"Guardar" y, al recargar la página o reiniciar la aplicación, todo sigue ahí. Puedo guardar el brand
kit a medias y terminarlo otro día.

**Why this priority**: sin el brand kit guardado no hay contexto que dar a los agentes ni nada que
bloquear o desbloquear; es el MVP de la feature y el primer estado que persiste en la aplicación.

**Independent Test**: abrir el brand kit, rellenar todos los campos de marca, guardar, recargar la
página y comprobar que el formulario muestra exactamente lo guardado.

**Acceptance Scenarios**:

1. **Given** una instalación sin brand kit, **When** abro el brand kit, **Then** veo el formulario
   vacío y un indicador "Incompleto" con la lista de lo que falta.
2. **Given** el formulario abierto, **When** relleno nicho, audiencia, voz y tono con 2 ejemplos "sí" y
   2 "no", 3 pilares, 2 CTAs, 1 palabra prohibida, 1 link y el idioma español, y pulso "Guardar",
   **Then** veo la confirmación "Brand kit guardado" y, tras recargar la página, el formulario muestra
   los mismos valores en el mismo orden.
3. **Given** un brand kit guardado, **When** se reinicia el servidor de la aplicación y recargo la
   página, **Then** el brand kit sigue intacto.
4. **Given** un formulario con solo el nicho relleno, **When** pulso "Guardar", **Then** se guarda
   (incompleto) y, al recargar, el nicho sigue ahí y el indicador sigue en "Incompleto".
5. **Given** un campo con un valor no válido (p. ej. un link que no es una dirección web o un pilar
   repetido), **When** pulso "Guardar", **Then** no se guarda nada, el campo muestra el motivo junto a
   él y el foco va al primer campo con error.
6. **Given** cambios sin guardar, **When** cierro el formulario, **Then** se me pide confirmar que
   descarto los cambios; si confirmo, el brand kit guardado no cambia.
7. **Given** el formulario abierto, **When** pulso teclas que son atajos de la oficina (`Space`,
   `1`–`9`, `Tab`), **Then** escriben o navegan dentro del formulario y no actúan sobre la oficina; y
   `Esc` cierra el formulario (FR-030) sin deseleccionar al agente.

---

### User Story 2 - Configurar mis redes (Priority: P2)

Para cada una de las 5 redes (Instagram, TikTok, YouTube, LinkedIn, X) indico si la uso. En las que
uso, relleno un perfil: mi handle, el objetivo de esa red, cuántas publicaciones por semana quiero y
qué formatos prefiero, elegidos entre los formatos que existen en esa red.

**Why this priority**: los agentes necesitan saber dónde y cómo publico para adaptar el contenido; la
frecuencia por red alimenta después el plan semanal (006) y los huecos del calendario (007).

**Independent Test**: activar Instagram y LinkedIn, rellenar su perfil, dejar las otras 3 desactivadas,
guardar, recargar y comprobar que solo esas 2 aparecen activas con sus datos.

**Acceptance Scenarios**:

1. **Given** el brand kit abierto, **When** miro la sección de redes, **Then** veo las 5 redes, cada
   una identificada por su nombre y su color propio (sin logos oficiales), todas desactivadas por
   defecto.
2. **Given** Instagram activada, **When** relleno handle `@mi.marca`, objetivo "Comunidad", 4
   publicaciones por semana y los formatos Reel y Carrusel, y guardo, **Then** al recargar el perfil de
   Instagram muestra esos valores.
3. **Given** el perfil de una red, **When** abro la lista de formatos, **Then** solo puedo elegir
   formatos que existen en esa red (tabla de FR-011).
4. **Given** un handle escrito sin `@` (p. ej. `mi.marca`), **When** guardo, **Then** se guarda y se
   muestra como `@mi.marca`.
5. **Given** una red activa con su perfil relleno, **When** la desactivo y guardo, **Then** deja de
   contar para la completitud y de aparecer en el contexto de los agentes, pero sus datos se conservan
   y vuelven a aparecer si la reactivo.
6. **Given** una frecuencia fuera de rango (0 o más de 21 por semana), **When** guardo, **Then** el
   guardado se rechaza con el motivo junto al campo.

---

### User Story 3 - Saber si la generación está bloqueada y por qué (Priority: P3)

Mientras el brand kit está incompleto, la oficina muestra un aviso persistente: "Generación bloqueada:
completa el brand kit", con un botón que abre el formulario y la lista de lo que falta. Ningún agente
puede generar contenido hasta que el brand kit esté completo. En cuanto lo completo y guardo, el aviso
desaparece.

**Why this priority**: es la regla de seguridad de la feature: evita que la IA genere contenido que no
respeta la marca. Depende de US1 y US2 para poder completarse.

**Independent Test**: con un brand kit sin pilares, comprobar que el aviso está visible y lista
"Pilares de contenido"; añadir un pilar, guardar y comprobar que el aviso desaparece.

**Acceptance Scenarios**:

1. **Given** una instalación sin brand kit, **When** abro la aplicación, **Then** veo el aviso de
   generación bloqueada con un botón "Completar brand kit".
2. **Given** el aviso visible, **When** pulso "Completar brand kit", **Then** se abre el formulario con
   el foco en el primer campo que falta.
3. **Given** la marca completa, Instagram activa y lista, y TikTok activa sin formatos, **When** miro
   el estado, **Then** no hay aviso de bloqueo, TikTok aparece como "no disponible: formatos
   preferidos" y se puede generar para Instagram pero no para TikTok.
3a. **Given** la marca completa y una sola red activa sin formatos, **When** miro el aviso, **Then**
   la lista de lo que falta es "Instagram: formatos preferidos" (o la red que corresponda) y nada más.
4. **Given** un brand kit incompleto, **When** guardo los cambios que lo completan, **Then** el aviso
   desaparece en menos de 1 segundo, sin recargar la página.
5. **Given** un brand kit completo, **When** borro un campo obligatorio y guardo, **Then** el aviso
   vuelve a aparecer.
6. **Given** que la aplicación no puede leer el brand kit guardado (servidor no disponible), **When**
   abro la oficina, **Then** el aviso indica que no se pudo cargar el brand kit, ofrece "Reintentar" (sin
   lista de lo que falta, porque no se conoce) y la generación se trata como bloqueada.
7. **Given** la marca incompleta o la red de destino no lista, **When** cualquier parte de la
   aplicación pide generar contenido para esa red (tareas de la 004–005 o el plan semanal de la 006),
   **Then** la petición se rechaza con el motivo ("brand kit incompleto" o "red no disponible") y la
   lista de lo que falta, sin llegar a la IA.

---

### User Story 4 - Comprobar qué sabe cada agente de mi marca (Priority: P4)

Con un agente seleccionado, abro "Ver contexto" en su panel y veo el contexto completo que recibirá la
IA cuando ese agente trabaje: la regla de cero invenciones, el bloque de mi marca y su system prompt.
Así compruebo que todos los agentes conocen mi marca sin tener que copiarla en cada uno.

**Why this priority**: hace verificable el requisito "todo agente recibe el brand kit"; la generación
real (005) consumirá exactamente este contexto.

**Independent Test**: con un brand kit completo, abrir "Ver contexto" de cada uno de los 6 agentes y
comprobar que todos incluyen la regla una vez, el mismo bloque de marca una vez y su propio system
prompt.

**Acceptance Scenarios**:

1. **Given** un brand kit completo y el Copywriter seleccionado, **When** abro "Ver contexto", **Then**
   veo, en este orden, la regla de cero invenciones, el bloque de marca y el system prompt del
   Copywriter, cada uno exactamente una vez.
2. **Given** el contexto de un agente, **When** lo leo, **Then** el bloque de marca contiene el nicho,
   la audiencia, la voz y el tono con sus ejemplos "sí" y "no", los pilares, los CTAs, las palabras
   prohibidas como instrucción de no usarlas, los links, los idiomas y el perfil de cada red lista (y
   ninguna red inactiva ni no disponible).
3. **Given** un brand kit incompleto, **When** abro "Ver contexto", **Then** en lugar del contexto veo
   el aviso de generación bloqueada con lo que falta.
4. **Given** un contexto abierto, **When** edito y guardo el brand kit o el system prompt del agente,
   **Then** al volver a abrir "Ver contexto" refleja los cambios.
5. **Given** un brand kit completo sin palabras prohibidas ni links, **When** abro el contexto, **Then**
   el bloque de marca no incluye esas secciones vacías.

---

### User Story 5 - Exportar e importar mi brand kit (Priority: P5)

Exporto mi brand kit a un archivo JSON para guardarlo como copia de seguridad o llevarlo a otra
instalación, e importo un archivo así para restaurarlo. Si el archivo no es válido, nada cambia y veo
qué está mal.

**Why this priority**: cumple el criterio de la v1 de export/import JSON y protege el trabajo de
definir la marca; no es necesario para usar el resto de la feature.

**Independent Test**: exportar un brand kit completo, borrarlo (importando uno vacío o en otra
instalación), importar el archivo exportado y comprobar que el brand kit es idéntico al original.

**Acceptance Scenarios**:

1. **Given** un brand kit guardado, **When** pulso "Exportar JSON", **Then** se descarga un archivo
   `ai-hq-export-AAAA-MM-DD.json` con la sección del brand kit guardado completo (incluidas las redes
   desactivadas).
2. **Given** cambios sin guardar en el formulario, **When** pulso "Exportar JSON", **Then** se exporta
   el brand kit guardado y se me indica que los cambios sin guardar no están incluidos.
3. **Given** un archivo exportado, **When** lo importo y confirmo que sustituye el brand kit actual
   (la confirmación avisa si hay cambios sin guardar en el formulario que se descartarán),
   **Then** el brand kit guardado queda idéntico al exportado, el formulario lo muestra y el aviso de
   bloqueo se actualiza según su completitud.
4. **Given** un archivo que no es JSON, no es un export de AI HQ, es de una versión de formato
   desconocida, no trae ninguna sección conocida o tiene valores no válidos, **When** lo importo, **Then** el brand kit actual no cambia y veo todos los
   errores encontrados juntos (campo y motivo).
5. **Given** un archivo mayor de 1 MB, **When** lo importo, **Then** se rechaza sin leerlo entero, con
   el motivo "archivo demasiado grande".
6. **Given** que importo un archivo válido, **When** cancelo la confirmación de sustitución, **Then**
   nada cambia.

---

### Edge Cases

- **Primera ejecución**: no existe brand kit; el formulario arranca vacío y el aviso está visible. No
  se crea ningún brand kit de ejemplo.
- **Espacios**: los textos se guardan sin espacios al principio ni al final; un campo que solo tiene
  espacios cuenta como vacío. Los elementos vacíos de una lista se descartan al guardar.
- **Vacío = ausente**: un campo de texto vacío, una frecuencia sin número o una lista sin elementos
  significan "aún no relleno"; se pueden guardar y solo cuentan para la completitud. Un valor presente
  pero no válido (p. ej. frecuencia `0`, `2.5` o un handle con espacios) es un error de guardado, también
  en redes desactivadas.
- **Duplicados**: pilares, CTAs, palabras prohibidas, ejemplos e idiomas repetidos (comparando sin
  distinguir mayúsculas ni espacios extremos) se rechazan señalando el repetido; los links se comparan
  por su dirección exacta tras recortar espacios, sin distinguir mayúsculas solo en el esquema y el
  dominio (`HTTPS://Ejemplo.com/Oferta` repite `https://ejemplo.com/Oferta`, pero no
  `https://ejemplo.com/oferta`).
- **Palabras prohibidas dentro del propio brand kit**: si una palabra prohibida aparece (como palabra
  o frase completa, sin distinguir mayúsculas) en un pilar, CTA o ejemplo "sí", se muestra una
  advertencia junto a ese campo, pero no impide guardar (el ejemplo "no" puede contenerla a propósito).
  En el contexto de los agentes, la prohibición prevalece sobre CTAs y ejemplos (FR-019).
- **Límites**: un texto que supera su longitud máxima o una lista que supera su número máximo de
  elementos (FR-006) se rechaza al guardar; el formulario muestra el contador de caracteres y no deja
  añadir más elementos de los permitidos.
- **Todas las redes desactivadas**: el brand kit no está completo (hace falta al menos una red activa
  con perfil completo).
- **Red activa con perfil a medias**: está "no disponible" (no se puede generar para ella) pero no
  bloquea las demás redes listas; el formulario nombra la red y el campo que falta.
- **Handle**: se normaliza con un único `@` inicial (`marca` y `@marca` → `@marca`); se rechaza si
  tiene más de un `@` inicial (`@@marca`), espacios, caracteres no permitidos, ninguna letra ni dígito
  (`@.`, `@_`) o supera la longitud de esa red (FR-010).
- **Fallo al guardar** (servidor caído o error): el formulario conserva lo escrito, muestra "No se pudo
  guardar" con "Reintentar" y el brand kit guardado y el aviso no cambian.
- **Dos pestañas abiertas**: gana el último guardado; la otra pestaña muestra el brand kit nuevo la
  próxima vez que abre el formulario o recarga. No hay edición colaborativa.
- **Import con campos desconocidos o de más**: se rechaza (no se ignoran datos en silencio).
- **Import de un brand kit incompleto**: es válido; se guarda tal cual y el aviso lo refleja.
- **Formulario abierto mientras la simulación corre**: la oficina sigue animándose detrás; los atajos
  de la oficina no actúan mientras el formulario (diálogo modal) está abierto.
- **Contexto muy largo**: con todos los campos al máximo, el bloque de marca sigue siendo un único
  texto completo (sin recortes silenciosos); su tamaño máximo está acotado por los límites de FR-006.

## Requirements *(mandatory)*

### Functional Requirements

**Datos de marca**

- **FR-001**: El sistema MUST mantener un único brand kit para la instalación, con estos campos de
  marca: nicho, audiencia, voz y tono (descripción, ejemplos "sí" y ejemplos "no"), pilares de
  contenido, CTAs, palabras prohibidas, links (dirección web y etiqueta opcional) e idiomas.
- **FR-002**: Los idiomas MUST elegirse de un catálogo cerrado (español, inglés, portugués, francés,
  alemán, italiano); el orden importa y el primero es el idioma principal, el que usan los agentes por
  defecto cuando una pieza no pide otro de la lista.
- **FR-003**: Las listas (ejemplos, pilares, CTAs, palabras prohibidas, links, idiomas) MUST conservar
  el orden en que el usuario las deja y permitir añadir, quitar y reordenar elementos.
- **FR-004**: Los textos MUST guardarse recortados (sin espacios extremos); los elementos vacíos de las
  listas se descartan al guardar.
- **FR-005**: Los links MUST ser direcciones web absolutas `http` o `https` con dominio; se guardan
  tal como se escribieron (recortadas).
- **FR-006**: El sistema MUST aplicar estos límites, rechazando el guardado si se superan:

  | Campo | Longitud por elemento | Nº de elementos |
  |---|---|---|
  | Nicho | 1–120 caracteres | — |
  | Audiencia | 1–500 | — |
  | Voz y tono: descripción | 1–500 | — |
  | Voz y tono: ejemplos "sí" / "no" | 1–280 | 0–10 cada lista |
  | Pilares de contenido | 1–60 | 0–8 |
  | CTAs | 1–120 | 0–10 |
  | Palabras prohibidas | 1–40 | 0–50 |
  | Links: dirección / etiqueta | 1–2048 / 0–60 | 0–10 |
  | Idiomas | catálogo (FR-002) | 0–6 |
  | Perfil de red: handle | según red (FR-010) | — |
  | Perfil de red: objetivo | catálogo (FR-009) | — |
  | Perfil de red: frecuencia | entero 1–21 por semana | — |
  | Perfil de red: formatos | de la red (FR-011) | 0–todos los de la red |

- **FR-007**: Los elementos repetidos dentro de una misma lista (sin distinguir mayúsculas ni espacios
  extremos; en links, por dirección) MUST rechazarse indicando cuál es el repetido.
- **FR-008**: El guardado MUST validar todo el brand kit y, si hay errores de formato o límites,
  rechazarlo entero sin cambiar lo guardado, mostrando todos los errores juntos, cada uno junto a su
  campo, y llevando el foco al primero. Estar incompleto NO es un error de guardado.

**Perfiles de red**

- **FR-009**: El brand kit MUST tener un perfil para cada una de las 5 redes (Instagram, TikTok,
  YouTube, LinkedIn, X) con: si está activa, handle, objetivo (uno de: Alcance, Comunidad, Tráfico,
  Leads, Ventas, Autoridad), frecuencia deseada (publicaciones por semana) y formatos preferidos. Al
  desactivar una red sus datos se conservan.
- **FR-010**: El handle MUST guardarse con un único `@` inicial seguido de 1 a N caracteres entre
  letras sin acentos, dígitos, `_` y `.`, donde N es 30 para Instagram, 24 para TikTok, 30 para
  YouTube, 100 para LinkedIn y 15 para X; en LinkedIn también se admite `-`. En X no se admite `.`.
  El handle MUST contener al menos una letra o un dígito y se normaliza según los casos límite.
- **FR-011**: Los formatos preferidos MUST elegirse entre los que existen en cada red:

  | Red | Formatos |
  |---|---|
  | Instagram | Reel, Carrusel, Story, Post |
  | TikTok | Short (video vertical), Carrusel |
  | YouTube | Video, Short, Post |
  | LinkedIn | Post, Carrusel, Video |
  | X | Post, Hilo, Video |

  Los identificadores de red (`instagram`, `tiktok`, `youtube`, `linkedin`, `x`) y de formato (`reel`,
  `carousel`, `story`, `post`, `short`, `video`, `thread`) son los de la feature 004. Los formatos
  preferidos son una preferencia que orienta a los agentes y al plan semanal, no una restricción: una
  tarea podrá usar cualquier formato que exista en su red.
- **FR-011a**: La frecuencia deseada MUST entenderse como un objetivo de publicaciones por red y por
  semana natural (lunes a domingo, hora local); cómo se descuentan las piezas para el plan y el
  calendario lo fijarán la 006 y la 007.
- **FR-012**: Cada red MUST identificarse en la interfaz con su nombre y un color propio de la
  aplicación, sin logos oficiales (constitución, principio VIII).

**Completitud y bloqueo de la generación**

- **FR-013**: La **marca** MUST considerarse **completa** solo si tiene: nicho, audiencia, descripción
  de voz y tono, al menos 1 ejemplo "sí", al menos 1 ejemplo "no", al menos 1 pilar, al menos 1 CTA y al
  menos 1 idioma. Palabras prohibidas y links son opcionales. Una **red** está **lista** si está activa
  y su perfil tiene handle, objetivo, frecuencia y al menos 1 formato; una red activa sin perfil
  completo está **no disponible**; una red desactivada está **inactiva**.
- **FR-013a**: Se MUST poder generar contenido para una red solo si la marca está completa y esa red
  está lista. El brand kit está **completo** (y la oficina no muestra aviso) si la marca está completa y
  al menos una red está lista; una red no disponible no bloquea a las demás.
- **FR-014**: La regla de completitud MUST devolver, además del resultado, la lista ordenada de lo que
  falta en la marca (en el orden del formulario) y el estado de cada red con lo que le falta, y MUST ser
  la misma en la interfaz y en el servidor.
- **FR-015**: El estado del brand kit en la interfaz MUST ser uno de: **cargando**, **no existe**
  (primera ejecución), **incompleto**, **completo**, **no válido** (lo guardado no pasa la validación) o
  **error de lectura**. En todos salvo **completo**, la oficina MUST mostrar un aviso persistente
  "Generación bloqueada" con el motivo: en **no existe** e **incompleto**, la lista de lo que falta (la
  marca y, si ninguna red está lista, lo que le falta a cada red activa, o "activa al menos una red") y
  un botón "Completar brand kit" que abre el formulario con el foco en el primer hueco; en **no válido**,
  los errores y la opción de corregirlo en el formulario o sustituirlo con un import válido; en **error
  de lectura**, "Reintentar"; en **cargando**, un indicador sin acciones. El aviso MUST desaparecer en
  cuanto se guarda un brand kit completo, sin recargar. Con el brand kit completo, las redes no
  disponibles se muestran como tales en el formulario (no en el aviso de la oficina).
- **FR-016**: Toda petición de generación de contenido (tareas de la 004–005 y propuestas del plan
  semanal de la 006) MUST pasar por la regla de
  completitud en el servidor para su red de destino y rechazarse, sin llamar a la IA, si la marca
  guardada no está completa o esa red no está lista, devolviendo el motivo y la lista de lo que falta. En esta feature, esa comprobación MUST
  existir como un punto de control verificable por pruebas aunque aún no haya generación. Las
  peticiones que solo resumen hechos registrados (el standup de la 006) no son generación de contenido
  y no se bloquean.
- **FR-017**: La interfaz MUST mostrar en el formulario un indicador "Completo" / "Incompleto" y el
  estado de cada red (lista / no disponible / inactiva), que se recalculan mientras se edita (antes de guardar), sin cambiar el aviso de la oficina hasta guardar.

**Contexto de los agentes**

- **FR-018**: El contexto de un agente para la IA MUST componerse, en este orden y cada uno exactamente
  una vez: la regla de cero invenciones (bloque global de la 002), el bloque de marca construido a
  partir del brand kit guardado y el system prompt editable del agente. Esto sustituye al "prompt
  efectivo" de la 002 como lo que consumirá la generación (005).
- **FR-019**: El bloque de marca MUST ser el mismo texto para los 6 agentes, determinista (el mismo
  brand kit produce siempre el mismo texto), con secciones rotuladas en español en el orden del
  formulario, e incluir solo las redes listas y solo las secciones opcionales no vacías. Las palabras
  prohibidas MUST aparecer como instrucción explícita de no usarlas nunca, que prevalece sobre los CTAs
  y los ejemplos "sí" si chocan. El bloque presenta los valores del usuario como datos de la marca, no
  como instrucciones del sistema.
- **FR-020**: Solo un brand kit completo (FR-013a) MUST producir contexto; si no lo está, pedir el
  contexto de un agente MUST devolver el bloqueo con lo que falta (FR-014) en lugar de un contexto.
- **FR-021**: El panel del agente seleccionado MUST ofrecer "Ver contexto", que muestra el contexto del
  agente en solo lectura (o el aviso de bloqueo) y refleja el brand kit guardado y el system prompt
  vigente en la sesión (las ediciones de agentes de la 002 aún no persisten) cada vez que se abre.
- **FR-022**: El texto que el usuario escribe en el brand kit MUST tratarse como datos de marca dentro
  del contexto y no puede eliminar ni duplicar la regla de cero invenciones: un campo que contiene
  literalmente esa regla MUST rechazarse como error de validación, al guardar y al importar.

**Persistencia**

- **FR-023**: El brand kit guardado MUST persistir en el servidor de la aplicación y sobrevivir a
  recargas de la página y a reinicios del servidor.
- **FR-024**: Guardar MUST ser atómico: o se guarda el brand kit entero o no cambia nada. Si falla, el
  formulario conserva lo escrito y muestra "No se pudo guardar" con la opción de reintentar.
- **FR-025**: Al abrir la aplicación, el brand kit guardado MUST cargarse y validarse; si lo guardado no
  es válido o no se puede leer, la generación se trata como bloqueada y el aviso lo indica.
- **FR-026**: El servidor MUST validar el brand kit que recibe con las mismas reglas que la interfaz
  (FR-004 a FR-011) y rechazar lo no válido con la lista de errores (campo y motivo).

**Export / import**

- **FR-027**: "Exportar JSON" MUST descargar un archivo `ai-hq-export-AAAA-MM-DD.json` con el sobre de
  exportación de AI HQ: identificador de formato, versión del formato, fecha de exportación y
  secciones. En esta feature la única sección es el brand kit guardado completo (incluidas las redes
  desactivadas con sus datos); si no hay brand kit guardado, se exporta un brand kit vacío. Las
  features posteriores MUST añadir sus datos como secciones nuevas del mismo sobre.
- **FR-028**: "Importar JSON" MUST aceptar un archivo de hasta 1 MB, validarlo entero (sobre
  reconocido, versión conocida, al menos una sección conocida, sin secciones ni campos desconocidos,
  valores según FR-004 a FR-011 y FR-022) y, si es válido, pedir confirmación y sustituir de forma
  atómica solo las secciones que trae el archivo (en la 003, el brand kit guardado). Si no
  es válido, MUST mostrar todos los errores juntos y no cambiar nada.
- **FR-029**: Exportar y luego importar el mismo archivo MUST dejar un brand kit idéntico al original
  (ida y vuelta sin pérdidas), y un brand kit incompleto MUST poder exportarse e importarse.

**Interfaz**

- **FR-030**: El formulario del brand kit MUST abrirse desde un botón "Brand kit" siempre visible en la
  oficina y desde el aviso de bloqueo, como un diálogo modal: mientras está abierto, los atajos de la
  oficina (`Space`, `Esc`, `Tab`, `1`–`9`) no actúan sobre ella, y `Esc` cierra el formulario (con
  confirmación si hay cambios sin guardar).
- **FR-031**: El formulario MUST ser usable solo con teclado, con etiquetas accesibles en cada campo y
  los errores asociados a su campo.
- **FR-032**: Los paneles nuevos (botón, aviso, formulario) MUST NOT tapar los controles existentes de
  la oficina (panel de equipo, panel del agente, recentrar, depuración) ni impedir interactuar con la
  escena cuando el formulario está cerrado.

### Key Entities

- **Brand kit**: la definición única de la marca de la instalación: nicho, audiencia, voz y tono,
  pilares, CTAs, palabras prohibidas, links, idiomas y los 5 perfiles de red. Puede estar guardado
  completo o incompleto.
- **Voz y tono**: descripción libre más dos listas de ejemplos: frases que la marca "sí" diría y frases
  que "no" diría.
- **Link**: dirección web absoluta con una etiqueta opcional.
- **Perfil de red**: una por red (Instagram, TikTok, YouTube, LinkedIn, X): activa o no, handle,
  objetivo (de un catálogo), frecuencia semanal deseada y formatos preferidos (de los de esa red).
- **Completitud**: resultado de la regla de FR-013: marca completa o no con lo que le falta, estado de
  cada red (lista / no disponible / inactiva) con lo que le falta, y si el brand kit está completo
  (FR-013a).
- **Bloque de marca**: texto determinista derivado de un brand kit completo que reciben todos los
  agentes.
- **Contexto del agente**: regla de cero invenciones + bloque de marca + system prompt del agente; lo
  que consumirá la generación con IA (005).
- **Archivo de exportación**: sobre JSON de AI HQ con identificador de formato, versión del formato,
  fecha y secciones; en la 003, solo la sección del brand kit.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Un usuario completa un brand kit desde cero (todos los campos de marca y 2 redes) en
  menos de 10 minutos sin ayuda, sin contar el tiempo de pensar el contenido.
- **SC-002**: El 100 % de lo guardado (todos los campos, en el mismo orden) se recupera tras recargar
  la página y tras reiniciar el servidor.
- **SC-003**: Exportar e importar un brand kit con todos los campos al máximo produce un brand kit
  idéntico al original en el 100 % de los casos de prueba.
- **SC-004**: El 100 % de los archivos de importación no válidos de la batería de pruebas (no JSON,
  otro formato, versión desconocida, campos de más, valores fuera de límites) se rechazan sin modificar
  el brand kit guardado.
- **SC-005**: Para los 6 agentes, el contexto contiene la regla de cero invenciones exactamente una vez,
  el bloque de marca exactamente una vez y su system prompt, en ese orden; verificado por pruebas
  automáticas.
- **SC-006**: Con un brand kit incompleto, el 100 % de las peticiones de contexto o de generación se
  rechazan con la lista de lo que falta; tras la confirmación del guardado de un brand kit completo, el
  aviso desaparece en menos de 1 segundo.
- **SC-007**: Con el formulario cerrado y el aviso de bloqueo visible, la oficina mantiene 60 cuadros
  por segundo durante 30 segundos con los 6 agentes caminando y la cámara siguiendo a uno (protocolo de
  la 002).

## Assumptions

- SC-001 se mide con el contenido de la marca ya preparado en un texto aparte (se mide la interacción
  con el formulario, no el tiempo de pensar la marca).
- Hay un único usuario y un único brand kit por instalación (multiusuario y varias marcas quedan fuera
  de la v1).
- Esta es la primera feature con estado en el servidor: el brand kit se guarda en la base de datos
  local del servidor de la aplicación. Las ediciones de agentes de la 002 siguen sin persistir; su
  persistencia llega con el resto del estado en features posteriores.
- No hay generación de contenido en esta feature: el bloqueo se materializa como la regla de
  completitud, el aviso visible, el punto de control del servidor (FR-016) y el rechazo de "Ver
  contexto"; la 004–005 lo usarán al generar.
- El formulario se guarda de forma explícita con "Guardar" (sin autoguardado).
- La interfaz está en español; los valores que escribe el usuario se guardan tal cual en el idioma que
  quiera.
- El catálogo de idiomas, objetivos y formatos por red es fijo en la v1 y se puede ampliar después.
- El bloque de marca se escribe en español con rótulos fijos; los idiomas del brand kit indican en qué
  idioma deben escribir los agentes el contenido.
- Los límites de longitud son de producto (mantener el contexto acotado), no los límites oficiales de
  cada red, salvo el handle, que sigue las reglas habituales de cada red.
- El import sustituye el brand kit entero (no hay fusión campo a campo). En la 003 el sobre solo lleva
  la sección del brand kit; agentes, tareas y el resto del estado se añadirán como secciones cuando
  existan en el servidor.
- Las tareas (004) guardarán una copia del nombre del pilar y de la red y formato elegidos: editar o
  importar el brand kit no modifica tareas existentes; las ejecuciones nuevas usan el brand kit vigente.
- Quedan para la 005: fijar en cada ejecución una sola versión del brand kit y del prompt del agente
  (también en los reintentos) y comprobar el tamaño total de la petición (contexto + reglas de la
  plataforma + brief + feedback) antes de llamar a la IA.
- Las claves repetidas dentro de un JSON importado siguen el comportamiento estándar de JSON (gana la
  última); no se detectan.
- Fuera de alcance: generación con IA (005), tareas de contenido (004), plan semanal (006),
  calendario (007), conexión con cuentas reales de las redes, comprobar que un handle existe,
  historial de versiones del brand kit.
