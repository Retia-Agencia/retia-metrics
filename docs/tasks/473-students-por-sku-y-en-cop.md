---
status: done  # 8-dic (noche): los cinco tests del Done ya tenían dueño en main; recorrido de reemplazo y TRM hechos
---

# 473 — Students por SKU, en USD y COP, con lo pagado de cada SKU

## Objetivo

Que ninguna pantalla de operación le pida al usuario pensar en "la cohorte activa": Students filtra por los SKUs que
existen en el programa (Nombre del SKU, SKU, Ciclo), sin filtro por defecto, y la vista del programa deja de mostrar
la tarjeta "Cohorte activa". Y que cualquier persona que abra Students (gerencia, closer, customer success) vea en una
sola mirada, en USD y en COP, qué SKUs tiene cada estudiante y cuánto ha pagado de cada uno, con cada comprobante
atribuido a su SKU.

## Lo decidido (Mani, 1-dic)

- **La ventana y la cohorte activa se quedan por dentro.** El Hub, «¿Vamos a llegar?», proyección, ritmo, semáforo,
  alertas, Juanito y la cartera siguen leyendo `cohorteActiva` por fechas (ADR 0139 punto 3, ADR 0140 punto 7). Este
  ticket **no** toca `lib/queries/cohortes.ts`, `lib/cohortes/estado.ts`, ni el popup de SKU. Solo quita la activa de
  las pantallas donde sobra (Mani: "dejemos eso ya cableado si está sirviendo").
- **COP = USD × TRM, y por defecto TODO a la TRM de hoy** (Mani, 1-dic): la publicación vigente hoy en Bogotá al
  abrir la pantalla, para cada cifra en COP (totales, valor vendido, descuento, pagado, saldo y cada abono). Un
  interruptor opcional, **"TRM del día del pago"**, apagado por defecto, cambia la tasa de lo que tiene fecha propia:
  cada abono (y por tanto Pagado y Recaudado) a la TRM del día en que se pagó, y Valor vendido y Descuento de cada SKU
  a la TRM del día de su venta (el día de su primer abono vigente, ADR 0136). El **saldo y Por cobrar siguen a la TRM
  de hoy** porque una deuda pendiente no tiene día de pago; el rótulo lo dice. Cada cifra convertida dice la tasa que
  usó (ADR 0088 punto 5, restricción `moneda-visible`).

## Por qué (medido el 1-dic, producción, solo lectura)

- Students abre filtrado por la activa (`app/(app)/p/[programa]/students/page.tsx:96`,
  `lib/queries/estudiantes.ts:125-128`) y filtra por `deals.cohort_id` (`lib/queries/estudiantes.ts:61`), no por el SKU
  de la línea pagada. Las opciones salen de `listarCohortes` (`lib/students/cargar-datos.ts:11`): un SKU nuevo sin
  ventas no aparece como opción. En Tactical hay 1 estudiante cuya cohorte del deal no es el ciclo de su línea.
- La vista del programa muestra la tarjeta "Cohorte activa" (`app/(app)/p/[programa]/programa/page.tsx:330-336`).
- El detalle de pagos se abre por línea pero mezcla datos del deal: el **descuento** es del deal entero
  (`components/deals/pagos-de-student.tsx:53`, `descuentosDeDeals` en `lib/queries/saldo.ts:86`), igual que acuerdo y
  fecha límite. Con dos SKUs, el descuento que se ve en el detalle del 1:1 sería el de todo el deal.
- Los abonos no dicen de qué SKU son: el único rótulo es la insignia "Adicional" de `abonos.concepto`
  (`pagos-de-student.tsx:77`), el texto que el 460 iba a retirar.
- El detalle solo lista líneas **vendidas** (`lib/queries/pagos-de-students.ts`, filtro `linea.vendida`): una línea
  propuesta (1 en Students hoy) no se ve.
- Todos los abonos están en USD (167; 156 vigentes). La TRM de hoy existe (3.495,77, 1-dic). **8 abonos** (del 16 al
  30-sep) son anteriores a la primera TRM guardada (1-oct): sin relleno, su COP del día sale "sin TRM".
- Ejemplo de por qué importa la TRM del pago: un abono de USD 900 del 27-nov vale COP 3.267.801 a su TRM (3.630,89) y
  COP 3.146.193 a la de hoy (3.495,77). Diferencia: COP 121.608.

## Alcance

### Parte 1 — La cohorte activa sale de las pantallas (Programa y Students)

1. **Vista del programa:** sale la tarjeta "Cohorte activa" (`programa/page.tsx:330-336`). Quedan "Estancado tras" y
   "Pago rápido". Borrar solo la lectura de `activa` si queda huérfana; Objetivos de la cohorte no se toca.
2. **Opciones de SKU, una sola lectura.** `opcionesDeSkuYCiclo` (`lib/queries/kanban.ts:904`, privada) se mueve a un
   módulo de dominio (`lib/skus/opciones.ts` o equivalente) y la usan Deals y Students (restricción `definicion-unica`).
   Las opciones salen del **catálogo de SKUs del programa**, no de los deals: un SKU sin ventas aparece y, al elegirlo,
   la lista queda vacía con "Nadie ha pagado <nombre del SKU> todavía."
3. **Filtros de Students:** Nombre del SKU (`nombre_sku`, por `skus.slug`), SKU (`sku`, por id) y Ciclo (`ciclo`), con
   las mismas etiquetas que Deals (`components/deals/filtro-kanban.tsx:121-139`). **Sin filtro por defecto**: abre con
   todos los estudiantes del programa, agrupados por nombre de SKU como hoy. Sale el filtro Cohorte y su `porDefecto`.
4. **El filtro mira las líneas, no el deal.** Un estudiante aparece si tiene una línea vigente del SKU o ciclo elegido;
   con filtro, solo se pintan las líneas que casan (un estudiante con Virtual C4 y 1:1 C3, filtrado por C3, muestra
   solo su 1:1). `estudiantesDe` deja de filtrar por `deals.cohort_id`.
5. **Enlaces viejos:** el filtro Ciclo usa el parámetro `cohorte`, igual que Deals (`components/deals/filtro-kanban.tsx:121-127`),
   así que `?cohorte=<id>` sigue filtrando por ese ciclo; `?cohorte=todas` = sin filtro.
6. **Rótulos:** el título de la tarjeta dice el filtro ("Todos los students", "Programa virtual · C4"); la columna
   Cohorte pasa a **Ciclo** y lee el ciclo del SKU de la línea, no `deals.cohort_id`. El vacío "Créalas en Ajustes →
   Programas y cohortes" (pantalla que salió en el 459) pasa a "Este programa no tiene SKUs. Gerencia los crea en
   Programa → Ventas."
7. Docstring de la página (ticket 099: "por defecto se ve la activa") al día.

### Parte 2 — Dinero: USD y COP, y lo pagado de cada SKU

1. **TRM en una función de dominio** (`lib/trm/consultar.ts`): `trmDeHoy(db)` = la publicación vigente hoy en Bogotá
   (`hoyEnBogota`); si no hay, la última publicada con su fecha ("TRM 3.495,77, publicada el 28-nov"); si no hay
   ninguna, nulo. Las TRM de los abonos salen de **una** llamada a `tasasDelRango(min fecha, max fecha)`.
2. **Relleno de las fechas sin TRM:** `leerTrm` (`lib/trm/registrar.ts:34-43`) baja su relleno hasta la primera fecha
   de abono, como ya hace con el primer gasto. Sin script aparte: el cron de pauta lo hace en su próxima corrida, por el
   único escritor (`registrarTasa`).
3. **Selector "Ver en: USD · COP"** en la barra de Students (parámetro `moneda=cop`, servidor). En COP: columna Saldo
   y pie (Recaudado, Por cobrar) en COP, y debajo del pie una línea fija: "COP a TRM 3.495,77 vigente hoy, 1-dic-2026
   (Superintendencia Financiera)". En USD, todo como hoy. La moneda va siempre al lado del número.
   Con COP elegido aparece el interruptor **"TRM del día del pago"** (parámetro `trm=pago`, servidor, apagado por
   defecto). Prendido: Recaudado del pie suma cada abono a su TRM y el rótulo pasa a "Recaudado a la TRM de cada pago;
   Por cobrar a TRM 3.495,77 de hoy". La URL conserva el estado (se puede compartir con contabilidad).
4. **Detalle de pagos por estudiante, atribuido por SKU** (`components/deals/pagos-de-student.tsx`,
   `lib/queries/pagos-de-students.ts`). Al abrirlo desde cualquier línea muestra **todo el estudiante**, con la línea
   abierta resaltada:
   - **Bloque por SKU** (nombre + código, p. ej. "Programa virtual · tactical_investor_programa_virtual_c4"): precio de
     lista, valor vendido, descuento **de esa línea** (`precio_lista_usd − valor_vendido_usd` de la línea), abonado,
     saldo, estado (vendida / propuesta sin abonos / anulada). En USD y COP (TRM de hoy).
   - **Total del estudiante:** suma de los SKUs (misma moneda; nada de sumar USD con COP).
   - Las cifras del detalle siguen el mismo selector e interruptor de la barra (USD; COP a hoy; COP a la TRM del pago).
   - **Abonos agrupados bajo su SKU**: monto USD, fecha, su COP con la tasa usada ("COP 3.146.193 a TRM 3.495,77 de
     hoy" o, con el interruptor, "COP 3.267.801 a TRM 3.630,89 del 27-nov"), plataforma,
     enlace, registrado por, nota y **Ver comprobante** con el SKU al lado ("Comprobante · Programa virtual C4").
     Anulados tachados con motivo, como hoy. La insignia "Adicional" sale: el SKU ya dice qué se pagó.
   - **Acuerdo de pago y fecha límite** en un bloque aparte rotulado "Del deal", porque no son de un SKU.
   - Una línea **propuesta** aparece como "Propuesto · sin abonos" y no suma a Valor vendido ni a Abonado
     (D7 del 376, restricción `caja-y-ventas-separadas`).
5. Un abono en COP (la pasarela lo admite, `lib/deals/venta-de-la-pasarela.ts:31`; hoy hay cero) se muestra en su
   moneda; el saldo sigue diciendo "moneda distinta" como hoy (`lib/queries/saldo.ts:131-134`). No se convierte para
   cuadrar.

### Quién ve qué (sin cambios de permisos)

Students lo abren `gerente`, `closer`, `customer_success` y `developer` (acceso total) por
`ROLES_QUE_VEN_STUDENTS` (`lib/auth/roles.ts:24`). `paid_trafficker` y `media` no entran. El detalle de pagos, el
selector USD/COP y los comprobantes son los mismos para los tres roles. Lo que cambia por rol ya existe y no se toca:
quién abre la ficha del deal (`trabajaLeads` o `esAdministrador`; el customer success abre la vista básica del lead) y
quién marca onboarding (`puedeMarcarOnboarding`: dueño o admin; customer success con membresía activa). El comprobante
lo sirve `app/(app)/p/[programa]/archivos/[id]/route.ts`, que ya admite los tres roles.

## Fuera de este ticket (anotado, no se hace aquí)

- Calls (`calls/page.tsx:99`) y el Hub (`components/hub/filtros-del-hub.tsx:73-80`) siguen con el filtro Cohorte y el
  rótulo "(activa)": el Hub depende de la activa para «¿Vamos a llegar?» (decisión de hoy). Si molestan, ticket aparte.
- El paso "Cohorte activa" del recorrido de configuración (`lib/programas/configuracion.ts:76-81`) sigue: mide algo
  que sí se usa por dentro.
- No existe un rol "contador". Si los contadores van a entrar al CRM, es un rol nuevo de solo lectura (ticket aparte).
- Exportar Students a CSV/Excel con USD y COP (útil para contabilidad; nadie lo pidió todavía).

## Restricciones que toca

`moneda-visible` (toda cifra con su moneda y la tasa que usó), `definicion-unica` (opciones de SKU compartidas con
Deals; el COP de un abono usa `tasasDelRango`, la misma que pauta), `caja-y-ventas-separadas` (propuesta no suma),
`registros-anulados` (líneas y abonos con `vigente`; anulados se muestran tachados, no suman), `fechas-de-bogota`
(`hoyEnBogota` para "hoy", nunca `new Date()`), `centinelas` (sin TRM = "sin TRM", nunca 0), `programa-como-frontera`
(opciones y filtros dentro del programa), `ids-opacos` (filtros por id o slug de SKU), `dato-en-su-objeto` (la activa
sale de la vista del programa; el descuento va en la línea).

## Done

- [x] Test: Students sin parámetros no filtra por ciclo y lista estudiantes de todos los ciclos; `?cohorte=<id>` viejo
      sigue filtrando por ese ciclo. (8-dic, ya tiene dueño: `tests/students.test.ts:77`, «la lista de una cohorte…»:
      `studentsDelPrograma(…, {})` trae también el deal de C1 y `resolverFiltroStudents` da ciclo nulo sin parámetro, C1
      con `cohorte=<id>` y nulo con `cohorte=todas`.)
- [x] Test: un SKU activo sin ventas aparece como opción y, elegido, deja la lista vacía (no error, no "todas").
      (8-dic, ya tiene dueño: `tests/students-agrupado-por-sku.test.ts:100`, «el catálogo ofrece un SKU activo sin ventas».)
- [x] Test: estudiante con Virtual C4 y 1:1 C3 → filtrado por ciclo C3 muestra solo la línea del 1:1; el filtro lee
      el ciclo de la línea aunque `deals.cohort_id` diga otro. (8-dic, ya tiene dueño, en espejo:
      `tests/students-agrupado-por-sku.test.ts:106`: deal con `cohort_id` C3, Virtual C3 y 1:1 C4; filtrado por C4 el
      deal aparece y solo casa la línea del 1:1.)
- [x] Test: el detalle de un deal con dos líneas da descuento, abonado y saldo por línea, y el total es su suma; la
      propuesta no suma. (8-dic, dos dueños sin solape: `tests/pagos-de-students.test.ts:210` por línea (lista, descuento,
      abonado, saldo, día de venta y la propuesta sin sumar) y `tests/students-moneda.test.ts:22` para el Total del
      estudiante (`totalesMonetariosDeStudents` deja fuera la propuesta). No se agregó un caso de «dos vendidas suman»:
      el total es un `map` + suma sobre todas las vendidas y ningún bug plausible lo rompe sin romper el caso existente.)
- [x] Test: en COP sin interruptor, todo usa la TRM de hoy; con `trm=pago`, cada abono usa la de su fecha, el valor
      vendido la del día de su primer abono y el saldo sigue en la de hoy; sin TRM → "sin TRM", nunca 0. (8-dic, ya
      tiene dueño: `tests/students-moneda.test.ts`, sus tres casos (hoy, del pago con saldo a hoy, sin TRM → nulo y abono
      COP nativo); el día de venta = primer abono lo fija `tests/pagos-de-students.test.ts:210` (`diaDeVenta`). El texto
      «COP sin TRM» es copy de `components/deals/pagos-de-student.tsx` y no se afirma: el contrato es el nulo.)
- [x] La tarjeta "Cohorte activa" no aparece en la vista del programa; `git grep "Cohorte activa" -- app/(app)/p/[programa]/programa app/(app)/p/[programa]/students` vacío. (8-dic: `grep -rn "Cohorte activa"` en `programa/` y `students/` no devuelve nada en main `be4c9077`.)
- [x] Recorrido en producción con los tres roles (gerente, closer, customer success): filtros, USD/COP, detalle con
      (8-dic, solo developer: Students de Comunicarte en producción con 75 estudiantes, USD/COP y «Del día del pago» con la nota de TRM al pie; faltan closer y customer success con sus cuentas.)
      comprobante atribuido.
      (8-dic, reemplazo decidido por Mani porque no tiene cuentas ajenas: recorrido local con gerente, closer y customer success. Las 10 combinaciones de filtros dan 200 con conteos y totales iguales entre roles; «N abonos» abre el detalle con plataforma, «Registrado por», enlace al comprobante y el abono anulado aparte, sin sumar.)
- [x] Los 8 abonos de septiembre tienen TRM del día después de la siguiente corrida del cron de pauta. (8-dic, auditoría, lectura de producción: `tasas_cambio` ya empieza el 27-ago (`min(vigente_desde)`) y los 188 abonos vigentes caen dentro de una TRM vigente, 0 sin TRM. La nota anterior del 8-dic, que decía 2 sin TRM, quedó superada.)
