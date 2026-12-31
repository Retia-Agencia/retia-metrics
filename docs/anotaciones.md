# Anotaciones de UI y UX

Bandeja única de lo que sale de recorrer la app a mano: cambios que queremos, aclaraciones y usabilidad.
**Quienes usan el CRM no son técnicos**: cada anotación se mira con esa vara.

## Cómo se usa

- Una anotación por fila, con id `A-NN` que no se reutiliza. Se agrega abajo, nunca se reescribe la de otro.
- **Tipo:** `cambio` (algo que hay que construir o rehacer) · `aclaración` (una duda de cómo funciona;
  se responde aquí) · `bug`.
- **Destino:** el ticket donde vive el trabajo. Si ya existe, el ticket lleva un bloque "Anotaciones" que
  **cita el id, no copia el texto**. Si no cabe en ninguno, queda `sin ticket` hasta que se cree uno.
- **Estado:** `abierta` · `en ticket` · `resuelta` (con fecha) · `descartada` (con por qué).
- Las aclaraciones respondidas se quedan: son el manual que alguien más va a buscar.

## Recorrido 1 · 30-sep · desarrollo (developer, gerente y closer, contra producción)

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-01 | Ficha del Deal | aclaración | ¿Cómo se le asigna un producto a un Deal? | 074 | resuelta · 30-sep (abajo) |
| A-02 | Ficha del Deal | cambio | La ficha nombra los objetos que tiene colgados (llamadas, abonos, actividades) pero no se puede hacer clic para ver el detalle de cada uno. Cada objeto tiene que ser un enlace a su propia vista. | 075 | en ticket |
| A-03 | Ficha del Deal → Llamadas | cambio | "Agregar llamada" solo **crea** una llamada a mano. Debería dejar **elegir una de las sueltas** (llamadas sin deal) del programa, y crear a mano solo si no está. Hoy asignar una suelta solo se hace desde el lado de la llamada (Inbox y Calls). | 075 | reemplazada · 9-oct: el 219 (ADR 0081) quitó "Agregar llamada" de la ficha y la cita se registra dentro de Mover; ofrecer ahí las sueltas del programa queda pendiente (075) |
| A-04 | Navegación (closer) | aclaración | El closer solo ve Mi día, Personas, Productos, Recursos y Ajustes. ¿Qué va a ver? | 097, 094 | resuelta · 30-sep (abajo) |
| A-05 | Mi día / Inbox | aclaración + cambio | ¿En qué se convierte Mi día? Propuesta: el hub del closer, con todo lo suyo (Deals, Llamadas, Students…). | 071, 075 | resuelta la aclaración · el hub queda en 075 |
| A-06 | Todas | cambio | Regla general: ninguna pantalla crece en scroll infinito con cada entrada nueva (paginar o limitar). Y las subsecciones no se apilan una encima de otra: se elige cuál se ve (tabs, filtros o plegables) para no tener que pasar por todas. | 075 (criterio transversal) | en ticket |
| A-07 | Deals (Kanban) | cambio | La página no hace scroll vertical: es fija y cada etapa hace scroll por dentro. Al pie de cada etapa, el **valor total en USD** que hay sentado en ella en ese momento. | 075 | en ticket |
| A-08 | Deals (Kanban) | cambio | Al arrastrar un Deal, acercarlo al borde tiene que desplazar el tablero a izquierda o derecha para llegar a las etapas que no caben en pantalla. | 075 | en ticket |
| A-09 | Personas / Leads | cambio | Los leads se ven en tabla, como una hoja histórica, paginada de a 25 o 50, **sin esperar a que se busque a alguien**, y con los **campos crudos del envío**. | 072 | resuelta · cierra con 072 (marcado el 3-oct por la sesión central) |
| A-10 | Cohortes | aclaración + cambio | ¿Dónde se manejan las cohortes? Hay que poder crearlas, asociarlas a su programa y darles fecha de inicio. | 014 (existe), 100 | resuelta la aclaración · lo visible queda en 100 |
| A-11 | Personas / Leads | aclaración + cambio | ¿Por qué existe Personas si ya hay Leads? Leads es la que debe tener todo lo de A-09 (y la búsqueda). Personas se retira. | 072 | resuelta · cierra con 072 (marcado el 3-oct por la sesión central) |
| A-12 | Leads → Posibles duplicados | cambio | El aviso de posible duplicado tiene que traer **pegado el lead que cree que es el mismo**, lado a lado y con la razón (el teléfono en común), para decidir ahí sin buscar a nadie. Es un caso del principio P-1. | 072, 075 | resuelta · 9-oct (075): la lista de Leads y Mi espacio muestran correo principal, correo nuevo y teléfono en común lado a lado; la ficha del deal ya lo hacía. Una sola respuesta: `telefonosEnComun` |
| A-13 | Ficha del Deal | cambio | Un bloque de **Alertas** en el Deal: en **rojo** lo urgente que falta llenar; en **amarillo**, dicho explícito, lo que el Deal necesita para pasar a la siguiente etapa. Que el closer no tenga que memorizar el flujo. | 128 | resuelta · 2-oct (128): bloque de Alertas en la ficha, rojo lo urgente y amarillo "Para avanzar" con lo que pide el motor |
| A-14 | Personas / Leads | aclaración | ¿Cuál es la diferencia entre Leads y Personas? Está muy confuso. | 072 | resuelta · 30-sep (abajo) |

## Recorrido 2 · 1-oct · revisión visual del 139 (closer, base local con un envío real copiado de producción)

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-15 | Ficha del Deal → Facturación | cambio | "Cambiar cohorte" sale dos veces: en el encabezado del bloque y otra vez junto a la cohorte, abajo. Basta uno. Venía del 074. | 075 | resuelta · verificada el 9-oct (075): "Cambiar cohorte" sale una vez |
| A-16 | Ficha del Deal → Facturación | cambio | A 375 px el encabezado del bloque (título, "Cambiar cohorte" y "Registrar abono") no cabe y el botón queda pegado al borde de la tarjeta. Venía del 074. | 075 | resuelta · 8-dic: no se reproduce (Cambiar cohorte salió del bloque con A-134; a 375 px ningún botón toca el borde ni desborda) |
| A-17 | Ficha del Deal → Cabecera y Facturación | cambio | Cuando no hay valor vendido, el saldo dice "sin precio de contrato registrado" en la fuente de cifras (`cifra`); es texto, no una cifra, y se lee como un número roto. | 075 | resuelta · 9-oct (075): en la ficha ya estaba; Students deja de pintar el texto con `cifra` |
| A-18 | Ficha del Deal → Perfil | aclaración | Las respuestas del formulario repiten datos que ya están en otros bloques: correo y WhatsApp (en Lead y contactos) y las variables de Typeform como `variable:lead_value` o `variable:tag_lead_quality` (ya arriba como lead value y quality). El 139 solo quita las llaves `utm_*`. ¿Se ocultan también estas, y con qué regla? Decisión de desarrollo. | sin ticket | abierta |

## Recorrido 3 · 2-oct · ticket 153 (closer `mani.closer`, base local desechable con el seed del 153)

Recorrido parcial de `docs/pruebas-operacion-comercial.md` (33 pruebas), cortado por uso. Pasaron, sin errores de consola: 1, 5,
6, 8, 10, 12, 14, 15, 17, 18, 19, 20, 22, 26 y 31. (El primer registro decía "17 de 40" y daba por pasadas la 38 y la 40, que no
existen.) El resto quedó para el recorrido 4.

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-19 | Seed local (153) | cambio | Los deals de volumen nacen como **históricos** (`abrirDealesHistoricos`), y el motor les perdona el área y el valor vendido: un deal pasó a Compromiso Verbal sin área. Las pruebas de requisitos no muerden sobre ellos. Además todos tienen dueño, así que "Por settear" sale vacío y la prueba 4 (tomar un lead) no se puede hacer. El seed tiene que dejar deals no históricos y algunos sin dueño en Potencial y Registrado. | 153 | resuelta: rama `153-a19-seed` (6 deals sin dueño por la regla real, 6 no históricos de `mani.closer`; el seed ahora pide `aplicarReglaDeDeals: true`, que no viene por defecto) |
| A-20 | Ficha del Deal → Actividades | usabilidad | "Registrar" queda deshabilitado mientras la nota esté vacía y no dice por qué. El canal es opcional y no hay campo de fecha, pero la alerta pide "el contacto, con fecha y canal". Que la alerta y el formulario digan lo mismo. | 155 | resuelta · 2-oct (155): el mensaje dice "Falta registrar un contacto con el lead." y el formulario avisa "Escribe una nota para registrar." |
| A-21 | Ficha del Deal y Inbox → Registrar abono | usabilidad | "Registrar abono" se ofrece en En gestión y en Agendado (Inbox, "Lo mío que necesita atención"), donde el motor lo rechaza: el closer llena el formulario entero antes de que se lo digan. Esconderlo donde no aplica, o avisar antes. | 155 | resuelta · 2-oct (155): `aceptaAbono` en `lib/deals/etapas.ts` responde para la reja y las dos pantallas |
| A-22 | Ficha del Deal → Alertas | cambio | Al agendar una cita para hoy a las 4 p. m. (eran las 2:40), sale en rojo "La llamada de hoy no tiene resultado" antes de que la llamada ocurra. El "no value" debe esperar a que pase la hora. | 155 | resuelta · 2-oct (155): entra la llamada cuya HORA ya pasó (desarrollo: hora pasada + título) |
| A-23 | Ficha del Deal → Llamadas | cambio | Se aceptó el Grain de una cita fechada el 5-oct (futura) y el deal pasó a Atendido. Una llamada que no ha pasado no debería poder marcarse como ocurrida. | 155 | descartada · 2-oct: el link de Grain no trae fecha y desarrollo prefiere confiar en el closer antes que poner una reja |
| A-24 | Registrar abono → mensaje de sobrepago | cambio | "El abono (497.01 USD) supera el saldo del deal (497.00 USD)": punto decimal, contra el contrato de `lib/format.ts` (coma decimal). | sin ticket | resuelta 2-oct (O2-d, desarrollo B): el mensaje usa `usd` de `lib/format.ts` ("USD 497,01"); test en `abonos-del-deal` |
| A-25 | Ficha del Deal → Alertas en Ganado Pago Parcial | aclaración | "Otra ruta: Contactado / Calificado / Atendido / Compromiso Verbal" son las vueltas del sistema al anular el abono (A1), no rutas del closer. Se leen como opciones. | 155 | resuelta · 2-oct (155): "Para avanzar" muestra solo flechas que no son del sistema (desarrollo) |
| A-26 | Inbox → "Llamadas de hoy sin resultado" | aclaración | Lista llamadas del 8 al 25 de septiembre bajo el título "de hoy". O el título dice "pasadas sin resultado", o la lista se limita a hoy. | 155 | resuelta · 2-oct (155): la lista se titula "Llamadas que ya pasaron sin resultado" y conserva las viejas (desarrollo) |

## Recorrido 4 · 2-oct · ticket 153 (closer `mani.closer` y gerente, base local resembrada con A-19)

Las 18 que faltaban. Pasaron: 2, 3, 7, 9, 11, 16, 21, 23, 24, 25, 27, 29, 32 y 33. La 15, la 16 y la 24 se repitieron sobre
deals **no históricos** (`req-*`): ahí el área sí se exige y A1 sí baja de Completo a Parcial. Con hallazgo: la 4 y la 5 (la lista
estaba vieja contra el ADR 0071, ya corregida), la 13 (A-27), la 24 sobre un histórico (A-30) y la 30 (la prueba describía otra
pantalla, ya corregida). La 28 no se pudo: el seed no deja ningún "se perdió en el Calendly". Consola: solo ruido de entorno
(logins contra la base vieja, el websocket del reinicio, los 404 de la 32) y A-32.

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-27 | Ficha del Deal → Alertas | cambio | Un deal pasado a Atendido sin Grain muestra "Sin Grain" en la fila de la llamada, pero el bloque de Alertas no dice nada. La prueba 13 (ADR 0066) espera la alerta en rojo en la ficha y la tarjeta. | 155 | resuelta · 2-oct (155): alerta roja "La llamada atendida no tiene el link de Grain." con `esAtendidaSinGrain` |
| A-28 | Ficha del Deal → Log de eventos | cambio | Ediciones que no son altas salen tituladas **"Deal creado"**: reclamar el deal, congelar el valor vendido al calificar y poner el área al comprometer. El que lee el log cree que el deal se creó tres veces. | 155 | resuelta · 2-oct (155): solo el primer grupo de un registro es "creado"; llenar un campo vacío después es "editado" |
| A-29 | Avisos de la ficha (toasts) | cambio | Al anular un abono el aviso dice "El deal volvió a compromiso_verbal." y "...a ganado_parcial.": el nombre interno de la etapa, no el de pantalla (`nombreDeEtapa`). | sin ticket | resuelta 2-oct (O2-d, desarrollo B): el aviso de anular usa `nombreDeEtapa` (por props, sin importar el motor al cliente) |
| A-30 | Anular abono sobre un deal histórico | aclaración | En un Completo histórico sin valor vendido, anular un abono no lo baja a Parcial: el saldo es desconocido y A1 no corre (`lib/deals/abonos.ts`). Los deals migrados (078) son históricos: o la migración les escribe valor vendido, o se acepta que anular sobre ellos no recalcula la etapa. Decisión de desarrollo antes del 078. | 078 | decidida (desarrollo, 2-oct): la migración intenta mapear el valor vendido desde la hoja; si la fila no lo tiene, queda nulo como rareza y se acepta el límite. Escrito en el 078, decisión 6 |
| A-31 | Ficha del Deal → Origen | cambio | "Fecha del envío" muestra la hora de ingesta (2 oct, 14:57), no la del envío (29 y 30 sep, que la ficha del lead sí muestra bien). | sin ticket | resuelta 2-oct (O2-d, desarrollo B): la ficha del deal lee `submissions.fecha_envio` (o la de llegada si falta, como la ficha del lead); test en `origen-del-envio` |
| A-32 | Página 404 (programa ajeno) | aclaración | La consola dice "Encountered a script tag while rendering React component" alrededor del 404. No rompe nada visible; hay que ubicar qué componente lo emite. | 155 | resuelta · 2-oct (155) sin cambio: lo emite el `<script>` inline de `next-themes` 0.4.6 (`ThemeProvider`) cuando el árbol se vuelve a montar en el cliente al 404; `scriptProps` solo agrega atributos, solo pasa en desarrollo y no rompe nada. Si molesta, se resuelve cambiando o actualizando la dependencia |
| A-33 | Ficha del Deal recuperado | usabilidad | Tras recuperar un Cierre perdido a En gestión, la cabecera sigue mostrando "Motivo del cierre: Sin dinero para invertir ahora". O se oculta fuera de Cierre perdido, o se rotula como "último motivo de cierre". | sin ticket | resuelta 2-oct (O2-d, desarrollo B): "Motivo del cierre" solo se muestra en Cierre perdido; el motivo viejo queda en el log |

## Recorrido 5 · 2-oct · onboarding de los closers nuevos (desarrollo en vivo, cuenta de closer en `dev:local`)

Desarrollo le mostró el CRM a los dos closers nuevos con operaciones. Prioridad que dejó: *"que el manejo comercial sirva
100%"*, súper intuitivo y estandarizado para que las métricas salgan solas. Decisiones en el ADR 0075 (A-34 a A-39)
y el ADR 0076 (A-40, propuesto).

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-34 | Ficha del Deal → Llamadas | cambio | Una re-agenda hablada con la persona lleva el link que sea (Meet, Zoom, Calendly), no solo de Calendly. | 156 | resuelta · cierra con 156 (marcado el 3-oct por la sesión central) |
| A-35 | Registrar abono | cambio | El comprobante no puede bloquear el abono: si no se tiene, el deal entra a Ganado igual y queda una alerta hasta pegarlo. | 156 | resuelta · cierra con 156 (marcado el 3-oct por la sesión central) |
| A-36 | Ficha del Deal → Alertas | cambio | Las alertas no van como franja encima del lead: son su propio recuadro. | 156 | resuelta · cierra con 156 (marcado el 3-oct por la sesión central) |
| A-37 | Ficha del Deal | cambio | Mover un deal pide mucha memoria. Una sección "Transición" con un botón por cada etapa a la que puede ir, con su tag; el botón abre el pop-up con lo necesario. | 156 | resuelta · cierra con 156 (marcado el 3-oct por la sesión central) |
| A-38 | Deals (Kanban) | cambio | Arrastrar una tarjeta a una etapa abre el MISMO pop-up de A-37. | 156 | resuelta · cierra con 156 (marcado el 3-oct por la sesión central) |
| A-39 | Deals (Kanban) | cambio | Un closer no ve todos los deals ni elige dueño: solo ve los suyos. | 156 | resuelta · cierra con 156 (marcado el 3-oct por la sesión central) |
| A-40 | Deal con llamada | cambio | Setter y closer son personas distintas con el mismo rol. Un deal con llamada es siempre de quien da la llamada; el setter queda con su crédito como marca, y el deal se queda con él hasta que la cita entra por Calendly. Riesgo: el lead agenda con otro correo. | 157 | resuelta · cierra con 157 (marcado el 3-oct por la sesión central) |
| A-41 | Regla de entrada | aclaración | Closer C (closer nuevo): un parcial es "basura" para un closer; se recupera con retargeting del píxel de Meta, no con el setter. Operaciones: a los parciales se les da contacto automático (IA, Kapso), nunca una reunión. Desarrollo: se deja como está (GC-27, ningún envío sin deal) hasta hablarlo con operaciones y Gerencia. | sin ticket | ✅ cerrada (desarrollo, 2-oct): los parciales siguen abriendo deal en Potencial, como en 30X |
| A-42 | Reporte del día | cambio | Operaciones pide un mensaje diario por closer (agendadas, canceladas, efectivas, ventas, objeciones, sin fit). Lo arma el CRM, no el closer a mano. | 158 | en ticket (falta decidir cómo se registran las objeciones) |

### Lo que dejó la llamada fuera de la pantalla (operación, no código)

- **Programas nuevos:** los de closer C y creador C. Hay que crearlos de punta a punta (`docs/operations.md` §2.1:
  programa, Calendly con round robin, formulario, fuente y secreto) **antes del lunes 5-oct**, que es cuando arrancan.
- **Accesos:** los dos closers nuevos mandan su correo; se dan de alta con membresía en su programa y cada uno
  asigna su cuenta de Calendly desde `/perfil` (ADR 0074).
- **Disponibilidad para el Calendly** (lo configura operaciones): uno de 6 a 10 p. m. de lunes a jueves y desde las 5
  los jueves y viernes; el otro de 5 a 9 p. m.
- **Grabaciones:** Grain, como el resto de closers de Retia. El link va en la llamada al marcar que terminó.
- **Material:** el manual de operación comercial (154) más una versión corta solo con las 11 etapas.
- **Fuera del CRM:** pushes de Juanito (la noche antes, la mañana y minutos antes), WhatsApp Business para cada
  closer, el grupo "onboarding closers", la llamada de prueba con closer A y la reunión del pitch con closer C.

## Recorrido 6 · 2-oct (noche) · notas de desarrollo probando el CRM + audit de la sesión central

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-43 | Ficha del Deal → Actividades y Transición | cambio | El formulario de Actividades siempre abierto estorba. Una sola tarjeta de Transición con botones para cambiar de etapa y para registrar lo que no cambia de etapa (contacto, intento, nota, pendientes); cada botón abre su pop-up. | 162 | resuelta · 3-oct (162, `cp-20261003-1`) |
| A-44 | Ficha del Deal → Transición | cambio | Los botones de etapa tienen un cuadro gris alrededor. Solo el botón redondo del color de la etapa, todos del mismo ancho (el del nombre más largo). | 162 | resuelta · 3-oct (162, `cp-20261003-1`) |
| A-45 | Ficha del Deal → Llamadas y tab Calls | cambio | No se distingue la cita activa de las reagendadas, canceladas o tenidas. Clic en una llamada (ficha o Calls) abre su detalle con link y demás; en Calls, con botón "Ir al deal" en vez de navegar al deal. | 163 | resuelta · 3-oct (163, `cp-20261003-1`) |
| A-46 | Mi día | cambio | Un landing por closer: su perfil, sus programas, sus deals en tarjetas con filtros, sus llamadas, sus students. Decidido: `/mi-dia` pasa a "Mi espacio"; el Inbox sigue como cola compartida del programa. Cierra la pregunta de A-05. | 164 | resuelta · cierra con 164 (marcado el 3-oct por la sesión central) |
| A-47 | Cohortes | cambio | ¿Cómo funciona Próxima cohorte? Se debe poder crear la siguiente (C{n+1}). Decidido: botón del administrador; el CRM pone el código. | 165 | resuelta · 3-oct (165, `cp-20261003-1`) |
| A-48 | Registrar abono → plataforma | aclaración + cambio | ¿La plataforma es por programa? ¿Dónde se configura? Sí, por programa (ADR 0034), en `/ajustes/catalogos` o al crear un enlace de pago; no se ve en ningún lado y un programa sin plataformas muestra el selector vacío. | 166 | resuelta · 3-oct (166, `cp-20261003-1`) |
| A-49 | Próxima cohorte (regla) | bug | La ficha dice que se retoma con un contacto desde el inicio de ventas de la destino, pero `lib/deals/actividades.ts` la retoma con cualquier contacto y muda el deal a una cohorte que no ha empezado. | 165 | resuelta · 3-oct (165, `cp-20261003-1`) |
| A-50 | Pop-up de Próxima cohorte | bug | El selector de cohorte destino ofrece toda cohorte no cerrada, incluida la del deal; el servidor la rechaza después de llenar el pop-up. | 165 | resuelta · 3-oct (165, `cp-20261003-1`) |
| A-51 | Usuarios → `closer_id` | cambio | `closer_id` identifica operaciones y es texto a mano. Decidido: la identidad es `users.id` (la pone la base, única, string); el abono pasa a FK y un usuario nuevo no necesita `closer_id`; el texto se retira tras el corte. | 167, 159 | en ticket |

### Principios que salen del recorrido

Reglas de UI que aplican a toda pantalla, no a una. El 075 las usa como criterio de revisión.

- **P-1 · El CRM trae el contexto, el usuario no lo busca (A-12).** Cuando el sistema sospecha algo
  (un duplicado, una llamada que podría ser de un deal, un deal sin producto, un lead que volvió a
  llenar el formulario), muestra **el candidato concreto y la razón**, y la acción para resolverlo en el
  mismo lugar. Un aviso que obliga a abrir otra pantalla y buscar a mano no está terminado. A-03 es el
  mismo principio aplicado a las llamadas sueltas.
- **P-2 · Nada crece sin tope y nada se apila (A-06).** Paginado o limitado; las subsecciones se eligen,
  no se recorren.

## Recorrido 7 · 3-oct · desarrollo (gerente y "como closer") + audit de la sesión central

Diecinueve notas de desarrollo y el audit del repo que las acompañó. El principio que las ordena es el ADR 0077: cada dato
vive en la pantalla de su objeto, y lo que no se usa se quita. Reparto en `docs/_archivo/plan-reparto.md` §4, ola O3.

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-52 | Ficha del Deal → Transición | cambio | No se sabe qué hace cada botón de "Registrar" (Contacto, Intento, Nota, Próxima cohorte) ni qué implica. Cada uno dice en una línea qué registra y qué mueve, sacado del motor y no escrito a mano. | 168 | resuelta · cierra con 168 (marcado el 3-oct por la sesión central) |
| A-53 | Ficha del Deal → Llamadas | cambio | La llamada no se ve clicable (sin hover). No se entiende "Completar fecha" (anota cuándo OCURRIÓ, no la cita), "Pegar Grain" ni "No se dio". No se distingue la cita activa de las viejas. El link de la cita (`calls.link_calendly`, ya guardado) no sale en ninguna parte, ni en el detalle. | 168 | resuelta · cierra con 168 (marcado el 3-oct por la sesión central) |
| A-54 | Detalle de llamada → Closer y Setter | cambio | "Sin closer" en una cita de Calendly. Audit: la llamada nace sin `closer_user_id` a propósito (`lib/calendly/colgar-llamada.ts`). Decidido: el closer de la llamada es SIEMPRE el host emparejado por su cuenta de Calendly; el setter, el dueño anterior (ADR 0076). Explicarlo en el manual. | 169 | resuelta · cierra con 169 (marcado el 3-oct por la sesión central) |
| A-55 | Ficha del Deal → Alertas | cambio | El fondo amarillo y rojo se ve feo y "Otra ruta" con desplegable no sirve. Tres franjas: Urgente (rojo), Alertas (amarillo, solo las de verdad) y Transición (verde, a dónde puede ir y qué le falta). ADR 0077 punto 6. | 168 | resuelta · cierra con 168 (marcado el 3-oct por la sesión central) |
| A-56 | Ficha del Deal → bloques | cambio | Subir "Lead y contactos" a donde está Origen; después Origen y Perfil. | 168 | resuelta · cierra con 168 (marcado el 3-oct por la sesión central) |
| A-57 | Toda la app | cambio | No hay forma de volver a la pantalla de la que se venía. | 174 | resuelta · cierra con 174 (marcado el 3-oct por la sesión central) |
| A-58 | Ficha del Deal → Editar | cambio | El descuento se edita en Facturación. La fecha de seguimiento sale de Editar. Menos texto de descripción. | 168 | resuelta · cierra con 168 (marcado el 3-oct por la sesión central) |
| A-59 | Pendiente Seguimiento | aclaración + cambio | ¿Existe la etapa Seguimiento? No: es un pendiente (ADR 0070), como en 30X ("Interesado" se queda en Atendido con próximo contacto). Decidido: se llama **Próximo contacto**, se pide solo en la transición, llega prellenado a +2 días hábiles y solo acepta fechas futuras; vencido = alerta amarilla. | 168 | resuelta · cierra con 168 (marcado el 3-oct por la sesión central) |
| A-60 | Calls | cambio | Las llamadas no se ven clicables (sin hover). | 170 | resuelta · cierra con 170 (marcado el 3-oct por la sesión central) |
| A-61 | Filtros (toda la app) | cambio | El filtro se aplica solo al elegir y salir del desplegable, sin botón "Filtrar"; siempre hay "Quitar filtros". Un componente para todas las listas. | 170 | resuelta · cierra con 170 (marcado el 3-oct por la sesión central) |
| A-62 | Calls e Inbox | cambio | El closer ve SOLO sus llamadas, como en Deals (ADR 0075). Audit: `llamadasDelPrograma` no filtra por dueño y Calls muestra las sueltas. El Inbox es el único lugar compartido (llamadas y deals sin dueño). | 170, 169 | resuelta · cierra con 170, 169 (marcado el 3-oct por la sesión central) |
| A-63 | Ajustes → Programas | bug | Memorable quedó inactivo y no se puede editar: "Editar" solo sale en programas activos y activarlo exige formulario y token. Registro muerto. | 171 | resuelta · cierra con 171 (marcado el 3-oct por la sesión central) |
| A-64 | Ver como closer | cambio | "Como closer" no se ve nada porque usa las membresías del developer (cero). Decidido: elegir a qué closer ver, en solo lectura. | 172 | resuelta · cierra con 172 (marcado el 3-oct por la sesión central) |
| A-65 | Personas | cambio | Personas se va (A-11); Leads la reemplaza. Adelantado a la ola O3. | 170 | resuelta · cierra con 170 (marcado el 3-oct por la sesión central) |
| A-66 | Mi perfil | cambio | Pocos datos, `closer_id` todavía visible y sin Calendly por programa. Todo lo del usuario vive en su perfil (Mi espacio). Lo que el closer edita: su cuenta de Calendly por programa; el nombre y la foto vienen de Google. | 172 | resuelta · cierra con 172 (marcado el 3-oct por la sesión central) |
| A-67 | Perfil y Equipo → cuenta de Calendly | cambio | El desplegable muestra solo el correo, ofrece solo las cuentas libres de la organización y se guarda (y verifica) al elegir. | 169 | resuelta · cierra con 169 (marcado el 3-oct por la sesión central) |
| A-68 | Leads | cambio | Toggle arriba a la derecha entre tarjetas y vista tabla tipo hoja (filas delgadas, celdas y columnas); el elegido se marca con un tono más claro. | 170 | resuelta · cierra con 170 (marcado el 3-oct por la sesión central) |
| A-69 | Handoff del setter | cambio | No hay cómo verificarlo. Recrear el caso en local con una cita de Calendly simulada y firmada, repetible. | 169 | resuelta · cierra con 169 (marcado el 3-oct por la sesión central) |
| A-70 | Tab Programa y Ajustes | cambio | Todo lo del programa va en la tab Programa: formularios (Fuentes), token de Calendly y lo demás en un pop-up desde "Editar". Ajustes → Programas y Fuentes desaparecen. | 171 | resuelta · cierra con 171 (marcado el 3-oct por la sesión central) |
| A-71 | Plataformas y links de pago | cambio | Plataformas en Programa y links en Recursos: desconectado. Todo en Programa: crear plataformas, asociarles links; los closers los copian desde Recursos. Audit: ya es una tabla, no un enum; solo falta moverlo. | 171 | resuelta · cierra con 171 (marcado el 3-oct por la sesión central) |
| A-72 | Ajustes → Catálogos | aclaración + cambio | Mucho que mantener. Audit: Orígenes del lead no lo lee ninguna métrica (se retira); Motivos y Áreas los usa el motor y la atribución (se quedan); Recursos se crea libre en su tab, sin categorías. | 171, 173, 175 | resuelta · cierra con 171, 173, 175 (marcado el 3-oct por la sesión central) |
| A-73 | Salud del CRM | cambio | Se llama Webhook Health; muestra las últimas 25 y pagina bajo demanda. | 173 | resuelta · cierra con 173 (marcado el 3-oct por la sesión central) |
| A-74 | Canales | aclaración | ¿Se crean solos? No (ADR 0077 punto 4): los crea quien `manejaPauta` (Paid Trafficker, gerente, developer) con un clic desde el par sin canal. El builder estandariza los links. | 173 | resuelta · cierra con 173 (marcado el 3-oct por la sesión central) |
| A-75 | Membresías | aclaración + cambio | ¿Qué es una membresía? El permiso de un usuario para trabajar en un programa, y donde vive su cuenta de Calendly de ese programa. Hoy se asigna escondida en Ajustes → Usuarios; pasa a la sección Equipo del programa. | 171 | resuelta · cierra con 171 (marcado el 3-oct por la sesión central) |
| A-76 | Toda la app | cambio | Bajar el sobrediseño y la complejidad de operación; centralizar lo que va junto. ADR 0077. | 168-175 | resuelta · cierra con 168, 175 (marcado el 3-oct por la sesión central) |

| A-77 | Ficha del Deal → Transición | cambio | La diferencia entre "Mover a" y "Registrar" no es clara: si mueve la etapa no es Registrar. "Para avanzar" hace la tarjeta muy grande: va en el pop-up de cada transición. | 176 | resuelta · cierra con 176 (marcado el 3-oct por la sesión central) |
| A-78 | Ficha del Deal → Llamadas | cambio | Un botón para cada cosa estorba. El link de Grain (grabación y transcripción) es un campo siempre visible; los botones se van y queda uno, "Resultado" (show, no show, etc.). | 176 | resuelta · cierra con 176 (marcado el 3-oct por la sesión central) |
| A-79 | Ficha del Deal → Registrar | aclaración + cambio | ¿Hacen falta tantos botones? ¿Qué llenan? Llenan Actividades (contacto, intento, nota): cuentan para la alerta de tres intentos (161) y el aviso de estancado. Decidido: un solo "Registrar actividad"; lo que mueve la etapa pasa a Mover a y los pendientes a "Dejar en espera". | 176 | resuelta · cierra con 176 (marcado el 3-oct por la sesión central) |
| A-80 | Ficha del Deal → Facturación | aclaración + cambio | ¿En qué etapas se abona? En Contactado, Calificado, Atendido, Compromiso Verbal y Ganado Pago Parcial (`aceptaAbono`). Fuera de ellas el botón se ve deshabilitado con la razón, y cada acción dice qué cambia. | 176 | resuelta · cierra con 176 (marcado el 3-oct por la sesión central) |
| A-81 | Ajustes | cambio | Lo que se mudó a Programa y Mi espacio deja tarjetas obsoletas en Ajustes: se quitan. | 173 | resuelta · cierra con 173 (marcado el 3-oct por la sesión central) |

- **P-3 · Cada dato vive en la pantalla de su objeto (A-76, ADR 0077).** Programa, Perfil, Deal y Lead; Ajustes solo
  lo que no es de ningún objeto. Antes de agregar una pantalla, un campo o un catálogo, se busca qué quitar.

## Recorrido 8 · 3-oct (noche) · desarrollo usando el CRM + audit de la sesión central

Diez notas de desarrollo y un hallazgo del audit. Reparto en `docs/_archivo/plan-reparto.md` §4, ola O4.

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-82 | Deals (Kanban) | cambio | La página no hace scroll infinito: es fija, el tablero hace scroll horizontal y cada etapa por dentro (como HubSpot). Al pie de cada etapa, dos cifras: **potencial** (valor vendido, o el ticket base de la cohorte si no hay; todas las etapas) y **confirmado** por abonos. | 181 | resuelta · 4-oct (cp-20261004-1) |
| A-83 | Deals (Kanban) | cambio | Ordenar por fecha de creación o de actividad, más reciente o más viejo primero; filtrar por cohorte, con la activa por defecto. | 181 | resuelta · 4-oct (cp-20261004-1) |
| A-84 | Deals (Kanban) | cambio | Toda la tarjeta abre el deal, con hover; hoy solo el nombre. | 181 | resuelta · 4-oct (cp-20261004-1) |
| A-85 | Ficha del Deal → Transición | aclaración + cambio | "Los deals solo avanzan." Ver la respuesta: hay retrocesos, pero no hay cómo corregir un clic equivocado. Decidido: **corregir el último movimiento** (si lo hizo una persona), con motivo, el mismo pop-up para todos, y en el Kanban la etapa de corrección en rojo. | 182 | resuelta · 4-oct (cp-20261004-1) |
| A-86 | Toda la app | cambio | La regla del tablero para todo: página fija, el scroll dentro de cada sub-sección; decidir por pantalla si se reacomoda, pasa a sub-página o a pop-up. | 185 | en ticket |
| A-87 | Mi espacio | cambio | Fuera Mis llamadas, Mis deals y Mis students (repiten las tabs). Mi espacio agrupa alertas y lo que necesita atención, y las métricas del closer con hoy, semana, mes y cohorte, por programa o en total. | 183 | resuelta · 4-oct (cp-20261004-1) |
| A-88 | Programa | aclaración | "Sin fuente principal" con dos formularios, y qué hace "Rehacer webhook". Ver la respuesta. Los textos se arreglan en el 185. | 185 | en ticket |
| A-89 | Ficha del Deal → Transición | cambio | Mucho texto sin jerarquía, botones sueltos a media tarjeta (Cierre perdido, No asistió o canceló), fuera "Camino principal". Dos columnas (mover · registrar), botones de un tamaño estándar, la tarjeta más baja. | 182 | resuelta · 4-oct (cp-20261004-1) |
| A-90 | Leads, Mi espacio y Deal | aclaración + cambio | ¿Quién decide los posibles duplicados? Ver la respuesta. Que el closer los vea como alerta en Mi espacio y en el deal, y decida ahí: el mismo deal o dos deals. | 183, 184 | resuelta · 4-oct (cp-20261004-1) |
| A-91 | Ficha del Lead | cambio | Cada envío es un desplegable estándar clicable entero, con hover, que muestra las respuestas; el deal asociado también es una tarjeta clicable. | 184 | resuelta · 4-oct (cp-20261004-1) |
| A-92 | Separar un posible duplicado | bug | 🩸 Audit: `separarCorreo` crea el lead nuevo sin deal, contra GC-27 (ningún envío se queda sin deal). Sin error. | 184 | resuelta · 4-oct (cp-20261004-1) |
| A-93 | Leads y Mi espacio → Posibles duplicados | cambio | La lista es un scroll infinito (73 en producción). Paginar y que no crezca. | 186 | resuelta · 4-oct (cp-20261004-1) |
| A-94 | Posibles duplicados | cambio | Un closer solo decide los posibles duplicados de SUS deals; hoy decide y ve los del programa entero. | 186 | resuelta · 4-oct (cp-20261004-1) |
| A-95 | Leads, Calls, Inbox, Students | cambio | La pantalla fija va a esas cuatro tabs; desarrollo reorganiza antes cómo se muestra la información en cada una. | 185 | en ticket |
| A-96 | Mi espacio → Mis métricas | bug | Sale error y pide recargar. Causa: la cuenta no tiene `closer_id` y Mis métricas lo exigía (choque del 167 con el 183). | fix-up O4 (Kiro, rama `o4-fix-closer`) | resuelta · 4-oct (cp-20261004-1) |


## Recorrido 9 · 4-oct · desarrollo: la pantalla fija como estándar del CRM

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-97 | Inbox | cambio | Aún no es pantalla fija. Las pestañas mezclan llamadas y deals y sus nombres no dicen qué muestran: dos barras (Llamadas y Deals), nombres claros y una línea que explique cada pestaña. | 193 | resuelta · 4-oct (cp-20261004-5) |
| A-98 | Programa | cambio | Crece sin fin con el equipo y lo demás: pantalla fija y el contenido agrupado en pestañas con la barra del Inbox. | 194 | resuelta · 4-oct (cp-20261004-6) |
| A-99 | Recursos | cambio | Pantalla fija. | 195 | resuelta · 4-oct (cp-20261004-6) |
| A-100 | Ajustes (cada tarjeta) | cambio | Las pantallas que abre cada tarjeta no son pantalla fija y no tienen cómo volver a Ajustes. | 196 | resuelta · 4-oct (cp-20261004-5) |
| A-101 | Dashboard | cambio | Pantalla fija y las métricas agrupadas en pestañas con la barra del Inbox, para ver junto lo relacionado sin saturar. | 197 | resuelta · 4-oct (cp-20261004-6) |

## Recorrido 11 · 6-oct · desarrollo: que lo nuevo avise

Los cambios hoy suceden sin que sea evidente cuándo algo cambió o es nuevo. Este recorrido agrega señales
personales que se consumen al verlas, sin abrir otra pantalla.

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-102 | Mi espacio → Necesita atención | decisión + cambio | La cancelación de una llamada necesita una alerta propia. Va como novedad no leída arriba y conserva `Urgente` hasta que el closer la vea; después baja al historial gris. | 201 | en ticket |
| A-103 | Deals (Kanban) | cambio | Un Deal nuevo para su dueño lleva resalte morado Tinta y badge `Nuevo` hasta que ese dueño abre la ficha. No se marcan los históricos; asignar o reasignar enciende la señal. | 201 | en ticket |
| A-104 | Mi espacio → Necesita atención | cambio | Los cambios de Calendly (cita nueva, reagenda, cancelación, no-show y corrección) van en una cola personal arriba: no leídos primero, leídos grises debajo; abrir o marcar vista los consume. La cancelación conserva urgencia explícita. | 201 | en ticket |
| A-105 | Leads, Deals, Calls, Students, Dashboard, Recursos | cambio | Los filtros y la búsqueda ocupan mucho más alto que la lista. Una sola pieza reutilizable para búsqueda, filtros y orden, en una fila compacta: lo más usado a la vista, el resto en "Filtros · n", conteo y filtros activos en una línea; las pestañas quedan aparte como navegación. | 202 | resuelta · cierra con 202 |

## Recorrido 12 · 7-oct · desarrollo: el programa no cambia el lugar

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-106 | Selector de programa | bug | Cambiar de programa debe conservar la pestaña y la subpestaña en la que se está. Desde que las subpestañas viven en `?seccion=`, el selector conservaba el objeto pero volvía a su primera sección. | 204 | resuelta · 7-oct |

## Recorrido 13 · 8-oct · desarrollo + Claude: sueltas tras el reinicio y la barra

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-107 | Leads, Deals, Calls, Students, Dashboard, Recursos, Migración, Bitácora | cambio | La barra tiene de todo y cada pestaña la arma distinto. Debe ser buscar, un botón de Filtros y otro de Ordenar, igual en todas; los filtros activos se ven como chips debajo. | 207 | resuelta · 8-oct (5f62161, cp-20261009-1) |
| A-108 | Inbox → Sin deal | cambio | Una suelta de alguien que nunca envió el formulario (solo agendó) no tiene salida. Debe poder crear el deal (plantilla básica) o asociarse a uno existente, y conservar la host como dueña. | 205 | resuelta · 8-oct (40aeff2, cp-20261009-1) |
| A-109 | Inbox → Sin deal | cambio | Si después llega el formulario del mismo correo, la suelta debe colgarse sola del deal, sin duda. | 206 | resuelta · 8-oct (40aeff2, cp-20261009-1) |
| A-110 | Deals, Leads | usabilidad | Cambiar el orden o un filtro no muestra nada mientras carga: en producción tardó más de 2 s y parecía que no había funcionado. | 207 | resuelta · 8-oct (5f62161, cp-20261009-1) |
| A-111 | Deals | bug | El filtro por defecto "Cohorte activa" está aplicado pero escondido en el popover y no cuenta en "Filtros · n". | 207 | resuelta · 8-oct (5f62161, cp-20261009-1) |

### Respuestas

**A-01 · Producto de un Deal.** ⚠️ **Obsoleta desde el 1-oct: el ticket 134 retiró `productos`.** El precio sale
de la cohorte del deal y el closer escribe el descuento (ADR 0065); el saldo se mide contra el valor vendido. Lo
que sigue es la respuesta del 30-sep, como historia. Había dos caminos, los dos en código (`lib/deals/editar-deal.ts`):
1. En la **ficha del Deal**, la acción *Editar deal* tiene el selector **Producto** (solo productos
   activos del mismo programa). Desaparece cuando el deal está en Completo, porque cambiarlo movería
   su saldo.
2. Al **mover** el deal a una etapa que exige producto (las de pago), el diálogo de mover lo pide antes
   de dejar pasar.

Sin producto no se puede registrar un abono: no hay precio contra el cual medir el saldo. Lo que la
anotación destapa es que **no es obvio**: nada en la ficha dice "a este deal le falta producto". Eso va
con A-02 al 075.

**A-04 · Qué ve el closer.** Las tabs de programa (Dashboard, Leads, Deals, Inbox, Calls, Students) solo
aparecen cuando la sesión **ve al menos un programa** (`lib/nav.ts`). Un closer ve solo los programas
donde tiene **membresía activa** (`lib/auth/alcance.ts`, ADR 0048). Y un developer en "ver como closer"
queda con **sus propias membresías**: la vista estrecha, nunca ensancha (ADR 0028). Sin membresía no hay
programa, y sin programa quedan solo Mi día, Personas, Productos, Recursos y Ajustes, que es lo que
viste. No es un hueco del diseño: es la membresía. Se prueba dándote membresía en un programa desde
`/ajustes/usuarios` (o mirando con la cuenta de closer A, que sí tiene). Pendiente de producto: que un
closer **sin membresía** vea un mensaje claro ("todavía no tienes programas asignados, pídeselo a…") en
vez de una barra casi vacía. Va al 075.

**A-05 · Mi día.** Ya está decidido que desaparece: el **Inbox** es la tab de inicio del closer (ADR
0050, ticket 071, done). Mi día sigue vivo **solo como respaldo** para un closer sin programas
(`rutaInicial` en `lib/nav.ts`). El Inbox es por programa y trae: deals sin dueño, llamadas sueltas y
"lo mío que necesita atención" (llamada de hoy sin resultado, Re-agenda sin fecha, Compromiso vencido,
fecha de pago vencida con saldo, deal sin actividad en 3 días hábiles). Lo que **no** es todavía es el
hub que describes: no junta "mis Deals, mis Llamadas, mis Students" en un solo lugar; para eso hoy se
filtra Deals o Calls por closer. La idea del hub queda en el 075 como decisión de UI, con esta pregunta
abierta: ¿el hub es el Inbox ampliado (una sección "lo mío" con tabs), o se queda el Inbox como lista
de pendientes y "lo mío" es un filtro fijo en cada tab?

**A-10 · Cohortes.** Existen desde el ticket 014: **Ajustes → Programas → (un programa)** abre las
cohortes de ese programa (`/ajustes/programas/[slug]`). Ahí se crea una cohorte (código, fecha de inicio
de ventas, cierre de ventas, inicio de clases, meta de cupos, meta de leads por día, precio de
referencia, TRM y estado) y queda asociada a ese programa. Solo una puede estar activa por programa, y
eso lo garantiza la base. La edita quien administra (gerente o developer). El problema es que **no
se encuentra**: está dos niveles adentro de Ajustes. El ticket 100 (la tab Programs, sin empezar) es donde el
programa muestra sus cohortes sin entrar a Ajustes; los objetivos por área de la cohorte llegan con el
122.

**A-09 · Nota.** La tab **Leads** (`/p/<programa>/leads`, ticket 072, falta su recorrido visual) ya lista
sin buscar y pagina de a 100. Personas es el buscador viejo entre programas y se va. Lo que falta de la
anotación: páginas de 25 o 50, formato de hoja y **los campos crudos del envío** como columnas.

**A-11 · Personas y Leads.** Personas es del MVP (ticket 006): un buscador entre programas más el
historial de una persona (`/personas/[id]`). La tab Leads nació para reemplazarla (`lib/nav.ts` lo dice:
*"pasa a ser la tab Leads"*), pero quedó sin **búsqueda por texto**, porque sus filtros viven en la URL y
un correo en la URL está prohibido (072). Por eso Personas sigue viva: es la única forma de buscar a
alguien, y la ficha de un lead todavía cuelga de `/personas/[id]` (el enlace de los duplicados, por
ejemplo). Para retirarla, Leads necesita: (1) un buscador que mande el texto por el cuerpo de la
petición y no por la URL; (2) la ficha del lead dentro del programa (`/p/<programa>/leads/<id>`, ticket
073); (3) redirigir `/personas` a Leads. Ojo: Personas busca **entre programas**, y eso Leads no lo
va a hacer, porque el programa es frontera (ADR 0043). El único cruce permitido es el aviso de
`otrosProgramasDelCorreo` (091), que ya vive en la ficha.

**A-12 · Qué hay hoy.** La lista de posibles duplicados (en Leads) muestra el lead al que se unió el
correo (nombre y enlace), su correo principal y el correo sin confirmar. **No muestra** por qué los
unió (el teléfono en común) ni los envíos de cada correo lado a lado, así que para decidir hay que abrir
la ficha y comparar a mano. El cambio: la fila trae las dos identidades lado a lado (nombre, correo,
fecha y respuestas del envío) con el teléfono resaltado, y los dos botones ahí mismo.

**A-13 · Cómo se construye.** Las dos mitades ya existen en código y la alerta solo las pinta: el
amarillo es `queLeFalta` (`lib/deals/requisitos.ts`), la misma función que hoy rechaza un movimiento
cuando falta algo, así que la ficha nunca puede decir algo distinto de lo que el motor exige. El rojo
son los motivos de "necesita atención" del Inbox (`lib/queries/inbox.ts`). Detalle en el ticket 128.

**A-14 · Leads y Personas son la MISMA cosa.** No hay distinción que entender: es un nombre viejo que
sobrevivió. En el dominio solo existe el **Lead** (una persona dentro de un programa; la misma persona
en dos programas son dos leads, `docs/overview.md` §11). La tabla se llamaba `people` y se renombró a
`leads` el 22-sep (ticket 036), pero la pantalla vieja siguió llamándose Personas. Hoy hay dos puertas
al mismo objeto: **Leads** (por programa, lista y filtros, lo nuevo) y **Personas** (buscador entre
programas, lo viejo). La confusión es real y la arregla A-11: la búsqueda y la ficha pasan a Leads,
`/personas` redirige ahí, y la palabra "Personas" desaparece de la navegación.

**A-85 · ¿Los deals solo avanzan?** No del todo. Hoy hay seis caminos hacia atrás (`lib/deals/etapas.ts`):
Compromiso Verbal vuelve a Atendido, Contactado o Calificado con motivo de retroceso (RETRO); cualquier etapa abierta
va a Cierre perdido (P) y de ahí se recupera a En gestión o Agendado (R); Atendido vuelve a Agendado si tiene un
pendiente (E9); y al anular un abono el sistema devuelve el Ganado (A1, A2). Lo que no existe es **corregir un
movimiento equivocado**: perder y recuperar mete un "no" del cliente que nunca pasó, y anular es para un deal que no
debió existir (manual §8). Decidido con desarrollo: corregir el último movimiento hecho por una persona, con motivo; lo del
sistema se corrige anulando su causa (ticket 182, ADR 0078).

**A-88 · Fuente principal y "Rehacer webhook".** Los dos formularios de ComunicArte funcionan: Typeform recibió 289
envíos (el último hoy) y Dapta 11 (el último el 1-oct), cada uno con su secreto. "Sin fuente principal" no dice que
estén mal: dice que **ninguno está marcado como principal con su URL pública**, que es el que el CRM usa para generar
los links de captación (ADR 0068, ticket 092). Pasa en los tres programas. Se arregla en la tab Programa: editar el
formulario, pegar su URL pública y marcarlo como principal (para ComunicArte hay que elegir: ¿Typeform o Dapta?).
"Rehacer webhook" vuelve a crear la suscripción de Calendly del programa con el token guardado
(`conectarCalendly`): sirve si las citas dejaron de llegar o si se cambió el token. Pasa a llamarse "Reconectar
Calendly" (185).

**A-90 · ¿Quién decide un posible duplicado?** Hoy, quien trabaja el programa (closer con membresía activa) o quien
administra, solo desde la tab Leads (ADR 0035 y 0060). Son dos cosas distintas: **"N envíos"** son reenvíos del mismo
correo y no piden decisión; **"posible duplicado"** es un correo nuevo que llegó con un teléfono conocido, y esa sí.
Confirmar deja una persona y un deal; separar crea un lead nuevo, y desde el 184 también su deal (hoy no lo crea: A-92).

## Recorrido 14 · 9-oct · Claude (base local): la ola de la reunión del 8-oct

Recorrido de 209, 210, 211 y 145 con `dev:local`, como gerente, closer y Customer Success (sesiones separadas por
subdominio). Funcionan: columnas de respuestas en tarjetas y tabla, recordadas al recargar; setter por defecto con
rastro; "Asignarme todos"; aviso de solape y cambio de cohorte con nota; el CS aterriza en Students, marca y quita
onboarding, y Leads, Deals, Ajustes y un programa ajeno le quedan cerrados. Forjada la acción de onboarding sobre un
deal de otro programa: rechazada y la base sin moverse.

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-112 | Programa → Equipo | bug | A un Customer Success le salía el selector de cuenta de Calendly. | 145 | arreglado el 9-oct |
| A-113 | Ajustes → Usuarios | cambio | El selector de rol mostraba el valor crudo (`customer_success`, `paid_trafficker`) en vez de la etiqueta. | 145 | arreglado el 9-oct |
| A-114 | Students (celular) | usabilidad | En 390 px la columna Onboarding queda fuera de la pantalla: el CS, cuya única acción es esa, tiene que desplazar la tabla. Proponer tarjetas en celular o la columna Onboarding junto al nombre. | 145 | arreglado el 28-oct: la columna va junto al nombre, para todos los roles |
| A-115 | Students (CS) | usabilidad | Para el CS los nombres siguen en morado aunque ya no son enlaces: parecen clicables. | 145 | arreglado el 28-oct: morado solo cuando el nombre abre la ficha |
| A-116 | Inbox → Por settear | usabilidad | "Asignarme todos" toma N deals de una, sin confirmar. Proponer "Vas a tomar N deals" antes. | 210 | abierta |
| A-117 | Leads (tabla) | usabilidad | El botón "Mostrar respuestas del formulario" se desplaza con la tabla cuando hay columnas de más. | 209 | abierta |

## Recorrido 15 · 9-oct · reunión con operaciones, closer A y el equipo de Tactical (operación real en el CRM)

Los closers registraron en el CRM las llamadas reales del 8-oct (lead A, lead B, lead C, Julián
Mayorga, lead E). Fuente: el resumen de Wispr Flow de la reunión y la lista de desarrollo; el transcript completo pide
reconectar el conector. Las decisiones salen del grill de esa tarde (ADR 0081 y ADR 0082).

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-118 | Ficha → Transición | usabilidad | Tres bloques de botones (Mover a, Registrar actividad, Dejar en espera) y más acciones en Llamadas y Pago. Quedan dos gestos: Mover y Anotar. | 217, 219 | en ticket |
| A-119 | Ficha → Transición | cambio | El closer quiere llevar sus anotaciones del deal: un comentario libre que se acumula en Actividades con el pendiente que puso. | 217 | en ticket |
| A-120 | Ficha → Transición | cambio | La alerta de los tres intentos no se usa: se retira. Varios seguimientos son varias anotaciones con su fecha. | 215 | en ticket |
| A-121 | Diálogo de mover | cambio | Faltan motivos de No show o reagenda: imprevisto sin nueva fecha, sin comunicación, decisor ausente. Y "Otro" con texto. | 218 | en ticket |
| A-122 | Diálogo de mover | usabilidad | Pedir el origen (Paid, Orgánico, Referido) al salir de Atendido es tedioso y los closers no lo saben. Se quita del todo. | 216 | en ticket |
| A-123 | Diálogo de mover | cambio | Lo que pide la etapa destino se registra adentro del diálogo (la llamada con Show y Grain para Atendido, el abono para ganado). | 219 | en ticket |
| A-124 | Ficha, Kanban | usabilidad | Show → Atendido pasa sin que nadie lo note. Tras cada acción, un aviso con lo que cambió, que se cierra a mano. | 220 | en ticket |
| A-125 | Mi espacio | cambio | Tres pestañas: Info, Notificaciones y Métricas. | 221 | en ticket |
| A-126 | Mi espacio → Necesita atención | usabilidad | Es un scroll infinito. Debe filtrar por tipo y mostrar las tarjetas de los deals (sin Kanban), con "tienes N en reagenda, la próxima es hoy". | 222 | en ticket |
| A-127 | Mi espacio, menú lateral | cambio | Un circulito con el número de lo nuevo sin ver y lo que vence hoy. | 223 | en ticket |
| A-128 | Menú (closer) | cambio | Al closer le sobran Ajustes, Programa, Dashboard y Metas. Se cierran en el servidor. | 224 | en ticket |
| A-129 | Deals | cambio | El filtro de fecha solo usa la creación; no deja ver las citas de ayer. Entran Llamada y Próximo contacto. | 225 | en ticket |
| A-130 | Deals | cambio | Tactical lleva en Excel a los interesados en la próxima cohorte. Lo cubría el pendiente Próxima Cohorte, retirado en el 534 (ADR 0153): pasar a otro ciclo = Cambiar SKU; si el ciclo no tiene SKU todavía, Seguimiento con la fecha en que abren ventas. | 217, 222, 534 | resuelta por 534 |
| A-132 | Diálogo de Seguimiento | cambio | Operaciones: el seguimiento lleva razón, no origen. Con próximo contacto, el comentario de la anotación es obligatorio. | 217 | en ticket |
| A-133 | Mi espacio | cambio | Operaciones: el día del próximo contacto le tiene que salir al closer ("el 12, seguimiento a lead A"). En Mi espacio, no en el Inbox, que es para lo crudo. | 222 | en ticket |
| A-131 | Mi espacio → Métricas | cambio | Closer A quiere métricas por día de la semana y por quincena (percibe que los miércoles cierran mejor). | — | abierta, fuera de esta ola |
| A-134 | Ficha del deal | usabilidad | Desarrollo: el cambio de cohorte tiene que ser evidente. El botón sale de Facturación y va arriba a la derecha, junto a Editar. | 227 | en ticket |
| A-135 | Ajustes → Cohortes | cambio | Desarrollo: se crea una cohorte futura aunque no se sepa cuándo abren ventas o empiezan clases; queda "por definir". Próxima cohorte se retiró en el 534 (ADR 0153). | 227, 534 | en ticket |
| A-136 | Ficha → Transición | cambio | Anotar movía Potencial y Registrado a En gestión aunque dice que no cambia la etapa. Anotar nunca mueve; En gestión entra por Mover a. | 228 | en ticket |
| A-137 | Llamadas (ficha, Calls, detalle) | cambio | Los closers quieren el botón Resultado (Show, No show, Cancelada, Reagendada) en la llamada misma, además de Anotar: es lo más frecuente. Vuelve el de antes del 219. | — | hecho 9-oct |
| A-138 | Ficha del deal | usabilidad | Un closer ve la Transición vacía en un deal sin dueño; solo lo puede reclamar desde el Inbox. Debe poder tomarlo desde la ficha. | 229 | en ticket |
| A-139 | Ficha → Cambiar cohorte | usabilidad | Si no hay otra cohorte vendiendo, el selector sale vacío sin explicar por qué. | 229 | en ticket |
| A-140 | Diálogo de mover | usabilidad | "Lo estoy trabajando" dice "Este paso no pide datos" debajo del comentario obligatorio. | 229 | en ticket |
| A-141 | Detalle de la llamada | usabilidad | Tras marcar Show, el detalle sigue mostrando la cita como agendada hasta cerrarlo y reabrirlo. | 229 | en ticket |
| A-142 | Diálogo de mover → Terminó (Show) | bug | Sobre una cita de Calendly ya registrada sale "La hora debe ser HH:MM.": el diálogo no muestra la hora pero manda una vacía (closer A, 12-oct). | 232 | en ticket |
| A-143 | Diálogo de mover → Pagó ahora | bug | Un abono por el ticket completo da "A Ganado Pago Parcial no se mueve a mano (A2)" y se deshace todo: el deal queda en Atendido sin abono (closer A, 12-oct). | 233 | en ticket |
| A-144 | Abono → comprobante | cambio | El placeholder dice drive.google.com; es un link de cualquier lado. | 233 | en ticket |
| A-145 | Ficha → Log de eventos | cambio | Muestra columnas e ids (ownerUserId, ownerNovedadEn, queryChunks): para quien no es developer, texto con nombres y sin campos internos (operaciones, 12-oct). | 234 | en ticket |
| A-146 | Abono → comprobante | cambio | Poder subir la foto del comprobante en vez de un link de Drive (operaciones, 12-oct). | 235 (238 a 241) | hecho |
| A-147 | Ficha de un deal ganado → llamadas | cambio | En Ganado completo no deja pegar el Grain ni completar lo que levanta alertas; debe dejarlo, con nota en actividades (operaciones, 13-oct). | 237 | hecho |
| A-148 | Reagenda en CRM y en Calendly | bug | Reagendar en el CRM y luego en Calendly deja dos llamadas para la misma cita (lead F, closer C, 13-oct). | 237 | hecho |
| A-149 | Abono → devolución | cambio | Debe haber manera de registrar una devolución; hoy solo existe anular, que borra la venta de la historia como si fuera un error (desarrollo, 14-oct). | 242 | en ticket |
| A-150 | Nerd Stats | bug | `/nerd-stats` no carga en producción (desarrollo lo ve como 404); el log muestra un error de tipos en la consulta de corridas del sync (desarrollo, 14-oct). | 243 | en ticket |

## Recorrido · 15-oct · desarrollo (gerente, Programa › Ventas en producción)

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-151 | Programa › Ventas → Objetivos | usabilidad | "Sin asignar: 50 cupos" no se entiende. Es la meta de cupos de la cohorte menos lo que ya se repartió entre áreas; debe decirlo así: "De los 50 cupos de C3, 50 todavía no tienen área (Paid, Orgánico, Referidos)". | sin ticket | abierta |
| A-152 | Programa › Ventas → Objetivos (Cupos) | usabilidad | Cupos usa la plantilla de colores de las otras métricas ("Verde desde [meta] · Amarillo desde [aceptable]") y "Sin dato todavía", que no le aplican: un objetivo de cupos es el reparto de la meta por área. Necesita su propia frase ("¿Cuántos de los 50 cupos le tocan a Paid?") y su avance contra lo esperado a la fecha. | sin ticket | abierta |
| A-153 | Programa › Ventas → Alertas por persistencia | aclaración + usabilidad | No se entiende qué son "Aceptable (%)" y "Días hábiles", y el "80" en gris parece un valor guardado. Respuesta: compara lo vendido contra lo esperado **a la fecha** (proporcional a los días hábiles de la ventana), no contra la meta completa; "aceptable" es el piso (80 = llevar al menos el 80 % de lo esperado) y "días hábiles" cuántos días cerrados seguidos bajo ese piso disparan la alerta en Hub › Hoy. Sin valor guardado no hay alerta. La pantalla debe leerse como frase: "Avísame si llevo menos del [80] % de lo esperado durante [5] días hábiles seguidos". | sin ticket | aclaración resuelta · 15-oct; el cambio queda abierto |
| A-154 | Todas (convención) | cambio | Crear algo es un botón que abre el formulario en un diálogo; la pantalla muestra lo que ya existe. Un formulario de creación siempre abierto debajo de la lista satura la pantalla (Objetivos de la cohorte, Alertas, Plataformas de pago). Queda como regla en `docs/structure.md` §9, paso 7. | sin ticket (aplica a toda pantalla nueva; las de hoy, al tocarlas) | abierta |

## Recorrido · 21-oct · desarrollo (developer, conectando Meta CAPI de ComunicArte en producción)

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-155 | Programa › Integraciones → Meta CAPI | usabilidad | Conectar no se entiende: el token va en un campo diminuto sin etiqueta, el ID del dataset se pide dos veces (al conectar y otra vez con "Guardar ID"), el interruptor deja intentar encender antes de la prueba y responde con un error, y no dice de dónde sale el código de prueba. Debe ser un flujo de tres pasos (conectar en un diálogo, prueba, encender) y el dataset solo cambia junto con el token. | 281 (ajuste) | hecho · 22-oct |

## Loom · 22-oct · closer C (closer de llamada, ComunicArte y Tactical)

Análisis y propuestas en [`manuales/pipeline-comercial.md`](./manuales/pipeline-comercial.md) §5.

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-156 | Formularios → Lead Value | cambio | Lead R salió MUY ALTO VALOR pidiendo facilidades de pago. Medido: urgencia e inversión no suman puntos, y "facilidades de pago" vende 7 % contra 21 % de "tengo capacidad"; "puede esperar" 8 % contra 19 % de "muy urgente". Además "ALTO VALOR" nombra dos perfiles. Decidido: opción A (cada respuesta baja un nivel), simulada el 22-oct. | 295 | decidida · ADR 0102 |
| A-157 | Deals → Kanban | cambio | Las citas a re-agendar (pendiente Re-agenda, 65 hoy) se mezclan con las nuevas en Agendado. Pide verlas aparte. Decidido: columna derivada a la izquierda de Agendado, sin etapa nueva (ADR 0103). | 296 | resuelta · 22-oct |
| A-158 | Deals → Kanban | usabilidad | Un closer de llamada no usa las cinco columnas de setteo y tiene que desplazarse a la derecha cada vez. Decidido: vistas Llamada · Setteo · Todo, recordadas por persona (ADR 0103). | 296 | resuelta · 22-oct |

## Recorrido · 24-oct · desarrollo (gerente, Hub en producción)

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-159 | Hub → lista de una cifra → Volver | bug | Al abrir una cifra y volver, el Hub cae en Hoy y no en la pestaña, el periodo y el filtro desde donde se abrió. "Volver" (y el breadcrumb) siempre regresa a la página exacta de origen. Causa: los enlaces de Origen (`hrefDeEnvios` en `components/dashboard/origen.tsx`) no llevan `desde`, así que caen en el `porDefecto` (`/p/<programa>/hub`, que abre Hoy). Done cuando: desde cada pestaña del Hub (Hoy, Comercial, Origen...) abrir una cifra y volver deja la misma pestaña, periodo y filtros, con un test por pestaña sobre el href generado. | arreglo directo | hecho · 24-oct |

## Recorrido · 24-oct · desarrollo (developer, Hub › Embudo del formulario)

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-160 | Hub › No agendaron (313) · Deals | cambio | Sería bueno trackear los contactos de los deals (quién llamó o escribió y cuándo). Hoy el CRM no tiene ese hecho, así que la lista del 313 ordena por fecha de envío y de última actividad, no por "sin contactar". | sin ticket | abierta |
| A-164 | Hub › periodo y comparación | cambio | La comparación no va por defecto. Por defecto, solo el periodo actual (la cohorte en curso) con un rango de fechas fácil de ajustar; "Agregar comparación" suma una o más, cada una quitable. Decidido 24-oct: opción N. | ADR 0106 | hecha |
| A-165 | Hub › Comercial y Dinero › barra | usabilidad | Periodo, "Comparar con" y filtros van en una sola fila, a la derecha; hoy apilados dejan espacio muerto. | ADR 0106 | hecha |
| A-166 | Hub › gráficas | usabilidad | El tooltip es enorme y con demasiado texto. Corto: fecha, valor y, solo si hay comparación, el cambio. La meta no va dentro de la gráfica: va como número al lado. | ADR 0106 | hecha |

## Recorrido · 24-oct · desarrollo (developer, Hub › Hoy, Comercial y Dinero, Tactical Investor)

Principio del recorrido: el Hub es para que gerencia decida. Nada de vocabulario del backend en la pantalla, poco peso
visual, y toda cifra verificada contra la base. Medido el 24-oct en Tactical (C3): desde el 28-sep, 29 shows, 3
cerradas, 18 abonos por USD 18.425 y 17 ventas por USD 25.350; semana del 19-oct, 10 shows y USD 4.950. El Hub mostró 0
en Show, No show, Caja y Comisión.

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-161 | Hub › Hoy › Proyección | aclaración | "Proyección y requeridos" pasa a "Proyección". "Ritmo" no se entiende: es lo que llevamos (ventas/día de los últimos 10 hábiles). La tarjeta tiene que leerse como una cadena: llevamos X/día, hace falta Y/día, entonces Z agendas y W leads por día. | 253 (seguimiento) | resuelta · 25-oct (cp-20261025-1) |
| A-162 | Hub › Hoy › Proyección | bug | "No hay una conversión agenda → venta mayor que cero" es texto del backend. Tactical no tiene objetivo ni cohorte anterior con conversión, y eso deja en "—" agendas y leads requeridos. Decir en palabras qué falta y cómo se arregla, o medir la conversión de la cohorte en curso. | 253 (seguimiento) | resuelta · 25-oct (cp-20261025-1) |
| A-163 | Hub › Hoy › Proyección | cambio | La ventana de 10 días hábiles está fija en el código y la pantalla no dice qué es. Ajustable, y explicada. "Lo que falta, desde mañana" se lee como reparto del faltante por semana: decirlo así. | 253 (seguimiento) | resuelta · 25-oct (cp-20261025-1) |
| A-167 | Hub › Comercial › Deals contra agendas | bug | El eje dice "Hábil 17": solo fechas reales. "Agendas por deal 49 % de 702" no se entiende; decidido: pasa a "% de deals que agendaron" (personas). La notación del cambio ("117,0 % de 1") se reescribe en palabras. | rama claude/comercial-dinero-cableado | decidida |
| A-168 | Hub › Comercial › Embudo y agendas | bug | Agendas, Show, Cierres y No shows salen vacíos o en 0 con 10 shows en la semana. Verificar cableado contra la base. | ADR 0106 (rama comparacion-opcional) | decidida |
| A-169 | Hub › Comercial › etapas | cambio | Conversión por etapa: queda una sola tasa ("% que pasó al siguiente paso"); se quitan "% desde entrada" y "Varios tramos". Tiempo en etapa, Potencial/Registrado en gestión, Sin dueño por antigüedad y Closers ("nadie registró actividad") se verifican contra la base. | rama claude/comercial-dinero-cableado | decidida |
| A-170 | Hub › Dinero | cambio | "Contratado" pasa a **Vendido** (lo que el closer cerró), Caja a **Recaudado** (lo que entró) y Cartera a **Por cobrar** (vendido menos recaudado). Caja, comisión y descuento en 0 con USD 4.950 recaudados en la semana: verificar cableado. "Ventas por cohorte" dice "sin ventas en el periodo" con 17 ventas en C3. | rama claude/comercial-dinero-cableado | decidida |
| A-171 | Ajustes › Usuarios | cambio | La lista era un scroll infinito. Ahora: filtros por programa, rol y estado, búsqueda y paginación de 25; cada fila con fecha de ingreso y programas; sin `closer_id` en la UI (la columna se conserva, se reenvía oculta al editar); las cuentas de Calendly se manejan solo en la tab Programa; alta y edición en pop-up, con programas iniciales al crear; confirmación al desactivar. Pendiente: último acceso (no hay columna en `users`). | 28-oct, sesión de desarrollo | hecha |
| A-172 | Leads (y listas con búsqueda) | cambio | Reportado por operaciones en el Daily Tech del 31-oct: al buscar en Leads (un nombre, un número), abrir la ficha y volver, la búsqueda se borró. Debe sobrevivir al volver; "es un cambio chiquito que lo vuelve mucho más útil". | 365 | resuelta · cierra con 365 (31-oct) |
| A-173 | Buscadores | cambio | Buscar no debe exigir tildes: `Cesar` y `César` muestran lo mismo. Aplica a Leads, Deals, Calls, Students, Notificaciones, Recursos, Media, Usuarios y la búsqueda de deals abiertos. | 3-nov, sesión de desarrollo | hecha |
| A-174 | Recursos | cambio | No se elige el programa: vale el que esté seleccionado en el menú. Recursos pasa a ser tab del programa (`/p/<programa>/recursos`), sin filtro ni selector al crear; quien administra conserva "Para todos los programas" para crear un global. | 3-nov, sesión de desarrollo | hecha |
| A-175 | Mi espacio › Conexiones de IA | cambio | Reportado por operaciones (9-nov): no ve cómo crear la «key» del MCP. No existe: se conecta por OAuth con su cuenta de Google, pero la tarjeta dice «agrega la dirección del CRM» sin mostrarla. Debe mostrar la dirección lista para copiar y los pasos por herramienta (Claude, ChatGPT), de forma interactiva. | ticket 409 | hecha |
| A-176 | Hub › Comercial › Cifras clave | bug | Visto por la sesión padre el 9-nov a 763 px de ancho: la cifra «Cierre de ventas» se recorta («28,9% (parcial, 38 de 4…»). El texto del parcial va dentro del número grande en vez de debajo, como en Asistencia. Origen del texto: el 372 (parciales aparte). | 372 | resuelta · 9-nov (`0a56c83e`); revisado en el código el 25-dic: la cobertura va aparte de la cifra |

## Recorrido · 9-nov · desarrollo (grupo Ventas creador C, Comunícate con Confianza)

Closer C pidió pasarle un lead que tenía gerencia comercial y nadie más que desarrollo podía hacerlo: hoy cambiar el dueño de un
deal con dueño es solo de quien administra (`editarDeal`, `lib/deals/editar-deal.ts`); un closer solo reclama deals sin
dueño (`reclamarDeal`, ADR 0003).

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-177 | Deal › Ficha | cambio | **Que un closer pueda ceder su deal a otro closer del programa, si quiere.** Hoy depende de un administrador. A decidir antes de construir (cada punto es una decisión abierta, ninguna asumida): (1) **Quién cede y a quién:** el dueño actual a un closer activo con membresía en el programa (`duenosPosibles`); el administrador conserva su reasignación. ¿Cesión directa o con aceptación del destinatario? (2) **Llamada activa:** si el deal tiene una llamada agendada vigente, pedir confirmación explícita y decir qué pasa con ella; la cita en Calendly sigue con el closer anterior como anfitrión (ADR 0096): ¿se reagenda, se traspasa o se bloquea la cesión? (3) **Dinero:** con abonos o en Ganado, la comisión es un porcentaje del valor vendido por closer; ¿a quién se acredita lo ya vendido? Probable: bloquear o confirmar con aviso. (4) **Quién lo trajo no cambia:** `traido_por_user_id` (ADR 0044) es otra mitad del origen; solo cambia el dueño. (5) **Historia:** las llamadas ya hechas conservan su closer; el cambio entra a `change_log` con quién cede, a quién y cuándo, y se puede deshacer (`lib/deshacer/`). (6) **Aviso:** al nuevo dueño (y al anterior) por Juanito. (7) **Carrera:** bloqueo de fila como `editarDeal`/`reclamarDeal`, para que dos cesiones o una cesión y un reclamo no se pisen. (8) **Métricas:** comparativo por closer y contribución a la meta de la cohorte se recalculan con el CRM vivo; verificar que nada quede contado dos veces. (9) **Norma:** enmienda a la regla "reasignar el trabajo de otro es administrar" (comentario de `editarDeal`, ADR 0003) con ADR nuevo; el rol se enforza en el servidor y el developer sigue sin restricción (ADR 0025). | sin ticket (pasar por `/grill-with-docs` antes del ADR) | abierta |

## Recorrido · 9-nov (noche) · desarrollo usando el MCP del CRM (cliente Claude Code, Comunícate con Confianza)

Para verificar un traspaso de lead entre closers hicieron falta ~18 llamadas. Medido en `mcp_llamadas`: el servidor respondió en
98 a 2.062 ms cada una; lo lento fue la forma del MCP (ver el ticket 411 y el ADR 0119). Cada anotación nombra su limitación.

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-178 | MCP › alcance | cambio | **El MCP no debe limitar acciones ni métricas:** es una puerta con reglas de orientación, con visibilidad completa y control total según el rol (decisión de desarrollo, 9-nov). Hoy son once consultas de solo lectura. Principio en el ADR 0119 punto 1; diseño y fases en el ticket 411. | 411 · ADR 0119 | resuelta (411, PR #28) |
| A-179 | MCP › `buscar_leads` | cambio | La búsqueda devuelve etapa pero no el dueño del deal; para saber de quién es un lead hay que abrir su ficha, una por una. La fila debe traer dueño, etapa, programa, cohorte y última actividad. | 411 (F1) | resuelta (411, PR #28) |
| A-180 | MCP › nombres de campos | bug | `buscar_leads` devuelve `id_de_la_persona` y `ficha_de_lead` exige `id` (`.strict()`): 3 rechazos seguidos. Un solo nombre por concepto en todas las herramientas, alias aceptados de entrada y un guardián de coherencia. | 411 (F1) | resuelta (411, PR #28) |
| A-181 | MCP › `tablero_de_deals` | bug | El filtro `closer` acepta texto libre pero solo funciona con el id de usuario: con «closer C» responde 0 sin error y repite `dueno: closer C` como si se hubiera aplicado. Debe aceptar nombre o id y, si no entiende o es ambiguo, **fallar con un mensaje que diga qué corregir**, nunca vacío. En métricas, `closer` significa otra cosa (código opaco de 64 hex): un parámetro, un significado. | 411 (F1) | resuelta (411, PR #28) |
| A-182 | MCP › `tablero_de_deals` | aclaración | Sin `cohorte`, filtra a la cohorte activa sin decirlo («por defecto»); falta «todas las cohortes» y buscar un deal por nombre en todo el programa. Todo filtro por defecto se declara en la respuesta. | 411 (F1) | resuelta (411, PR #28) |
| A-183 | MCP › tamaño de respuesta | cambio | `tablero_de_deals` repite en cada llamada las opciones completas (19 motivos, canales, plataformas, cohortes, dueños) y `ficha_de_lead` devuelve todos los campos del formulario, `fbclid` incluido. Opciones en una herramienta aparte, parámetro `campos` y vista compacta. | 411 (F1) | resuelta (411, PR #28) |
| A-184 | MCP › paginación | cambio | `tablero_de_deals` carga el tablero entero y recorta 50 tarjetas por página en memoria. Paginar y filtrar en SQL (contrato C-2 de `docs/_archivo/hub.md` §8); `EXPLAIN` a 10× el volumen. | 411 (F1, F4) · deuda del 386 | resuelta (411, PR #28) |
| A-185 | MCP › medición | cambio | `mcp_llamadas` guarda solo `duracion_ms`. Agregar bytes de respuesta y consultas por llamada (migración) para saber con datos qué es overhead y qué es consulta. | 411 (F4) | resuelta (411, PR #28) |

## Recorrido · 10-nov · desarrollo sobre el boceto "Una forma de métrica" (v1)

El boceto v1 de la Cifra y de Hub › Pauta (artifact privado de desarrollo). Todas resueltas en la v2, que desarrollo aprobó "tal cual" como norte
(`docs/bocetos/una-forma-de-metrica.html`, `docs/diseno-cifra-y-pauta.md` §8). Aplican a todo el Hub, no solo a Pauta.

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-186 | Hub › toda cifra con barra | usabilidad | La tarjeta estaba saturada y los números no se entendían a simple vista; la barra tenía una línea (la marca de lo esperado, blanca en oscuro) que parecía puesta al azar. Cada número con su rótulo ("de 900", "a hoy 558", "146 atrás"), el atraso rayado y la marca rotulada | 419 | resuelta en el boceto |
| A-187 | Hub › Pauta › cumplimiento | usabilidad | "¿Vamos a llegar a la meta?": no se entendían los números de las tarjetas. Misma tarjeta que A-186, Cupos \| Plata y una fila de ritmo con cada número rotulado | 420 | resuelta en el boceto |
| A-188 | Hub › Cómo se calcula | cambio | Debe mostrar la fórmula y explicar las variables; ver la lista completa está bien; **nunca convenciones del backend** ("§3 M3 · lib/queries/hechos/agenda.ts"): la usan Gerencia y Pauta | 419 (DM-9) | resuelta en el boceto |
| A-189 | Hub › tablas y toda cifra | aclaración | ¿El cambio en cantidad y porcentaje es contra la columna anterior? Sí. Toda duda sobre cómo leer los números de una tarjeta se responde al abrirla: qué es cada número y etiqueta, la fórmula en bloque con sus variables y la evidencia | 419, 414 | resuelta en el boceto |
| A-190 | Hub › gráficas | cambio | La gráfica tiene que ser interactiva, no una imagen estática: tooltip, clic a la explicación, leyenda, zoom. Y filtros flexibles (Gerencia y Pauta los pidieron) | 420 | resuelta en el boceto |

## Recorrido · 8-dic · Claude (closer y gerente, dev:local)

| Id | Pantalla | Tipo | Anotación | Destino | Estado |
|---|---|---|---|---|---|
| A-191 | Ficha del deal › SKUs, Deals (Kanban), Students, `ficha_de_deal` del MCP | bug | Un deal con sobrepago (vendido USD 717,30, abonado USD 797,00) decía «Por cobrar USD -79,70», «USD -79,70» en la tarjeta y en Students: un menos delante le dice al closer que la persona debe plata cuando pagó de más. Toda pantalla pasa por `saldoLegible` («Sobrepago USD 79,70»); `porCobrarUsd` de la línea nunca es negativo y el MCP `por_cobrar` sale >= 0 sin propiedades nuevas. | PR `fix/saldo-negativo-y-formato` | resuelta · 8-dic (#239) |
| A-192 | Hub › Pauta (Profit), todo monto | usabilidad | Convivían «USD -300,00» (`usd()`) y «−USD 317,30» (diferencias). `usd`, `cop` y `monto` escriben un negativo con el menos tipográfico antes de la moneda: «−USD 300,00». | PR `fix/saldo-negativo-y-formato` | resuelta · 8-dic (#239) |
| A-193 | Ficha del deal › Transición y Facturación, Kanban | bug | Un gerente sin «Opera como closer» veía «Ganado · registrar pago», llenaba el formulario entero y el servidor respondía «Solo un closer registra abonos de un deal.» (patrón de A-21). Una sola respuesta, `puedeRegistrarAbono` (`lib/deals/permiso.ts`), decide en el servidor y en las tres entradas (botón de la ficha, «Registrar abono», arrastre a Ganado). | sin ticket | resuelta · 8-dic (#240) |
| A-194 | Ficha del deal y `/media` | bug | 526 fase 1 incompleta: la ficha repetía 1 a 5 consultas idénticas en deals con varios grupos de cambios (`razonDinamica` releía el deal o la llamada por grupo) y `/media` repetía 6 por petición (fuente principal por link y link fijo dos veces). | 526 | resuelta · 8-dic (#241): 0 idénticas, `/media` de 19 a 12 consultas |
| A-195 | Ficha del deal › Deshacer un abono | usabilidad | La vista previa dice «Revisa cómo quedará el deal» pero solo muestra «Abono: Registrado → Anulado»; no avisa que la etapa baja (Ganado Pagado Completo → Atendido) ni que el valor vendido vuelve a «—». | sin ticket | abierta |
| A-196 | Acciones de la ficha (dev:local) | aclaración | Tras registrar un pago, el toast «El deal pasó a…» llega unos 5 s antes que la pantalla actualizada en `dev:local`; la pantalla sí se actualiza sola (no es la memoria del 526). Medir en producción antes de tocar. | sin ticket | abierta |
| A-197 | MCP › enlaces al CRM (dev:local) | bug | Con `AUTH_URL=` vacío en `.env.local`, `resumen_del_hub` responde «Error interno.»: `lib/mcp/enlaces.ts:4` y `lib/oauth/origen.ts:6` usan `??`, que no cubre el texto vacío, y `new URL` falla. En producción la variable existe; en local rompe toda herramienta que arma enlaces. Arreglo: `origenDeLaApp` es la única lectura de `AUTH_URL` y trata el vacío como ausente; `enlaces.ts` la usa. Verificado en `dev:local`: `resumen_del_hub` responde. | PR de A-197 | resuelta |
| A-198 | Students, ficha de la persona, Calls, avisos y MCP | bug | Con «Opera como closer», un Customer Success presionaba una persona en Students y veía «No encontramos eso»; a un closer le pasaba con los students de otro. El enlace se decidía por sesión y la ficha por deal. Ahora los dos preguntan `abreFichaDeDeal`, y la marca ya no cambia la pantalla de entrada ni quita secciones del rol. | ADR 0154 | resuelta · 9-dic |
