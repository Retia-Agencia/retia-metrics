# El Hub: el plan de las métricas del CRM

> **Complemento de [`plan.md`](./plan.md) para los componentes 8 (Pauta) y 9 (Métricas), no reemplazo.** Nace
> del audit del **14-oct-2026** (desarrollo y la sesión principal): las cinco versiones del reporte diario de
> septiembre, el handoff de Meta del 13-oct, las notas de desarrollo sobre ROAS, CPI, CAC y el semáforo de 30X, el
> dashboard que hay hoy en el código y lo **medido** esa noche en producción, en Meta y en Typeform (solo
> lecturas). Mandan sobre él los ADR **0086 a 0090** (nacen de esta sesión) y los tickets; el estado de cada
> ticket vive solo en [`tasks/README.md`](./tasks/README.md) y las decisiones abiertas en `plan.md` §7 (lista
> única, letra E). Si algo aquí contradice un ADR o un ticket, gana el ADR o el ticket y este documento se
> corrige (la jerarquía es la del ADR 0115, N8: sobre qué hace hoy el código manda el código; sobre qué debería
> hacer, ADR vigente > ticket > documento de reunión).
>
> **El diccionario de métricas es [`docs/metricas.md`](../metricas.md) (desde el 15-oct; del 14 al 15-oct fue §5):
> la única tabla de definiciones.** Reemplaza a `analytics.md` §6, que queda como historia de la reunión con Pauta.

Leyenda: ✅ existe o decidido · 🟡 propuesta, falta el ok de alguien · 🔴 falta decidir · ❌ no existe · 🩸 dato
medido que cambia el plan.

---

## 0. La entrega a Gerencia (weekly con gerencia, 3-nov): vigente, manda sobre el orden de §6

**Por qué existe esta sección.** En la weekly del 3-nov gerencia dijo que el Hub tiene la data pero "todavía no es
útil por los filtros que tiene", que él no lo usa porque "no está tal cual lo que yo necesito ver", y pidió cerrar una
cosa antes de abrir otra: *"Entrega algo, entrégalo bien hecho, terminadísimo, que se sienta el entregable final y que
en verdad está rodando. (...) Vamos a acabar primero comercial."* Desarrollo se comprometió a la semana siguiente. Desde hoy
el trabajo del Hub es **esta entrega y nada más**: los tickets abiertos del componente 9 que no están en la fase 1
quedan detrás, sin tocarse, hasta que la fase 1 esté en producción con su checkpoint verde.

**El norte, en palabras de gerencia:** *"Hay una meta por cumplir que es tanto por cupos como por plata, tanto por mes como
por cohorte."* Cuatro combinaciones, siempre visibles (371). Y el CRM como **fuente única de verdad**: el reporte
diario que operaciones le manda a gerencia sale de Hub › Hoy, con su misma plantilla, y se descarga en PDF (373).

### Lo que pidió, y dónde quedó (trazabilidad)

| # | Lo que pidió gerencia | Qué hay hoy (medido en el código, 3-nov) | Ticket |
|---|---|---|---|
| G-1 | Periodo y cohorte (SKU) como filtros separados: *"o es el periodo o es el SKU, o son ambas cosas pero separadas"* | "Cohorte actual" es un atajo del periodo (`lib/periodo.ts:15`) | [n] |
| G-2 | Ver cuándo empezó a venderse la cohorte y la primera venta del SKU, debajo del filtro | no existe | [n] |
| G-3 | Nunca "monto": siempre tres columnas, **Vendido, Recaudado, Por cobrar**, y en Vendido los tres comparados | Vendido y Recaudado en tarjetas separadas, recaudado por fecha de abono; listas con "Monto" | [n], [n] |
| G-4 | Las gráficas siguen los filtros (el histórico de la cohorte) | series fijas de [n] meses (`series-dinero.ts`) | [n] |
| G-5 | "Cupos vendidos acumulado" se entiende: rótulos, eje, tooltip | eje `dd/mm / dd/mm`, comparación propia | [n] |
| G-6 | Toda gráfica en **cupos y en plata**; ver por día y no solo acumulado (desarrollo, con el sí de gerencia) | sin unidad ni paso | [n] |
| G-7 | Un bloque fijo, abajo, que no tocan los filtros: lo que llevamos contra la meta, **mes y cohorte × cupos y USD** | piezas sueltas en Hoy y Metas | [n] |
| G-8 | Cada cifra de Comercial dice su periodo (*"agendas en qué periodo de tiempo?"*) | sigue el periodo pero no lo dice | [n] |
| G-9 | Deals de un formulario completo y de un parcial, separados | mezclados (ADR 0069) | [n] |
| G-10 | El reporte diario en PDF, la fuente única de verdad. Desarrollo, 3-nov: es **la plantilla que operaciones le manda a gerencia** (`work/retia/reportes diarios/`, la v5 del 15-sep) y vive en **Hub › Hoy** | Hoy tiene las cifras ([n], [n], [n]) pero no el orden ni la forma del reporte; no se descarga | [n] |
| G-11 | *"Sé más específico"*: un nombre por cifra | varios nombres por cifra (auditoría 30-oct, G-01 a G-13) | [n] |
| G-12 | ROAS que avisa las citas pendientes del gasto del rango y un ROAS proyectado por closer | el ROAS ya ancla al día del envío (`metricas.md`); falta lo pendiente y lo proyectado | [n] (fase [n]) |
| G-13 | Productos y SKUs: qué compró cada persona; SKUs solo los crean admins; los closers asignan | el 1:1 era un abono adicional sin SKU (ADR 0113, reemplazado por el 0137) | [n] (fase [n]) |
| G-14 | *"Tener certeza de que la data esté bien"* | auditoría del 30-oct: venta, show, anclas y comisión con varias respuestas | [n] (fase [n]); [n], [n], [n] (fase [n]) |

Ya cumplido y verificado en la reunión: los closers no ven el Hub ni la pauta (ADR 0082, 224).

### Fase 1: el Hub comercial, terminado (objetivo: la semana del 9-nov)

Ocho tickets, en este orden (recortado el 3-nov a pedido de desarrollo: sin sobrediseño, solo lo que pide el norte). Los de
un mismo paso no comparten archivos y van en paralelo. Implementa Codex, revisa y migra la sesión principal.

| Paso | Tickets | Qué deja |
|---|---|---|
| 1 | **[n]** (venta y cohorte, una definición) | la cifra de venta es una sola: la base de "¿vamos a llegar?" |
| 2 | **[n]** (un idioma) · **[n]** (filtros) | los nombres de gerencia y los filtros separados |
| 3 | **[n]** (tres columnas) · **[n]** (¿vamos a llegar?) · **[n]** (Comercial) | el dinero, el norte y Comercial |
| 4 | **[n]** (gráficas) · **[n]** (Hoy es el reporte diario) | toda gráfica sigue los filtros; Hoy es la plantilla de operaciones y se descarga en PDF |
| 5 | recorrido completo, `test:humo`, checkpoint verde, y sentarse con gerencia a usarlo | la entrega |

Todas las decisiones de la fase 1 están cerradas (desarrollo, 3-nov): DA-1, DA-2, DA-5 (en el 352) y DH-1 a DH-4 (abajo).
**Salen de la fase 1 al recortar**: 353 y 354 (el 372 usa las funciones de show y agenda que ya usa Hoy y toma del 354
solo el día del deal) y 356 (la comisión no la pidió gerencia). Quedan en fase 2.

**Se juntaron o recortaron para entregar antes** (3-nov): 251 → 377; 253 → 371; 256 → 370; 357 → 374; la parte del Hub
de 358, 359 y 360 → 374, 372 y 377 (su resto queda en fase 2); el 300 pierde la vista imprimible (→ 373) y se queda con
la foto del día, sin fecha.

### Ola 2 del Hub: Pauta y Origen en una pestaña (412, 9-nov)

La Ola 1 cerró el 9-nov (checkpoint `cp-20261109-1`). El **412** está en `main` desde el 9-nov (noche): Origen y Pauta son una pestaña. Era: Origen y Pauta se funden
y la pestaña reemplaza el Excel de Paid Media (tabla semanal en General/Comercial/Tráfico, cumplimiento de la cohorte,
traza por anuncio). Sale de la reunión con Paid Media del 7-nov y de los reportes de 30X; la extracción completa, las
decisiones D-1 a D-7, el reparto en sesión padre e hijas A a E y sus briefs viven en `docs/paid-media-2026-11-09.md`.
Trae migración (tráfico de Meta en `gasto_pauta`; metas de agendas e inversión en `objetivos`). Del bloque "pausados"
de abajo, el 412 absorbe lo que pedía el 249 (costo por agenda del CRM) y parte del 123 (CPL y costos por etapa).

### Fase 2 (después de la entrega, sin fecha)

375 (ROAS pendiente y proyectado), 376 (productos y SKUs), 353, 354 y 356 (auditoría), 351 y 355 (cobertura y cargador de pauta), 358, 359 y 360
(su resto fuera del Hub), 361 y 362 (retiro y documentos), 300 (foto del día), 257 (planes de acción: la sección 6 del reporte diario). **Pausados hasta entonces** (no se
borran, no se tocan): 261, 286, 288 y la pauta 123, 124, 125, 249, 284, 285.

### Fuera del Hub (de la misma reunión, en otros frentes)

Transcripciones de Grain descargables en PDF por tipo de cierre, programa y cohorte (frente de media, 328 a 330); la
parrilla de media conectada al flujo de edición (frente 18); las sesiones de 30 minutos con closer A, closer B y gerencia (las
closers) y con pauta B para unificar la plantilla de UTM antes del viernes 7-nov: son tareas de desarrollo, no tickets.

### Decisiones de la entrega (cerradas por desarrollo el 3-nov)

| # | Qué | Decidido | Ticket |
|---|---|---|---|
| DA-1 | ¿Una venta que pasa a Cierre Perdido sigue contando? | No: deja de ser venta y cuenta como pérdida | [n] |
| DA-2 | ¿Las ventas anteriores al inicio de ventas cuentan para la cohorte? | Sí | [n] |
| DA-5 | ¿El cumplimiento del día contra la meta de apertura del día? | Sí | [n] |
| DH-1 | ¿Con qué filtros abre Comercial o Dinero? | Cohorte activa + Desde el inicio | [n] |
| DH-2 | ¿El Recaudado de las tres columnas? | Lo abonado a esas ventas, a hoy; la plata que entró por fecha sigue aparte como "Entró a caja" | [n] |
| DH-3 | ¿"En plata" en agendas y shows? | No: son conteos; lo dice el subtítulo | [n] |
| DH-4 | ¿SKUs como líneas del deal o varios deals por lead? | Líneas del deal (ADR nuevo antes de construir) | [n] |

---

## 1. El norte

**El Hub contesta cada día, por programa y sin armar nada a mano: ¿vamos a llegar a la meta, dónde se traba la
operación y qué hacemos hoy para llegar?**

Es *action-driven*: una cifra entra a la primera pantalla solo si tiene una meta, un umbral o un dueño que
actúe sobre ella. Lo demás vive debajo o en la lista que la cifra abre. La lección viene medida de 30X
(`semaforo-30x-analisis` en el vault): su semáforo detecta perfecto y nadie atiende los rojos, hasta diez días
seguidos. **Detectar no es actuar**, así que el Hub cierra el ciclo con las acciones (H-7).

**El foco de esta versión** (desarrollo, 14-oct): la operación comercial y el gasto de pauta, o sea todo lo que es
entrada y proceso del lead. Los masivos de Kapso y la cola de descartados van después (H-9).

**El norte, siempre a la vista (371, 4-nov):** al pie de las cinco pestañas del Hub de cada programa y de la vista de
todos (una matriz por programa, nunca sumada) va "¿Vamos a llegar?": lo que llevamos contra la meta del mes y de la
cohorte activa, en cupos y en USD, con lo esperado a hoy, lo que toca por día hábil y la proyección. No cambia con los
filtros: su tipo de entrada solo admite programa y hoy. Definición en `docs/metricas.md` §3.

### Los objetivos, cada uno verificable

| # | Objetivo | Se verifica cuando |
|---|---|---|
| O1 | El reporte diario se lee en el Hub, sin armar nada a mano | la estructura del reporte del 15-sep (día, semana, cohorte, mes, acciones) sale entera de la pestaña Hoy con datos del CRM |
| O2 | El gasto de Meta entra solo, por anuncio y por día | el gasto de un día elegido a mano cuadra con el Administrador de anuncios en cada cuenta |
| O3 | CPL, costo por agenda, costo por venta y ROAS con una sola definición | cada cifra sale de un módulo (`docs/metricas.md`), con la TRM usada a la vista |
| O4 | El semáforo llega por WhatsApp y cada rojo termina en una acción | un rojo armado a mano llega por Juanito y no se cierra sin una acción registrada |
| O5 | Las gráficas se leen sin explicación | una librería, ejes lineales, número y % en cada punto, clic que abre la lista |

### Quién lo lee

| Actor | Qué hace en el Hub |
|---|---|
| Gerencia (gerencia, gerencia comercial) | abre **Hoy** en el daily comercial: ¿vamos bien?, ¿qué se decidió? |
| Ops (desarrollo) | todo, más la vista de Origen para auditar la atribución y la pauta |
| Paid trafficker (pauta A y su equipo) | Pauta y Origen de sus programas; recibe el semáforo; sin comparativo entre closers ni comisión (ADR 0052) |
| Closer | **no entra** (ADR 0082): sus cifras viven en Mi espacio |

---

## 2. El audit (14-oct, medido)

### 2.1 Las fuentes revisadas

| Fuente | Qué aportó |
|---|---|
| `reportes diarios/` (1, 3, 9, 14 y 15 de septiembre, versiones 3 a 7) | la estructura que el Hub tiene que reemplazar (§2.3) |
| Handoff de Meta del 13-oct y el plan `plan-meta-centralizado` del vault | el portafolio, el token y las [n] cuentas (§2.4) |
| `semaforo-30x-analisis`, `glosario-metricas`, `runbook-meta-vs-forms` (vault) | la anatomía del semáforo y el control Meta contra formularios |
| Notas de desarrollo (14-oct) | ROAS, CPI, CAC, la duda de los canales, el semáforo por WhatsApp |
| `analytics.md`, `comercial.md`, ADR 0062, 0063, 0067, 0079, tickets [n] a [n], 067, 090 y 021 | lo decidido antes y lo que quedó sin construir |
| El código del dashboard (`app/(app)/p/[programa]/dashboard`, `components/dashboard/`, `lib/queries/`) | lo que existe hoy (§2.2) |
| Producción, la API de Meta (v26.0, token de solo lectura) y la de Typeform | los hechos de §2.4 a §2.6 |
| El repo de Juanito (`30X/repos/Juanito`) | dónde vive el envío del semáforo (H-6) |

### 2.2 Lo que hay hoy

El Dashboard del programa tiene cuatro pestañas (148, 197) y la página Metas va aparte (146):

| Pestaña | Qué muestra |
|---|---|
| Pulso | meta del mes (vendidos, avance, deuda), contratado, banderas rojas (shows sin Grain, llamadas pasadas sin resultado, atendidos sin valor o sin Grain), alertas por persistencia |
| Operación | embudo comercial (agendas, shows, cierres sobre el mismo grupo, ADR 0079), closers, agendas por semana y próximas, conversión y tiempo por etapa, abiertos por owner, sin dueño, motivos de pérdida, deals contra agendas |
| Dinero | contratado, comisión, descuento promedio, ventas por cohorte, cartera, series por mes |
| Pauta (interina) | registros, sin UTM y macros por canal y campaña, origen del lead, registros contra agendas por canal, embudo del formulario y por pregunta |
| Metas (página) | meta del mes, compensación de la semana y de la cohorte |

Toda cifra abre su lista (ADR 0067). Las gráficas están hechas a mano en SVG (`components/series-lineales.tsx`),
sin librería. El selector de periodo pone "A" y "B" en pantalla, y desarrollo lo encuentra difícil de entender.

**Producción desde el reinicio del 7-oct** (TI y CA): varios envíos, varias llamadas y varios abonos. La operación ya vive
en el CRM, así que el reporte diario ya puede salir de aquí.

### 2.3 El reporte diario contra el CRM

| Del reporte diario | En el CRM | Dónde | Queda en |
|---|---|---|---|
| Contexto: "semana día [n] de [n], mes día [n] de [n], cohorte día [n] de [n]" | ✅ encabezado del reporte | Hoy | [n] |
| Cupos del día contra la meta dinámica (faltan ÷ hábiles que quedan) | ✅ meta dinámica (020) | Pulso, Metas | [n] |
| Leads del día contra su meta | ❌ `cohorts.meta_leads_dia` está vacía en las [n] cohortes y no se deriva | · | [n] |
| Leads de pauta del día | ✅ por área | Pauta | [n], [n] |
| Caja del día | ✅ por fecha del abono, con la venta de origen de cada abono ([n]) | Hoy | [n] |
| Agendas, realizadas, show, ventas y % de cierre, por programa y por closer | ✅ (ADR 0079) | Operación | [n] |
| El resultado de cada agenda (no-show, reprogramada, motivo) | ✅ en la lista de cada cifra | Operación | · |
| Tipo de la cita y de la cita que cerró cada venta | ✅ tabla por tipo (503b) | Comercial | 503b |
| Autoagendamiento por el formulario | ✅ embudo del formulario | Pauta | · |
| Objeciones | ✅ motivos de pérdida | Operación | · |
| Semana: meta, meta a la fecha, real, cumplimiento | ✅ compensación semanal ([n]) | Metas | [n] |
| "Para llegar a 50 desde mañana": meta diaria y por semana que queda | 🟡 la meta diaria sí; el reparto por semana no | Metas | [n] |
| Leads por día hábil que hacen falta | ❌ | · | [n] |
| Cohorte: meta, vendidos, faltan, cumplimiento contra la meta lineal | ✅ | Metas | [n] |
| "A este ritmo cierra en 27" (proyección) | ❌ | · | [n] |
| Agendas diarias que hacen falta, con la tasa agenda → venta | ❌ | · | [n] |
| Mes: leads, cupos, cumplimiento contra la meta lineal | ✅ ([n]) | Metas | [n] |
| Planes de acción con estado y evidencia | ❌ no se dibuja | · | [n] (fase [n]) |
| Masivos (Kapso) y cola de descartados | ❌ no se dibuja | · | fuera por ahora (H-9, fase [n]) |

### 2.4 Meta 🩸

**Una conexión, siete cuentas.** El portafolio **Agencia Retia Growth** (`<id-de-meta>`) tiene un usuario
del sistema (`retia-insights`, solo `ads_read`) que lee todas las cuentas. Los tickets 119 y 120 se escribieron
con otro supuesto (un portafolio por programa, una cuenta por programa, todo en COP; respuesta de desarrollo del
29-sep), y ese supuesto ya no se cumple:

| Programa | Cuenta | Moneda | Gasto [n] a 13-oct | Agendas según Meta |
|---|---|---|---|---|
| Tactical Investor | Cuenta publicitaria de creador D (`<id-de-la-cuenta-publicitaria>`) | COP | [n] | [n] |
| ComunicArte | Cuenta publicitaria de creador B (`<id-de-la-cuenta-publicitaria>`) + cuenta publicitaria de creador A (`<id-de-la-cuenta-publicitaria>`) | COP | [n] (las cuatro de CA) | [n] |
| ComunicArte | Cuenta en USD de creador A (`<id-de-la-cuenta-publicitaria>`) · cuenta en USD de creador B (`<id-de-la-cuenta-publicitaria>`) | USD | [n] en la ventana | · |
| ComunicArte (fuera de la alarma) | Cuenta publicitaria restringida de creador A (`<id-de-la-cuenta-publicitaria>`) | USD | [n] | · |
| Comunícate con Confianza (Power Talk) | `<id-de-la-cuenta-publicitaria>` | COP | [n] | [n] |

Las cuatro cuentas COP están en `America/Bogota`. Una cuenta USD de ComunicArte gastó [monto] en los 30 días
anteriores, así que **un programa puede sumar gasto en dos monedas** (H-5).

**🩸 El id del anuncio no llega al CRM.** Medido anuncio por anuncio con sus `url_tags`:

| Cuenta | Anuncios creados desde el 29-sep | Plantilla |
|---|---|---|
| Tactical | [n] | [n] la vieja (`facebook / cpc`, conjunto en content, anuncio en term, `ad_id={{ad.id}}` aparte), [n] la de Pauta (inactivo) |
| Creador B (CA) | [n] | los [n] la vieja |
| Creador A (CA) | [n] | la vieja o sin `url_tags` |
| Power Talk | [n] | los [n] la de Pauta (`paid_social`, `utm_id={{ad.id}}`) |

- La plantilla del 29-sep (DP-2, ADR 0062) **no se aplicó** en TI ni en CA.
- La vieja sí manda el id del anuncio, pero en `ad_id`, y los tres Typeform solo declaran `utm_*` como campos
  ocultos: **el `ad_id` se pierde al llegar**.
- En CA llega un `utm_id` en varios envíos, y **es el id de la campaña**, no del anuncio (`<id-de-la-campaña>` es "AS |
  ABO | Metodo Comunicarte | Direct TypeForm | Sept 2026 | Creador B", verificado contra la API). Ningún anuncio
  declara ese `utm_id`; de dónde sale no se sabe.
- En TI no llega ningún id. En Power Talk llega el del anuncio en parte de los envíos de pauta.
- Hoy la atribución llega a **campaña** (por el nombre exacto en `utm_campaign`), no a anuncio.
- ✅ **Arreglado en la fuente el mismo 14-oct** (ok de desarrollo): los tres Typeform declaran ahora `ad_id`, `adset_id` y
  `campaign_id` como campos ocultos (por API, con respaldo; el resto del form y los webhooks quedaron idénticos). Desde
  ahí los anuncios de TI y CA traen su id sin pedirle nada a Pauta. Las hojas de TI y CA ya no se usan (desarrollo), así que
  las columnas que se corran allí no importan (`operations.md` §2.1 e incidentes).

**Agendas: Meta contra el CRM (preliminar, lo hace bien el 249).** Del 9 al 13-oct (el 8 se excluye: el
reinicio cargó de una vez las citas que ya existían):

| Programa | Según Meta | Según el CRM (citas creadas de deals con origen paid) | Costo por agenda con Meta | Con el CRM |
|---|---|---|---|---|
| TI | [n] | [n] | [monto] | [monto] |
| CA | [n] | [n] | [monto] | [monto] |

En TI cuadran. En CA el CRM cuenta un tercio menos, y la diferencia cambia el veredicto sobre la pauta. Puede
ser atribución (el deal nació de un envío orgánico), llamadas sueltas o eventos duplicados del pixel: es
justo lo que el control de H-4 tiene que explicar.

### 2.5 La atribución

El área de un envío sale del catálogo `canales` (par `utm_source` / `utm_medium`, ADR 0051). Tiene **26 filas, y
22 son combinaciones de orgánico** (`instagram creador_b` con `dm`, `linktree`, `manychat`, `stories`,
`storiesfijadas`...). Cada creadora nueva suma unas cinco filas: `instagram creador_c` ya llega **sin
clasificar** desde que arrancó Comunícate con Confianza. La sospecha de desarrollo es correcta: no se sostiene.

Pares que llegaron desde el 7-oct (completos): CA `facebook/cpc` 204, `direct/organic` 40, `instagram creador_b` y
`instagram creador_a` con cinco medios; TI `facebook/cpc` 164, **sin UTM 27 ([%])**, `instagram` con tres medios,
`tiktok` y `youtube`; Confianza `ig/paid_social` 11 y `instagram creador_c` 6.

### 2.6 Lo que no cuadra entre documentos

| Dónde | Dice | Lo cierto |
|---|---|---|
| Handoff del 13-oct, paso 4 | el semáforo corre en "Vercel y Neon" | la base es Supabase (ADR 0047); Vercel está en Hobby: un cron al día |
| Handoff, paso 5, y el plan del vault (Fase 6) | "CRM (Dapta)" | el CRM es este repo; Dapta es un proveedor de formularios ([n]) |
| Handoff, paso 4 | "hay dos copias, confirmar cuál" | la viva es `retia-metrics-mani` (`Retia-Agencia/retia-metrics`); `retia-metrics` es del 6-sep, en el GitHub de operaciones |
| Plan del vault | "la agenda no es el mismo evento en todos los programas" | el 13-oct se encontró que sí: `conversions` → `offsite_conversion.fb_pixel_custom.invitee_meeting_scheduled` en todos |
| Tickets [n] y [n], respuesta del 29-sep | una cuenta por programa, en COP | §2.4 |
| ADR 0062 punto 2 | la llave es `utm_id` = id del anuncio | en CA llega el de la campaña y en TI no llega (§2.4); lo corrige el ADR 0087 |
| `analytics.md` PT-20, ticket 123 | la burbuja "sin UTM · según el comercial" | el origen declarado se retiró (ADR 0081) |
| Glosario del vault | estándar CPI [monto] / [monto] / [n] | lo que dijo Pauta el 29-sep: meta [monto], aceptable [n]; los umbrales se vuelven filas ([n]) |

---

## 3. Las decisiones del 14-oct

Desarrollo, en la sesión del audit. Cada una baja a su ADR; aquí va el resumen para leer el resto.

| # | Decisión | ADR |
|---|---|---|
| H-1 | **El Hub reemplaza al Dashboard y a Metas.** La tab se llama Hub y su primera pestaña, **Hoy**, es el reporte diario | 0086 |
| H-2 | **Periodo + "Comparar con", sin A ni B en pantalla.** "Comparar con": mismo punto del periodo anterior (por defecto), cohorte anterior al mismo día hábil, un rango que elijo, o no comparar. La regla del mismo día hábil del ADR 0067 no cambia | 0086 |
| H-3 | **El área sale de una regla y el detalle de pauta del árbol de Meta; los canales se definen solos.** Sin catálogo que mantener, con una vista que muestra cada UTM y cómo cuenta. Se captura el `ad_id` que ya mandan los anuncios | 0087 |
| H-4 | ~~**Las agendas del CRM mandan el costo por agenda.**~~ **Enmendada el 16-oct (ADR 0088):** el semáforo divide por las agendas de Meta y muestra las del CRM al lado; el costo por agenda del Hub, con las del CRM, sigue sin construir ([n]). La diferencia es un control. Definición en `metricas.md` §3.2 | 0088 |
| H-5 | **La TRM oficial de cada día del gasto, guardada, y la tasa usada siempre a la vista.** Cierra A12 | 0088 |
| H-6 | **El CRM calcula el semáforo y Juanito lo manda.** Juanito además es el reloj de la sincronización durante el día (Vercel Hobby solo deja un cron diario). Un endpoint de máquina, con secreto y sin datos personales | 0089 |
| H-7 | **Los planes de acción viven en el CRM.** Objeto Acción; un rojo del semáforo no se cierra sin una | 0090 |
| H-8 | **Las gráficas se hacen con una librería dentro del CRM.** La elige un ticket de exploración con criterios escritos; Claude Dashboards (8-oct) queda solo como referencia, porque vive fuera del CRM y se salta sus permisos. **Elegida el 14-oct: ECharts, siempre por una pieza propia** | 0091 |
| H-9 | **Foco: operación comercial y gasto de pauta.** Kapso (masivos y cola) después | · |
| H-10 | **Del reporte entran:** proyección y requeridos, origen del cierre y planes de acción | · |
| H-11 | **Una conexión de Meta (el portafolio de Retia) y N cuentas por programa, cada una con su moneda.** Enmienda la respuesta del 29-sep en el 119 | 0087 |
| H-12 | **El nombre "Hub"** se escribe así en la interfaz y entra al vocabulario (`overview.md` §11) | 0086 |
| H-13 | **No hay plantilla de UTM por programa.** Cada envío dice cómo leerse por su `utm_medium` (`cpc`: content = conjunto, term = anuncio; `paid_social`: content = anuncio, term = placement). En una misma cuenta conviven plantillas (Tactical tiene anuncios con cuatro), así que una plantilla declarada por programa mentiría. Lo que sí se ve es qué plantilla usa cada anuncio activo, leída de Meta ([n]) | 0087 |
| H-14 | **Los campos ocultos de Meta van en todo formulario** (`ad_id`, `adset_id`, `campaign_id` además de las seis UTM), desde el primer día en un programa nuevo; hecho el 14-oct en los tres Typeform | 0087 · `operations.md` §2.1 |
| H-15 | **La plantilla de Pauta deja de ser un bloqueo y pasa a ser orden.** A Pauta se le pregunta si la adopta en las campañas **nuevas** (HQ-8); lo viejo no se reescribe (ADR 0004) y queda en nivel campaña | 0087 |
| H-16 | **Dos reglas para todo el Hub** (desarrollo): nada escrito para el estado de hoy, y las métricas son consultas bien construidas y reutilizables. Contratos C-1 y C-2 (§8) | §8 · [n] |

---

## 4. Cómo funciona

### 4.1 El flujo

```mermaid
flowchart LR
  subgraph AFUERA["Afuera"]
    META["Meta Marketing API (v26.0)"]
    TRM["TRM oficial (datos.gov.co)"]
    FORM["Typeform · Dapta"]
    CALY["Calendly"]
  end
  subgraph CRM["CRM (Vercel + Supabase)"]
    SYNC["Sincronización de Meta (120, 245)"]
    TASA["Tasa del día (244)"]
    ARBOL[("Árbol, gasto y agendas según Meta")]
    ENVIOS[("Envíos, deals, llamadas, abonos")]
    REGLA["Regla del área y resolución del id (246, 247)"]
    DICC["Diccionario de métricas, docs/metricas.md (lib/queries)"]
    HUB["Hub: Hoy · Comercial · Dinero · Pauta · Origen"]
    SEMA["Semáforo (258)"]
    ACC[("Acciones (257)")]
    API["Endpoint de máquina (259)"]
  end
  JUAN["Juanito (VPS, cron + Baileys)"]
  WA["WhatsApp"]
  META --> SYNC --> ARBOL
  TRM --> TASA --> DICC
  FORM --> ENVIOS
  CALY --> ENVIOS
  ENVIOS --> REGLA --> DICC
  ARBOL --> REGLA
  ARBOL --> DICC
  DICC --> HUB
  DICC --> SEMA --> HUB
  SEMA --> ACC
  HUB --> ACC
  JUAN -- "7, 9, 11, 13, 15 h: sincroniza y lee" --> API
  API --> SYNC
  API --> SEMA
  JUAN --> WA
```

Un cron diario de Vercel cierra el día (re-lee los últimos 7 días, porque Meta ajusta hacia atrás). Durante el
día, el reloj es Juanito: llama al endpoint, que sincroniza el día en curso, guarda una foto del gasto y
devuelve el semáforo ya calculado. **Nadie más le pregunta a Meta**: una sola tubería y muchos consumidores.

### 4.2 Lo que se agrega a la base

`meta_conexiones` guarda **un solo** token activo (índice único parcial): el usuario del sistema de Retia es socio
de los portafolios de los clientes y lee todas sus cuentas, así que una cuenta no apunta a ninguna conexión (119,
enmienda del 14-oct).

```mermaid
erDiagram
  programs ||--o{ cuentas_publicitarias : "tiene N"
  cuentas_publicitarias ||--o{ pauta_objetos : "árbol"
  pauta_objetos ||--o{ pauta_objetos : "padre"
  pauta_objetos ||--o{ gasto_pauta : "por día"
  pauta_objetos ||--o{ fotos_pauta : "durante el día"
  pauta_sincronizaciones }o--|| meta_conexiones : "corrida"
  tasas_cambio }o..o{ gasto_pauta : "por fecha"
  cohorts ||--o{ objetivos : "metas y umbrales"
  programs ||--o{ acciones : "planes"
  users ||--o{ acciones : "dueño"

  meta_conexiones {
    text nombre
    text token_secreto
    bool activo
  }
  cuentas_publicitarias {
    text id_meta
    uuid program_id
    text moneda
    text zona_horaria
    bool activo
  }
  pauta_objetos {
    text id_meta
    text nivel
    text padre_id_meta
    text nombre
    text estado
    text objetivo
  }
  gasto_pauta {
    date fecha
    text anuncio_id_meta
    numeric monto
    text moneda
    int agendas_meta
    text origen
  }
  fotos_pauta {
    timestamptz tomada_en
    text campana_id_meta
    numeric gasto_acumulado
    int agendas_meta
  }
  pauta_sincronizaciones {
    timestamptz inicio
    text estado
    int filas
    text error
  }
  tasas_cambio {
    date fecha
    numeric cop_por_usd
    text fuente
  }
  objetivos {
    uuid cohort_id
    text metrica
    numeric meta
    numeric aceptable
    text moneda
  }
  acciones {
    text que
    uuid duenio
    text estado
    date fecha_limite
    text cifra
    text origen
  }
```

Lo que **no** se guarda: el área de un envío, el canal, los costos, el ROAS, el semáforo, la proyección y los
requeridos. Todo eso se calcula al leer (ADR 0024). `canales` deja de leerse (H-3) y se retira cuando su
migración lo permita; `ad_spend` (vacía) la reemplaza `gasto_pauta` (120).

---

## 5. El diccionario de métricas

**Se mudó a [`docs/metricas.md`](../metricas.md) el 15-oct**, con el linaje completo de cada cifra (tabla, filtros,
fecha, moneda, función y cómo verificarla). Ese es el único diccionario; aquí no se repite. Las tablas que vivían
aquí siguen en git (`git show cbdc31a:docs/hub.md`).

---

## 6. Las partes

Seis frentes. Cada uno es un desarrollo aparte, y la mayoría no depende de los otros. Los números de 244 en
adelante son nuevos; 119, 120, 122 a 125 se enmiendan (su texto dice qué cambió el 14-oct).

```mermaid
flowchart LR
  subgraph A["A · Datos de Meta y moneda"]
    T119[119 conexión y cuentas] --> T120[120 árbol, gasto y agendas Meta] --> T245[245 fotos del día]
    T244[244 TRM del día]
  end
  subgraph B["B · Atribución y la capa de hechos"]
    T246[246 regla del área y canal] --> T248[248 vista Origen]
    T246 --> T247[247 cualquier id de Meta resuelve]
    T246 --> T262[262 capa de hechos]
  end
  subgraph C["C · Costos de pauta"]
    T122[122 objetivos] --> T123[123 costos y ROAS] --> T249[249 Meta contra CRM]
    T123 --> T125[125 Pauta: el árbol]
    T123 --> T124[124 cumplimiento por área]
  end
  subgraph D["D · El Hub"]
    T250[250 Dashboard y Metas a Hub] --> T251[251 Comparar con]
    T250 --> T252[252 pestaña Hoy] --> T253[253 proyección y requeridos]
    T252 --> T254[254 origen del cierre]
  end
  subgraph E["E · Gráficas"]
    T255[255 elegir la librería] --> T256[256 migrar las gráficas]
  end
  subgraph F["F · Semáforo y acciones"]
    T257[257 acciones] --> T261[261 un rojo se cierra con una acción]
    T258[258 semáforo] --> T259[259 endpoint de máquina] --> T260[260 Juanito lo manda]
    T258 --> T261
  end
  T120 --> T247
  T120 --> T123
  T244 --> T123
  T262 --> T248
  T262 --> T123
  T262 --> T253
  T262 --> T254
  T262 --> T258
  T247 --> T123
  T245 --> T258
  T123 --> T258
  T122 --> T258
  T250 --> T248
  T252 --> T257
```

| Frente | Tickets | Qué queda al cerrarlo | Depende de |
|---|---|---|---|
| **A · Datos de Meta y moneda** | [n], [n], [n], [n] | el gasto, el árbol y las agendas según Meta entran solos; la TRM de cada día está guardada | nada (el token ya existe) |
| **B · Atribución y la capa de hechos** | [n], [n], [n], [n] | ningún canal se mantiene a mano; cada UTM dice cómo cuenta; el anuncio llega; toda métrica nueva es una agregación sobre un hecho (C-2) | [n] cerrado el 21-oct (los tres programas en N3) |
| **C · Costos de pauta** | [n], [n], [n], [n], [n] | CPL, costo por agenda, CAC y ROAS por programa, campaña, conjunto y anuncio, con el control contra Meta | A y B |
| **D · El Hub** | [n], [n], [n], [n], [n] | el Hub reemplaza Dashboard y Metas; Hoy es el reporte diario | nada (sale con lo que ya existe) |
| **E · Gráficas** | [n], [n] | una librería y un contrato de gráficas en `structure.md` §9 | nada |
| **F · Semáforo y acciones** | [n], [n], [n], [n], [n] | el semáforo llega por Juanito y cada rojo termina en una acción | [n] sale con D; [n] espera A y C |

**Orden sugerido.** El reparto en dos carriles (A y B, que toma cualquiera), con la cola de migraciones y los
archivos de cada uno, es la ola **O10** de `plan-reparto.md` §4:

1. **Ya, en paralelo:** D (250 → 252) y E (255) no esperan a nadie y son lo que Gerencia ve. A (119 → 120, 244)
   arranca al mismo tiempo, porque el gasto que no se sincroniza hoy se re-lee mañana, pero el control de H-4 se
   arma con semanas cerradas.
2. ✅ **Ops sin código, hecho el 14-oct:** los campos ocultos `ad_id`, `adset_id` y `campaign_id` en los tres
   Typeform (H-14). Un id que no se captura hoy no existe mañana.
3. Después: B (246 → 262 → 248), 251, 253, 254 y 257.
4. Con A y B: C (122, 123, 249).
5. Al final: F (258 → 259 → 260 → 261), 125, 124 y 256.

**Lo que se retira o se reemplaza** (ok de desarrollo, 14-oct):

| Ticket | Propuesta | Por qué |
|---|---|---|
| 067 ROAS por cohorte y captura de pauta | reemplazado por [n] (ROAS, con el atajo de cohorte) y [n] (gasto) | la captura manual era para cuando no había API; no se midió pauta fuera de Meta |
| 090 Rendimiento por área | reemplazado por [n] (por área), [n] (costos) y [n] + [n] (estados con acción) | su idea, "estados con acción, no una tabla", es exactamente F |
| 021 Snapshot en PDF | reemplazado por el 300 (23-oct, desarrollo) | vista imprimible guardada como PDF desde el navegador y una foto del reporte por día; Juanito lo manda después |

---

## 7. Lo que queda por decidir

Vive en `plan.md` §7, **letra E (Hub)**, la lista única. Aquí el índice:

| # | Qué | A quién |
|---|---|---|
| HQ-1 | 🟡 Los umbrales de costo por agenda por programa (meta y aceptable). **Provisionales en producción desde el 15-oct** para probar los mensajes (ComunicArte C3 [n]/105.000, Comunícate con Confianza C1 [n]/125.000, Tactical C3 [n]/90.000); Pauta los confirma después del daily y los cambia ella misma en el CRM | Pauta y Gerencia |
| HQ-2 | ✅ 15-oct: un solo grupo para todos los programas ("Alertas Paid Media - Retia", en el `.env` de Juanito, [n]); los rojos los atienden Gerencia y Pauta | Desarrollo |
| HQ-3 | ✅ 15-oct (gerencia): [n], [n], [n] y [n] h, y el resumen de cierre a las [n] h. Lo hace posible el 268; encendido en los tres programas el 15-oct | Desarrollo y Pauta |
| HQ-4 | ✅ 15-oct (operaciones), **enmendado 26-oct por el 314**: el costo usa solo campañas de agenda (sin clasificar cuenta como agenda); lanzamiento se muestra aparte y el mensaje conserva el gasto total del programa. Debe traer además el **presupuesto del día** (fijo todo el día), el gasto y las agendas hasta ese momento y el costo por agenda | Pauta |
| HQ-5 | PQ3: la ventana del ritmo y la conversión agenda → venta de los requeridos | Pauta y Gerencia |
| HQ-6 | ✅ 15-oct: tres programas en curso y todas sus cuentas mapeadas: Tactical = la de creador D, Comunícate con Confianza = la de creador C (Power Talk), ComunicArte = las de creador A y creador B (COP y USD). `Cuenta publicitaria restringida de creador A` está restringida y no entra (desarrollo) | Pauta |
| HQ-7 | Las dos propuestas de `docs/metricas.md` §3.4: CAC en las dos monedas y los tres grupos del origen del cierre | Desarrollo |
| HQ-8 | ¿Adoptan la plantilla del 29-sep en las campañas **nuevas** de TI y CA? ¿Editar los `url_tags` de un anuncio activo lo manda a revisión o reinicia su aprendizaje? (si sí, los activos no se tocan) | Pauta |
| HQ-9 | El **presupuesto del día** en el mensaje (pedido de operaciones): ¿la suma de los presupuestos diarios activos en Meta a primera hora, o un número que fija Pauta? ¿por programa? | Pauta |
| HQ-10 | El color de cada hora: contra el día hábil anterior a la misma hora (hoy, como 30X) o contra la meta (`docs/metricas.md` §3.3) | Pauta |
| HQ-11 | ¿Mensaje los fines de semana? (hoy, lunes a viernes; 30X sí manda: el análisis de su semáforo trae un sábado) | Pauta y Gerencia |
| HQ-12 | Los correos de Pauta para crearles usuario Paid Trafficker y la sesión para mostrarles dónde se ajustan los umbrales | Pauta |

---

## 8. Las reglas del Hub (contratos)

Dos reglas de desarrollo (14-oct) que cumple todo ticket del Hub. Viven también en la tabla de Contratos de `AGENTS.md`.

**C-1 · Nada escrito para el estado de hoy.** El Hub sirve igual con más programas, más cuentas, campañas que se
crean y se apagan, closers que llegan y cohortes nuevas, sin tocar código:

- Programas, cohortes, cuentas publicitarias, campañas, conjuntos, anuncios, closers, umbrales y objetivos son **datos**
  (filas, o el árbol que llega de Meta), nunca literales (ADR 0012). Ningún slug, nombre de campaña, id de cuenta ni
  valor de umbral en `lib/`, `app/` ni `components/`.
- Lo que **sí** es código, porque el código decide con ello, es un **tipo**: las métricas, las dimensiones, la lista de
  medios pagos, los niveles de la traza.
- Toda vista de métricas se puede **filtrar y ordenar** por sus dimensiones y columnas, y sus listas se paginan en el
  servidor.
- Un programa nuevo aparece en el Hub con sus cifras el día que tiene su primera fila; si le falta algo (cuenta,
  objetivos, cohorte), el Hub lo dice en vez de mostrar cero.

**C-2 · Las métricas son consultas bien construidas y reutilizables** (262). Cada métrica es una agregación sobre un
**hecho** (envío, agenda, cita, venta, abono, gasto) de `lib/queries/`, escrito como builder tipado de drizzle, que
agrupa, filtra, ordena y pagina en SQL por las dimensiones permitidas; la lista detrás de la cifra es la misma consulta
sin agregar (ADR 0067). Una métrica nueva agrega un hecho o una dimensión a la capa, nunca una consulta suelta. Los
índices se justifican con `EXPLAIN` a 10 veces el volumen de hoy. Vistas de Postgres o agregados precalculados, solo
si una medición lo pide.
