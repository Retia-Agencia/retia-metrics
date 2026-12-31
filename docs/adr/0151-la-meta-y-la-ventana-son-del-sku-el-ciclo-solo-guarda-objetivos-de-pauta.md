# 0151: La meta, la ventana y el inicio de clases son del SKU; el ciclo solo guarda los objetivos de pauta

- **Estado:** aceptado, 8-dic-2026 (desarrollo, grill del ticket 525). Se construye por fases en el ticket 525.
- **Enmendado por:** ADR 0159 (16-dic-2026): el avance de la meta del punto 4 cuenta cada línea vendida con cupo, no cada deal.
- **Enmienda:** ADR 0139 punto 3 (el ciclo guardaba ventana, meta de cupos, meta de leads por día e inicio de clases) y
  su fila «Ventana y meta en cada SKU» de Descartado; ADR 0140 punto 7 (la ventana se quedaba en el ciclo); ADR 0123
  punto 1 (no solape entre cohortes del programa) y su meta de leads por cohorte; restricción `meta-de-cohorte`.
- **Confirma:** ADR 0140 puntos 2 a 6 y ADR 0147 (la pertenencia del deal sale de sus líneas, con `dealEnCiclo`),
  ADR 0012 (catálogo por el molde), ADR 0023 (la meta no se reparte entre closers).

## Contexto

Desarrollo, 8-dic: «hay que sacar cohortes por completo del CRM; cada SKU trae la cohorte a la que pertenece; la cohorte no es
un objeto individual». La pertenencia ya salía de los SKUs (ADR 0140, 0147), pero el ciclo seguía guardando lo que el
negocio quiere fijar por producto: la ventana de ventas, la meta de cupos y el inicio de clases. Virtual C4 y Presencial
C4 pueden cerrar ventas, arrancar clases y perseguir metas distintas.

Medido el 8-dic en producción: 13 SKUs en 9 ciclos; solo Comunicarte C3 tiene dos (Programa virtual con cupo y 1:1 con
creador B sin cupo) y comparten la meta de 50. Ninguna ventana se cruza. Hotmart: 0 compras y 0 enlaces de pago.

## Decisión

1. **Cada SKU declara su ventana de ventas (inicio y cierre), su inicio de clases y, si cuenta como cupo, su meta de
   cupos.** Un SKU que cuenta como cupo exige ventana y meta al crearse o editarse; un SKU sin cupo (el 1:1) no lleva
   meta y su ventana es opcional (sin ventana se vende mientras esté activo). La fecha límite de pago de un deal sale del
   inicio de clases de su SKU; con varios, el más temprano.
2. **Los periodos de dos ciclos distintos de un programa no se cruzan; los SKUs de un mismo ciclo venden cuando
   quieran.** El ciclo es el número N del SKU: mismo programa y mismo N son el mismo ciclo. Su **periodo** va del primer
   inicio al último cierre de ventas de sus SKUs (cualquier estado). No basta con que ningún SKU de C4 se cruce con uno
   de C5: si C4 vende del 1 al 10 y del 20 al 30 y C5 del 12 al 18, el periodo de C4 contiene a C5 y su pauta se
   contaría dos veces (corrección del 8-dic, revisión de la fase 2). El periodo se guarda derivado en la fila del ciclo
   (`cohorts.fecha_inicio_ventas` / `fecha_cierre_ventas`), lo escribe una sola función en la misma transacción que
   cualquier cambio de SKU, nadie lo edita a mano, y la `EXCLUDE` del ADR 0123 sigue sobre él: la garantía vive en la
   base. El ADR 0123 cambia de sentido (de ventana declarada del ciclo a periodo derivado de sus SKUs), no de regla.
3. **«¿Qué ciclo vende hoy?»** (Hub, Juanito, semáforo, alertas) es el ciclo cuyo periodo contiene hoy, aunque ese día
   caiga entre las ventanas de dos de sus SKUs. Por el punto 2 hay uno o ninguno. Sin ninguno, la cifra lo dice como hoy
   («sin ciclo vendiendo»).
4. **La meta del programa es la suma de las metas de cupos de los SKUs con cupo del ciclo que vende.** Son cupos del
   mismo programa: magnitud compatible. El Hub muestra el avance de cada SKU y ese total; el ritmo y la proyección de
   cada SKU usan su propia ventana. La meta sigue sin repartirse entre closers.
5. **La meta de leads por día es del programa**, una sola, editable en la pestaña Programa. Un lead entra al programa
   antes de tener SKU; repartirla sería inventar.
6. **El ciclo C<N> se queda como fila de la base, sin pantalla propia, y guarda solo los objetivos de pauta**
   (`objetivos`: agendas, inversión, costos, ROAS, por área) **y sus notas.** Su periodo es del primer inicio al último
   cierre de ventas de sus SKUs. Por el punto 2 ningún día de pauta cae en dos ciclos, así que la inversión nunca se
   cuenta dos veces. El objetivo `cupos` sale de `objetivos`: ya es la meta del SKU.
7. **Una compra de pasarela va al SKU de su enlace de pago**, sin mirar fechas. Un enlace sin SKU deja la compra en
   revisión (hoy hay 0 enlaces y 0 compras, así que no hay datos que migrar).
8. **Migración de datos:** la ventana y el inicio de clases de cada ciclo se copian a todos sus SKUs; la meta de cupos,
   solo a los SKUs con cupo (Comunicarte C3: 50 a Programa virtual, nada al 1:1); la meta de leads por día de la cohorte
   que vende hoy pasa al programa. Los ciclos cerrados sin inicio de ventas (C1) quedan así: la obligatoriedad del punto
   1 aplica al escribir, no se inventa historia.
9. **`deals.cohort_id` sigue derivado** (ADR 0139 punto 7). Toda pregunta de pertenencia a un ciclo pasa por
   `dealEnCiclo`/`dealIdEnCiclos`; las lecturas directas que filtran por pertenencia se migran primero.

## Descartado

| Alternativa | Por qué no |
|---|---|
| Una meta y una ventana por ciclo (ADR 0139) | Desarrollo, 8-dic: cada SKU fija su propia meta y ventana |
| No cruce SKU contra SKU (`EXCLUDE` en `skus`) | Deja pasar ciclos intercalados (C4 del 1 al 10 y del 20 al 30, C5 del 12 al 18): el periodo de C4 contiene a C5 |
| Sin ninguna regla de solape | Desarrollo la propuso; se descartó al ver que los objetivos de pauta del ciclo contarían dos veces la inversión de los días en que C4 y C5 venden a la vez |
| No solape por programa (ADR 0123 tal cual) | Impide que Virtual C4 y Presencial C4 vendan a la vez |
| Inversión de días cruzados al ciclo más nuevo, o «—» | Más reglas que explicar; prohibir el cruce al crear es más simple y no miente |
| Objetivos de pauta por mes del programa | Desarrollo prefiere el ciclo; con el punto 2 el ciclo es exacto |
| Objetivos de pauta en cada SKU | La inversión es del programa: dos SKUs que venden a la vez la contarían dos veces |
| Meta de leads por SKU | Un lead no tiene SKU al entrar; sería un reparto inventado |
| Solo SKUs con cupo, sin total del programa | Gerencia necesita «¿vamos a llegar?» del programa; la suma de cupos del mismo programa es compatible |

## Consecuencias

- Restricción `meta-de-cohorte` reescrita: la meta de cupos es del SKU, no se reparte entre closers, y el total del
  programa es la suma de los SKUs con cupo del ciclo que vende.
- El popup Nuevo SKU pide ventana, inicio de clases y, con cupo, meta. Ya no pide ventana y metas «del ciclo» cuando N es
  nuevo. La pestaña Objetivos edita solo objetivos de pauta por ciclo.
- Plan por fases en `docs/_archivo/tasks/525-la-cohorte-deja-de-ser-objeto.md`; las columnas viejas de `cohorts` se borran en dos
  tiempos.

## Precisiones de la implementación (8-dic, orquestador del ticket 525)

Decisiones tomadas al construir, dentro de lo que desarrollo decidió arriba; ninguna cambia un punto:

- **Punto 5.** La meta de leads del programa puede faltar (migración 0175): un programa pausado no persigue leads y la
  pantalla dice «—», nunca 0. Vale para todo periodo, también el pasado y los días sin ciclo vendiendo: «Hoy» y «La
  semana» del Hub la leen del programa, no de la cohorte activa (#227).
- **Punto 4.** El desglose por SKU solo se muestra con 2 o más SKUs con cupo en el ciclo; con uno repetiría el total.
  Llevamos y su ritmo cuentan solo las ventas que ocupan un cupo (un 1:1 no acelera la proyección), y la lista de cada
  cifra cuenta exactamente lo mismo. Una venta con dos SKUs con cupo del ciclo ocupa uno en cada SKU y uno en el total:
  los Llevamos del desglose pueden sumar más que el total; las metas siempre cuadran. Filtrar por SKU y ciclo exige una
  misma línea del deal con ese SKU en ese ciclo. **[Reemplazado en parte por el ADR 0159:** cada línea es un cupo, así que
  los Llevamos de los SKUs suman el total.**]**
- **Punto 6.** `cohorts.meta_cupos`, `fecha_inicio_clases` y `meta_leads_dia` se borraron (0176). El periodo
  (`fecha_inicio_ventas`, `fecha_cierre_ventas`) se queda en `cohorts`, derivado por `sincronizarCiclo`, porque lo
  protege la `EXCLUDE` del punto 2. Un ciclo nace solo con su primer SKU (`crearCohorte` retirado).
- **Punto 7.** Un enlace conserva o quita un SKU inactivo que ya tenía, pero no se le asigna uno inactivo nuevo: inactivo
  significa que ya no se vende.
- **Punto 9.** `dealEnCiclo` conserva el OR por `deals.cohort_id` del deal sin líneas vigentes: quitar o anular su última
  línea lo deja así, y sin el OR saldría de todo filtro de ciclo mientras su tarjeta dice su ciclo.
- **Fecha límite de pago.** Toda mutación de las líneas de un deal reajusta la fecha pactada al inicio de clases más
  temprano de sus SKUs (nunca la sube), en la misma transacción.
