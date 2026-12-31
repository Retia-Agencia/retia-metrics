# HubSpot de 30X: cómo se maneja un lead de punta a punta (leído por API, 1-oct-2026)

Lectura **solo por API y solo en lectura** del portal `<portal-de-30x>` ("30x"), con la Personal Access Key de
desarrollo B. No se movió ni se escribió nada en HubSpot. Sin datos personales de contactos: todo son conteos.
Tampoco hay nombres ni correos del equipo de 30X: los owners van por su rol o su id de HubSpot.

- **Este documento** es el recorrido: qué pasa con un lead, quién mueve cada etapa, qué llena el closer,
  qué hacen las automatizaciones y qué dicen los datos.
- **`hubspot-30x-catalogo.md`** es el anexo completo, sin resumir: los 22 pipelines con cada etapa, su
  id, probabilidad y conteo de hoy; **todas** las propiedades propias de 30X (deals [n], contactos 117,
  empresas 17, más las de llamadas, reuniones y notas) con **todas sus opciones y cuántos registros
  tienen cada valor**; las propiedades de fábrica que se usan; los owners y las asociaciones.
- Complementa a `docs/comercial.md` §4 y §9, que salieron de pantallazos. Los conteos de AI Second Brain
  cuadran con los pantallazos (76 · 86 · [n] · 2 · [n] · 653 · 55 · 3 · 8 · 191 · 588).

## 1. Qué se pudo leer y qué no

La llave se canjea por un token de usuario (`POST /localdevauth/v1/auth/refresh`). Sus permisos:
`crm.objects.{deals,contacts,companies,owners}.read`, `crm.schemas.{deals,contacts,companies}.read` y
CMS. Con eso:

| Se pudo | No se pudo ([n]) |
|---|---|
| Pipelines y etapas, por la API **legacy** `crm-pipelines/v1` (la v3 rechaza tokens de usuario) | **Los workflows de Automation** (v2, v3 y v4): piden el scope `automation` |
| Todas las propiedades de deals, contactos, empresas, llamadas, reuniones, notas, tareas y WhatsApp, con sus opciones | Los **objetos Lead** (sí sus pipelines), formularios, listas, secuencias |
| Deals, contactos, actividades y owners; búsquedas y conteos | Productos, line items, cotizaciones, facturas, pagos, suscripciones |
| **El historial de cada propiedad con su fuente** (usuario, workflow, app, importación) | Equipos, usuarios y permisos; el layout de la ficha y sus botones |

Como los workflows no se pueden abrir, **se reconstruyeron desde el historial**: en varios deals (los 60
modificados más recientemente de cada pipeline) se miró cada cambio de propiedad, quién lo hizo (usuario,
workflow o app) y qué había cambiado justo antes. Lo que sale de ahí (§5) es **inferido**: dice qué hace
cada workflow, no cómo está configurado ni todas sus ramas. Para leerlos de verdad hace falta una llave
con el scope `automation` (§10).

## 2. El mapa en una mirada

- **varios deals, varios contactos, [n] empresas**, varias llamadas, [n] reuniones, [n]
  notas, [n] tareas y **[n] mensajes de WhatsApp** registrados.
- **22 pipelines de deals, uno por programa** (en 30X un pipeline es un programa). Hay **cuatro moldes**:

| Molde | Pipelines | Etapas |
|---|---|---|
| **Venta B2C** (el principal) | 30X Executive Program, Ventas con LinkedIn, Instagram & Tiktok for Business, Fundraising School, LAB10 B2C, AI Sales, Sales Machine, AI for Executives, Operaciones con AI, AI for devs, AI Second Brain, Xtreme Growth AI, Next Fellowship, Estado X ([n] etapas); Everybody AI, Negociacion y Free Sales Training (10: les falta En gestión) | Potencial → Registrado → En gestión → Contactado → Calificado → Agendado → Atendido → Compromiso Verbal → Ganado Pago Parcial → Ganado Pagado Completo · Cierre perdido |
| **Venta consultiva B2B** | B2B, LAB10 ([n] etapas) | Discovery → Primer contacto realizado → Reunión agendada → Diagnóstico realizado → Solución definida → Propuesta enviada → Negociación → Pospuesto → Ganado · Perdido |
| **Multipliers** (venta con reserva, 14 etapas) | Multipliers | Potencial → En gestión → Contactado → Calificado → Reservado → Reunión agendada → Reunión ocurrida → En negociación → Aplazado → Compromiso verbal → Pagado Parcial → Ganado Pago Parcial → Ganado Pagado Completo · Cierre perdido |
| **Postventa** (los crea un workflow, no un formulario) | Multipliers · Cobranza ([n]), ONBOARDING MULTIPLIERS ([n]) | Cobranza: Mora detectada → Contacto de cobro → Compromiso de pago → Plan de pago → Recuperado · Incobrable / Castigo. Onboarding: Handoff recibido → Bienvenida agendada → Bienvenida realizada → Head Coach agendada → Head Coach realizada → Presentación enviada → Primera sesión agendada → Onboarding completo · Onboarding detenido / Baja |

- **El objeto Lead casi no se usa**: tiene el pipeline de fábrica (New → Attempting → Connected →
  Qualified · Disqualified) y uno propio, *Pipeline Multipliers (Lanzamiento)*: Potencial → En gestión →
  Contacto efectivo → Registrado webinar → Confirmación de webinar → Asistió a webinar. El trabajo vive en
  Deals.
- **Contactos**: lifecycle de fábrica. Hoy [n] Opportunity, [n] Customer, [n] Lead.
- **Totales**: varios deals en una etapa ganada y [n] en una perdida; el resto está abierto.
  **varios deals no tienen owner.**

## 3. El recorrido de un deal B2C, paso a paso

Molde de 11 etapas, con AI Second Brain como ejemplo. "Quién" sale del historial (§1).

| # | Etapa | Prob. | ASB hoy | Cómo se entra | Quién mueve |
|---|---|---|---|---|---|
| 1 | **Potencial** | [%] | [n] | El formulario llegó **parcial** (Typeform `partial`): el lead empezó y no terminó, sin calidad | La app de ingesta (§6, app [n]) crea el deal |
| 2 | **Registrado** | [%] | [n] | Formulario **completo** con Lead Quality **Low o Mid** | La app de ingesta |
| 3 | **En gestión** | [%] | [n] | Un workflow saca de Potencial y de Registrado en minutos (mediana [n]–[n] min) y los deja aquí para el setter | **Workflow** |
| 4 | Contactado | [%] | [n] | Casi nadie pasa por aquí ([n]–[%] en los pipelines B2C) | Usuario |
| 5 | **Calificado** | [%] | [n] | Lead Quality **High** (formulario completo, o parcial que ya trae High): se le ofrece la agenda | La app de ingesta; o el bot desde En gestión |
| 6 | **Agendado** | [%] | [n] | Agendó en Calendly (formulario, bot Emma o link directo) | **App de agenda/bot** ([n]) o el closer |
| 7 | **Atendido** | [%] | [n] | El closer marca la reunión como *Terminada* | **Workflow**, disparado por el closer (§5, W3) |
| 8 | Compromiso Verbal | [%] | [n] | El closer, tras la reunión | Usuario, o la app de facturación |
| 9 | **Ganado Pago Parcial** | [n] | [n] | Pagó una parte (reserva o cuota) | App de facturación / pagos, o el closer |
| 10 | **Ganado Pagado Completo** | [n] | [n] | Pagó todo. También **nace aquí** cuando la compra entra directo por checkout | App de ingesta / pagos, o el closer |
| 11 | **Cierre perdido** | [n] | [n] | El closer o el bot, con motivo obligatorio de [n] opciones (§4) | Usuario, bot o workflow |

**La regla de entrada, medida** (cómo nace cada deal creado por la app de ingesta, en la muestra):

| Nace en | Formulario | Lead Quality | Deals |
|---|---|---|---|
| Potencial | parcial | sin calificar | [n] |
| Registrado | completo | Low ([n]) o Mid ([n]) | [n] |
| Calificado | completo o parcial | **High** | [n] |
| Ganado Pagado Completo / Pago Parcial | sin formulario | — | [n] (compra directa) |

Así, **Potencial y Registrado no son un orden de avance sino dos puertas de entrada**: el que no terminó
el formulario y el que lo terminó sin calificar alto. Las dos van solas a En gestión. **Calificado es la
puerta del lead bueno**, y por eso concentra parte de los deals en ASB: el calificado que nunca agendó se
queda ahí. Esto contesta parte de la QD-1 de `comercial.md`.

**Cuánto tarda** (deals creados desde el 1-abr; mediana del tiempo en la etapa): En gestión, de minutos a 3
horas según el programa; **Agendado, de 1,2 a 6 días** (es la espera hasta la reunión); Compromiso Verbal,
de horas a 4 días; Ganado Pago Parcial hasta 11 días en Sales Machine y Ventas con LinkedIn. **De cada [n]
que entran, entre 13 y 25 llegan a Agendado, entre 2 y 9 a Atendido y entre 1 y 7 ganan.** La tabla por
pipeline está en el catálogo, §1.

## 4. Lo que llena el closer: los "botones" de la ficha

El layout de la ficha no tiene API. Lo que sí se ve es **qué propiedades escriben las personas a mano**
(fuente `CRM_UI` en el historial) y con qué valores. Ese es el formulario real del closer:

**Después de la reunión**

| Propiedad | Valores (con cuántos deals lo tienen hoy) |
|---|---|
| **Estado de agenda** (`agenda_status`) | Programada [n] · Terminada [n] · Cancelada [n] · No asistió [n] · Reprogramada [n]. *Programada* la pone un workflow; el closer pone el resto. **Terminada dispara el paso a Atendido** |
| **Cambios en agenda** (`agenda_change`) | Descartar [n] · Intento de contacto [n] · Reprogramar [n] |
| **Resultado de reunión completada** (`meeting_result_completed`) | No interesado [n] · Interesado [n] · Comprometido [n] · Reservado [n] · Interesado - debe consultarlo [n] · Interesado - problema de fecha o cohorte [n] · No interesado - no es el momento [n] · Interesado - falta presupuesto [n] · No interesado - precio [n] · Reunión no efectiva [n] · Sin capacidad de pago [n] · No calificado [n]. **Son las "etiquetas de Atendido" de la reunión con gerencia** (QD-4) |
| Próximo contacto (acuerdo) | Fecha. varios deals |
| **Tipo de Pago** (`tipo_pago`) | Contado [n] · Financiado [n] · Cortesía MP [n] · Aplazado [n] · Perdido [n] · Canje [n] |
| Fecha de pago pactada | Fecha. varios deals |
| **Origen del deal** (`origen_del_deal`) | Agendamiento [n] · Pauta [n] · Pauta Meta [n] · Lead magnet propio (Typeform) [n] · Referido de cliente [n] · Venta B2B / corporativa [n] · Contacto propio del comercial 106 · Evento o Masterclass propio [n] · Base de datos / reactivación [n] · No sé [n] · Orgánico Instagram / contenido [n] · Pauta Google / YouTube Ads [n] · LinkedIn [n] · YouTube orgánico [n] (+[n] opción sin uso). Lo escribe el closer o la app de facturación |
| Estado de negociación | Revisando propuesta [n] (**es el valor por defecto**, no una decisión) · Descartado [n] · Pago comprometido con fecha [n] · Sin respuesta - en seguimiento [n] · Reservado [n] · Esperando aprobación de tercero [n] · Negociando precio o plan de pago [n] · Pagando a cuotas [n] · Perdido - precio [n] · Aplazado a una fecha [n] |
| Valor pagado / pendiente | Números en USD. varios deals |

**Al perder**

| Propiedad | Valores |
|---|---|
| **Motivo de Cierre Perdido** (`closed_lost_reason_category`) | Supera el tiempo estipulado para un contacto [n] · No existe una posibilidad real de compra [n] · No hace fit con el perfil deseado [n] · No está interesado [n] · No tiene el dinero [n] · Cambió de Programa [n] · Refund [n]. varios deals lo tienen, frente a [n] en una etapa perdida |
| Detalle de Cierre Perdido (`closed_lost_reason`) | Texto libre, varios deals. El bot lo escribe solo: *"Detección automática (guarda [n])…"*, *"El lead pidió explícitamente que no le escriban"* |

**Calificación temprana** (setter, poco usada): Resultado del intento de contacto (Contacto logrado 723 ·
no logrado 505), Resultado del contacto logrado (Interesado 414 · No interesado 382 · Sin respuesta 189),
¿Resultado de la calificación? (Reunión agendada [n] · Descartado 372 · Interesado 207 · En negociación
89 · Reserva realizada [n]), ¿Califica para el programa? (Sí 762 · No 119), ¿Posee el recurso para la
inversión? (Sí 596 · No 156). Ninguna pasa de varios deals de [n].

**Multipliers tiene una escalera de cobro propia**: Nivel de contacto (1 · Comercial, y del 2 al 5 una persona
distinta por nivel, de más arriba cada vez; o No escalar) y su Resultado (No contestó · Aplazó a una fecha
· Comprometió pago con fecha · Sigue sin decidir · Perdido · Agendó reunión · Pagó). Y una casilla, *Pasar
a Onboarding (ya comienza)*, que dispara la creación del deal de onboarding (§5, W7).

**Las acciones de actividad** (los botones de la cabecera: Note, Email, Call, Task, Meeting, WhatsApp), con
lo que dicen las muestras de septiembre:

| Acción | Cómo se usa |
|---|---|
| **Call** | Llamadas por **HubSpot Calling** (VoIP, [%]), casi todas salientes. Disposiciones de fábrica: No answer [%] · Connected [%] · Busy [%] · Meeting booked [%] (Left voicemail, Left live message y Wrong number existen sin uso). Las propiedades de **Nua Talker** (otro marcador) existen y están vacías |
| **WhatsApp** | [n] mensajes registrados desde el CRM (canal `WHATS_APP`): es el canal principal, muy por encima de las llamadas |
| **Meeting** | [%] llegan por **sincronización de calendario** (Calendly / Google). Título con molde: *"Entrevista de Postulación Programa X 30X"*, *"Postulación X 30X — <closer>"*, *"Admisiones \| LinkedIn Sales \| 30X — <closer>"*, *"Agendamiento — <programa> — <closer>"*. El *outcome* de HubSpot casi no se usa ([%] Scheduled, el resto vacío): **el resultado de la reunión vive en el deal, no en la reunión** |
| **Task** | [%] las crea un workflow (§5) y caen en una **cola de tareas**. Casi todas de tipo To-do; [%] siguen sin empezar |
| **Note** | [n] notas. Casi todas sin fuente (las escriben integraciones: transcripciones del bot, Kapso) |
| **Email** | El token no puede leer correos |

## 5. Las automatizaciones (reconstruidas del historial)

Cada fila es un patrón que se repite en la muestra: el efecto que deja Automation y lo que pasó justo antes.
Los nombres son descriptivos, no los de HubSpot.

| # | Workflow (inferido) | Disparador | Qué hace |
|---|---|---|---|
| W1 | **Paso a En gestión** | Deal nuevo en Potencial o Registrado, con owner ya asignado | Lo mueve a **En gestión** en minutos ([n] casos en la muestra) |
| W2 | **¿Gestionado?** | Al crear el deal, y luego por fecha o actividad | Pone `gestionado = No` al nacer (todos los deals) y lo pasa a **Sí** cuando hay gestión; pone *Estado de la gestión = Al día*. Hoy: **[n] No · [n] Sí**. Parece ser la base de la etiqueta DESATENDIDO (§7) |
| W3 | **Agenda** | El deal llega a Agendado (por Calendly, el bot o el closer) | Pone *Estado de agenda = Programada* y *Estado reunión = Futura*; cuando pasa la fecha, **Futura → Vencida**. Cuando el closer marca **Terminada**, mueve **Agendado → Atendido** (en Multipliers, Reunión agendada → Reunión ocurrida) |
| W4 | **Resultado de la reunión (Multipliers)** | El closer pone *Resultado = Comprometido* y el tipo de pago | Mueve **Reunión ocurrida → En negociación** |
| W5 | **Tareas de seguimiento** | No asistió / cancelada / estancada | Crea tareas en la cola `12621818`: *Contactar para reprogramar* ([%] de las tareas de sept.) · *Reprograma la reunión* · *Es momento de decidir.. Reprogramar o descartar* · *Follow-up post-reunión: contactar para cerrar compromiso* · *Deal estancado en negociación. Decidir: nueva reunión, ajustar propuesta, o descartar* · *Follow-up negociación: el cliente lleva N días revisando propuesta* · *Reintento de contacto pendiente — <lead> \| <programa> \| <cohorte>* |
| W6 | **Posible agenda por WhatsApp** | El bot detecta intención de agendar en el chat | Crea la tarea *"Deal con posible agenda — revisa este deal y el inbox"* en otra cola (`12961531`) |
| W7 | **Onboarding Multipliers** | El closer marca *Pasar a Onboarding* | **Crea un deal nuevo** en ONBOARDING MULTIPLIERS, etapa Handoff recibido, con la responsable de onboarding como owner. La casilla *Onboarding · Migrado (control WF)* evita duplicarlo |
| W8 | **Cobranza Multipliers** | Un pago vence | **Crea un deal** en Multipliers · Cobranza, etapa Mora detectada, con el responsable de cobranza como owner; *Deal de cobranza creado (control WF)* evita duplicarlo. Aparte, por fecha, mueve *Estado de cartera* entre Al día, Por vencer y Vencido |
| W9 | **Escalera de cobro** | Cambia el Nivel de contacto | Limpia el *Resultado del nivel de contacto* para el siguiente nivel |
| W10 | **Cierre por vencimiento** | Reunión vencida sin resultado | Mueve **Agendado → Cierre perdido** ([n] casos en la muestra) |

Además, las **reglas del pipeline** (no son un workflow: se configuran en el pipeline) ponen las
**etiquetas** del deal (§7), y las propiedades **calculadas** las mantiene HubSpot: *Fecha de reunión*,
*Días de mora (auto)*, *Saldo pendiente (auto)*, *Cohorte inmersivo*, *Programas ya adquiridos*, *Empresa*,
*Cargo*, *País*, *Email* y *Teléfono de contacto* (las fórmulas están en el catálogo).

## 6. Las integraciones: quién escribe sin ser persona

Las apps se ven por su id en el historial; el nombre se infiere de lo que escriben.

| App | Qué es (inferido) | Qué escribe |
|---|---|---|
| **[n]** | **Ingesta de formularios** (Typeform → HubSpot), la puerta principal | Crea contacto y deal: pipeline, nombre (*"<Nombre> \| <Programa> \| <Mes Año>"*), **owner (lo asigna la app)**, amount, etapa de entrada (§3), Lead Quality y Lead Score, tipo de envío (Completa / Parcial), los UTM, Media · Canal y Subcanal, Price Tier, match de edición (*Exacto* / *Fallback por ciudad* / *TBD*). También crea los deals ganados de compras directas |
| **[n]** | **Bot setter "Emma" + Calendly** | La cadencia de WhatsApp (*Contacto (Emma)*), *Atendido por el bot*, *Agendado por el bot*, *Pasó a asesor*, los `calendly_*`, *Origen de la agenda* (Formulario [n] · Sin determinar [n] · Emma [n] · Link directo [n]); mueve a **Agendado** y a **Cierre perdido** con motivo |
| **[n]** | **30X Billing** (la tarjeta "Powered by 30x Billing" de la ficha) | Grupo *Auditoría 30X*: Última acción (Invoice creada [n] · Deal creado [n] · Re-facturada a empresa [n] · a persona [n]), Creado por y Modificado por (correo del closer), Origen del deal, descuentos; crea deals desde la app |
| **[n]** | **Pagos y retro-atribución** | Valor pagado, valor pendiente, plan de pago, reserva pagada, estado de cartera; vuelve a calcular Media · Canal; mueve etapas de Multipliers (Reservado → Pagado Parcial) |
| [n] | Cobranza | Estado de cartera = Vencido |
| [n] | Checkout (Stripe / Whop) | Crea deals con plataforma de pago y *Program Track* |
| [n] | Otra integración de creación de deals | Deals con *Next step* |

**La cadencia del bot Emma** (`recontacto_emma`, varios deals): Toque 1 (+5 min) → Toque 2 (+1 h) → Toque 3
(+6 h) → 1er Contacto (0 d) → 2do (+1 d) → 3er (+2 d) → 4to (10 d), con salidas **Live** [n] (el lead
respondió), **Closed** 167, **Follow Up Agotado** [n], **Bloqueo Meta** 942, **Error Número** 383 y
*Pausado — esperando ventana de WhatsApp* 447. El bot atendió varios deals y agendó [n].

## 7. Las etiquetas del deal

`hs_tag_ids` lo escriben las **reglas del pipeline** (fuente `PIPELINE_SETTINGS`): son condiciones
configuradas en cada pipeline, no un workflow ni algo que el closer pone. El token no ve los nombres de las
etiquetas, solo sus ids, así que **el nombre es una hipótesis** por el perfil de los deals que la tienen
(muestra de [n]) y los nombres vistos en pantallazos (POTENCIAL, NURTURING, DESATENDIDO, ALTO VALOR,
Obsoleto, 30X):

| Id | Deals en la muestra | Perfil | Hipótesis |
|---|---|---|---|
| [n] | [n] | Lead Quality **High** ([n] de [n] con calidad); Agendado, Calificado, Atendido | **ALTO VALOR** |
| [n] | [n] | Quality Low/Mid; En gestión, Potencial, Registrado | **POTENCIAL** |
| [n] | [n] | Quality Low o vacía; [%] *gestionado = No* | DESATENDIDO u Obsoleto |
| [n] | [n] | Mezcla; mucha Potencial y ganados viejos | ¿Obsoleto? |
| [n] | [n] | Tocado por el bot, *4to contacto* de Emma | **NURTURING** |
| [n] | [n] | Quality High con reunión Futura | ¿Caliente / reunión próxima? |
| [n] | [n] | **[n] gestionado = Sí** y al día; Recuperado, ganados, en negociación | ¿Gestionado / al día? |
| [n], [n], [n] | [n], [n], [n] | B2B (Discovery); Atendido; postventa | Sin lectura |

Para cerrarlo basta un pantallazo de *Configuración → Objetos → Deals → Pipelines → Etiquetas* de un
pipeline, o una llave con permiso de pipelines.

## 8. Calidad del lead y atribución

- **Lead Quality** del deal: Low [n] · High [n] · Mid [n] (varios calificados). En el contacto
  existen además *Lead Calificación*, *data_quality* y un *HVM Tier* (A+ Ultra HVM · A · B · C).
- **Atribución en tres capas**: (1) los UTM crudos del formulario (`utm_*_crm`, más `utm_id` y los ids
  nativos de Meta: campaign, ad set, ad, `fbclid`, `fbp`, `fbc`); (2) **Media · Canal / Subcanal / Bucket**,
  calculados por la app (Meta [n] · Sin atribución [n] · Web/Directo [n] · LinkedIn [n] · …;
  Bucket: Sin atribución [n] · Ads [n] · Orgánico [n]); (3) el grupo **Atribución multi-touch**
  con primer toque, último toque, el del formulario y el del checkout, cada uno con sus seis UTM, y el
  conteo de toques.
- **Origen del deal**: la pregunta que el closer contesta a mano (§4), aparte de los UTM.

## 9. Lo que dicen los datos

- **Propiedades creadas y sin uso**: Motivo de no avance, Setter asignado, Agendó a asesor, Motivo del
  descuento, Tipo de beca están en **0**. De 345 propiedades propias de deals, el catálogo marca cuáles
  tienen dato y cuánto.
- **El valor por defecto se lee como dato**: *Estado de negociación = Revisando propuesta* tiene [n]
  deals porque es el valor inicial, no porque estén revisando una propuesta. *D0 Grupo WA = No*, igual.
- **varios deals sin owner** ([%]). Y hay **varios deals con motivo de pérdida frente a [n] en una
  etapa perdida**: cerca de un tercio se perdió sin decir por qué.
- **La etapa Contactado no se usa en B2C** (0–[%]): el contacto se registra en propiedades y en WhatsApp,
  no como etapa. En Multipliers sí ([%]).
- **Tres etapas de Multipliers están mal codificadas en el propio HubSpot**: se guardaron como
  *"ReuniÃ³n agendada"*, *"ReuniÃ³n ocurrida"* y *"En negociaciÃ³n"* (doble UTF-8). El catálogo las copia
  tal cual, porque así las devuelve la API.
- **Quién mueve etapas a mano** (muestra): sobre todo el responsable de cobranza, la de onboarding, un
  puñado de líderes comerciales y los closers de cada programa. Los movimientos
  automáticos (apps y workflows) son unas cuatro veces los manuales ([n] contra [n]).
- Algunos pipelines (Fundraising School, Instagram & TikTok, Estado X, B2B, LAB10, LAB10 B2C, Everybody AI,
  Cobranza, Onboarding) **no tienen fechas de entrada por etapa** en HubSpot: fueron importados o migrados, y su embudo no se
  puede medir desde ahí.

## 10. Para leer lo que falta

Una Personal Access Key (o una private app) con estos scopes de **lectura** abre lo bloqueado:

| Scope | Qué abre |
|---|---|
| `automation` | Los workflows: disparadores, ramas, acciones y retrasos, con sus nombres |
| `crm.objects.leads.read` + `crm.schemas.leads.read` | El objeto Lead y sus propiedades |
| `crm.pipelines.orders.read` / token de app | Pipelines v3 con las **propiedades obligatorias por etapa** y los nombres de las etiquetas |
| `forms` | Los formularios de HubSpot (los de Typeform no están aquí) |
| `crm.lists.read` | Las listas y vistas guardadas |
| `e-commerce` | Productos, line items, facturas y pagos |
| `settings.users.teams.read` | Equipos (en 30X, equipo = programa) |

El layout de la ficha (qué propiedades se ven en cada sección y los botones de cabecera) no está en
ninguna API pública: eso queda en los pantallazos de `comercial.md` §9.3.
