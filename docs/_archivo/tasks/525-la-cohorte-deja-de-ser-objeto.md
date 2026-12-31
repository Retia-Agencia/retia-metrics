---
id: 525
etapa: sku
serves: "ADR 0151 (meta, ventana e inicio de clases por SKU) · enmienda 0139, 0140 punto 7 y 0123 · 376"
depends: [376]
status: done  # 8-dic: fases 1 a 5 en main (#222 a #228); 0174, 0175 y 0176 aplicadas en producción
---

# 525 · La cohorte deja de ser un objeto del CRM; todo se busca y filtra por SKU

## Pedido de desarrollo (8-dic)
«Hay que sacar cohortes por completo del CRM; eso lo reemplazan los SKUs, pues cada uno trae la cohorte a la que
pertenece, entonces se filtra y se busca desde la info de los SKUs (la cohorte no es un objeto individual).»
Pidió hablarlo antes de decidir el alcance. Hasta entonces la ventana del ciclo no entra al MCP (386 C2 salió sin ella).

## Lo medido (8-dic, `main` f31069e4)
- 256 archivos y 3.078 líneas de `app`, `components`, `lib` y `scripts` mencionan «cohort» (`grep -rli cohort`).
- `skus.cohort_id` y `deals.cohort_id` tienen FK compuesta a `cohorts` (`lib/db/schema.ts:433`, `:922`, `:1046`).
- La ventana de ventas, la meta de cupos y la meta de leads del día viven en `cohorts` y se editan en la pestaña
  Objetivos (`app/(app)/p/[programa]/programa/objetivos-de-la-cohorte.tsx:316`); alimentan «¿Vamos a llegar?»,
  proyección, ritmo, semáforo, alertas y Juanito (ADR 0140 punto 7).
- Objetivos y umbrales cuelgan de la cohorte; AGENTS.md lo fija como restricción no negociable
  («La meta pertenece a la cohorte», `docs/agents/restricciones.md#meta-de-cohorte`).
- Código sin pantalla que ya sobra: `editarCohorteAccion` y `reactivarProgramaAccion`
  (`app/(app)/p/[programa]/programa/acciones-programa.ts:270`, `:168`), solo referenciados por `lib/mcp/cobertura.ts`.

## Preguntas para la conversación
1. ¿«Sacar» es de la vista (ninguna pantalla, filtro ni herramienta muestra la cohorte como objeto; el ciclo se lee
   como dato del SKU y la tabla sigue debajo) o también de la base (la ventana, las metas, los objetivos y los
   umbrales se mudan al SKU)?
2. Si se muda a la base: ¿de quién es la meta cuando un ciclo tiene dos SKUs con cupo (Virtual C4 y Presencial C4)?
   Hoy la meta es una por ciclo; por SKU se partiría.
3. ¿Qué responde «¿qué ciclo vende hoy?» (Hub, Juanito, semáforo) sin una ventana por ciclo?
4. ¿La regla «la meta pertenece a la cohorte» se reescribe como «la meta pertenece al ciclo del SKU»?

## Decisión (8-dic, grill con desarrollo): ADR 0151
Respuestas a las preguntas de arriba: (1) de la vista y de la base; (2) la meta es de cada SKU con cupo y el programa suma;
(3) el ciclo con algún SKU vendiendo hoy, único porque dos ciclos distintos no comparten días de venta; (4) la regla queda
«la meta de cupos pertenece al SKU». Leads por día al programa; objetivos de pauta en el ciclo; inicio de clases por SKU;
pasarela por el SKU del enlace (Hotmart: 0 compras y 0 enlaces en producción el 8-dic).

## Fases (cada una un PR; la base cambia solo en 2 y 5)
1. **Pertenencia por SKU, sin tocar la base.** Clasificar las 36 lecturas directas de `deals.cohort_id` (20 archivos:
   `kanban`, `metas`, `estudiantes`, `cartera`, `embudo-etapas`, `hechos/venta`, `hechos/abono`, `dashboard`, `escalera`,
   `llamadas`, `proyeccion-roas`, `deals-para-csv`, `busqueda-global`, `proxima-cohorte`, `avisos-cs/pendientes`,
   `ingesta/regla-de-deals`, `calendly/*`, `deals/estado-para-accion`). Las que filtran «¿está en este ciclo?» pasan a
   `dealEnCiclo`/`dealIdEnCiclos`; las que solo muestran el derivado se quedan. Guardián que falle si una consulta nueva
   filtra por `deals.cohort_id`.
2. **Columnas nuevas y copia de datos.** `skus`: `fecha_inicio_ventas`, `fecha_cierre_ventas`, `fecha_inicio_clases`,
   `meta_cupos` (con cupo: ventana y meta obligatorias al escribir). `programs.meta_leads_dia`. `EXCLUDE` entre SKUs del
   programa de ciclo distinto con rangos que se tocan. Backfill del ADR 0151 punto 8. Lecturas del Hub, proyección, ritmo,
   semáforo, alertas, Juanito y fecha límite pasan a las columnas del SKU / programa.
3. **Pasarela por SKU del enlace** (`enlaces_pago.sku_id`). Diferida hasta que se configure el primer enlace de Hotmart.
4. **Pantallas.** Popup Nuevo/Editar SKU con ventana, inicio de clases y meta; pestaña Objetivos solo con objetivos de
   pauta por ciclo; meta de leads por día en Programa; MCP (`editar_programa`, objetivos) al día.
5. **Borrar en dos tiempos** `cohorts.fecha_inicio_ventas`, `fecha_cierre_ventas`, `fecha_inicio_clases`, `meta_cupos`,
   `meta_leads_dia`, la `EXCLUDE` vieja y el objetivo `cupos`, tras el deploy vivo de 2 y 4.

## Fase 1: clasificación de las lecturas de `deals.cohort_id` (8-dic, sobre `main` 961c7342)
(a) muestra la cohorte: se queda. (b) filtra o agrupa por cohorte: pasa a la pertenencia por SKU. (c) operativa: se decide.

| Archivo:línea (main) | Clase | Acción y por qué |
|---|---|---|
| `lib/avisos-cs/pendientes.ts:78` | a | Join para el código de cohorte del aviso de CS. Se queda. |
| `lib/ingesta/regla-de-deals.ts:316` | c | Copia la cohorte del deal a `calls.cohort_id` como foto de la llamada; no es pertenencia. Se queda. |
| `lib/calendly/reconciliar.ts:182`, `:220` | c | Misma foto en la llamada reconciliada. Se queda. |
| `lib/calendly/colgar-llamada.ts:272`, `:483`, `:611`, `:691`, `:804` | c | Misma foto al colgar la llamada. Se queda. |
| `lib/deals/estado-para-accion.ts:32` | c | Huella del estado para la vista previa de una acción. Se queda. |
| `lib/queries/estudiantes.ts:79`, `:89` | a | Muestra la cohorte del estudiante. Se queda (ver dudas). |
| `lib/queries/embudo-etapas.ts:526` | a/c | Precio de referencia del ticket del deal perdido. Se queda hasta la fase 2. |
| `lib/queries/embudo-etapas.ts:532` | a | Join sin uso. Se señala, no se borra. |
| `lib/queries/kanban.ts:437` | a/c | `tieneCohorte`, potencial de respaldo y gemela en memoria que ya suma `ciclosIds`. Se queda. |
| `lib/queries/kanban.ts:941` | a | Inicio de clases en el tablero. Se queda hasta la fase 2. |
| `lib/queries/deals-para-csv.ts:39` | a | Columna del CSV. Se queda. |
| `lib/queries/busqueda-global.ts:60`, `:65` | a | Muestra la cohorte en el buscador. Se queda. |
| `lib/queries/proxima-cohorte.ts:45` | a | Código de la cohorte de origen. Se queda. |
| `lib/queries/proyeccion-roas.ts:155`, `:158` | c | Precio del ticket por cita pendiente. Se queda hasta la fase 2 (el precio pasa al SKU). |
| `lib/queries/cartera.ts:72` | c | Inicio de clases para la fecha límite del pago. Se queda hasta la fase 2. |
| `lib/queries/dashboard.ts:347` | a | Campo `cohortId` de `ventasDelRangoConValor` que nadie lee. Se señala, no se borra. |
| `lib/queries/dashboard.ts:409`, `:429` | b | Ventas por cohorte, dinero: cada línea toma el ciclo de su propio SKU (ya no el del deal). |
| `lib/queries/dashboard.ts:520`, `:526` | b | Ventas por cohorte, conteo: el deal cae en cada ciclo (`cicloDelDeal`); con «Todas» las filas pueden sumar más que el total. |
| `lib/queries/escalera.ts:363` | b | `ciclosIds` con `ciclosDelDeal`; filtro y agrupación por cada ciclo. Arregla la lista de la escalera, que perdía al deal multi-SKU que la tarjeta sí contaba. |
| `lib/queries/llamadas.ts:172` | b | Filtro de cohorte de Llamadas en SQL con `dealEnCiclo`. |
| `lib/queries/llamadas.ts:178` | a | Join para mostrar el código. Se queda. |
| `lib/queries/metas.ts:326` | b | `ciclosIds` con `ciclosDelDeal(soloCupo)`: la venta suma a la fila de cada ciclo donde tiene cupo y una sola vez al total. |
| `lib/queries/hechos/venta.ts:43` | b | Agrupar por cohorte usa `agrupacionPorCiclo`; la lista sigue mostrando la derivada. |
| `lib/queries/hechos/abono.ts:23` | b | La dimensión `cohorte` del abono es el ciclo del SKU de su línea; filtro y agrupación usan esa misma columna. |

Otras lecturas con otro nombre:
- `hechos/cita.ts` y `hechos/agenda.ts`: la dimensión `cohorte` viene de las vistas (`cohorte_id` = `d.cohort_id`).
  La agrupación pasa a `agrupacionPorCiclo`, igual que venta; el filtro ya usaba `dealIdEnCiclos`.
- Vistas `crm_definicion.*` y `mcp_lectura.*` exponen `cohorte_id` = `d.cohort_id`. Cambiarlas pide migración: deuda de
  la fase 2. Por ahora el catálogo del MCP (`lib/queries/mcp-lectura/catalogo.ts`) dice que es la cohorte principal y
  remite a `consultar_metrica` / `consultar_hechos` para cifras por cohorte.

Decisiones de la fase 1:
- Un hecho por deal agrupado por cohorte es multi-valor: el deal de C3+C4 cae en ambas filas, porque cada fila debe ser
  igual al Hub filtrado por esa cohorte (`dealEnCiclo`). Las filas pueden sumar más que el total; el total cuenta una vez.
- Un hecho por línea (abono, dinero de Ventas por cohorte) toma el ciclo del SKU de su propia línea.
- El guardián es una regla de ESLint (`REGLAS_DE_ARQUITECTURA` en `eslint.config.mjs`), no un test: `docs/agents/tests.md`
  manda a ESLint lo que un regex con lint puede atrapar. Prohíbe `eq`/`ne`/`inArray`/`notInArray` con `deals.cohortId` y
  `deals.cohortId` dentro de un `sql`, salvo un join de vista (`eq(cohorts.id, deals.cohortId)`) y `deal-en-ciclo.ts`.

Dudas abiertas (no decididas en la fase 1):
- Students filtra por ciclo solo con líneas, no con `dealEnCiclo`. Medido el 8-dic en producción: solo parte de los deals
  vigentes no tiene líneas vigentes, y ese deal tampoco tiene cohorte. La derivada nunca agrega un ciclo que las líneas
  no tengan, así que no hace falta cambio. El `OR deals.cohort_id` de `dealEnCiclo` es redundante por construcción:
  candidato a retirarse en la fase 5.
- Cartera con cohorte suma el saldo del deal entero, no solo el de las líneas de ese ciclo. Pasa a la fase 2b, junto con
  la fecha límite por SKU, porque la cartera por línea depende del inicio de clases de cada SKU.
- Los precios de ticket o referencia por deal (proyección de ROAS, embudo de etapas) siguen con la cohorte derivada.
- La regla de ESLint no ve comparaciones en memoria (`x.cohortId === id`).
- Las listas de hechos siguen mostrando la cohorte derivada, no todos los ciclos del deal.

## Fase 5 (8-dic): el ciclo deja de guardar la meta, las clases y la meta de leads
- Migración 0176: `cohorts` pierde `meta_cupos`, `fecha_inicio_clases` y `meta_leads_dia`. Se aplica después del deploy.
  El periodo (`fecha_inicio_ventas`, `fecha_cierre_ventas`) y su `EXCLUDE` se quedan; `deals.cohort_id` también.
- `sincronizarCiclo` solo escribe el periodo. Se retiran `crearCohorte`, `esquemaCohorte` y la opción `sinSkus`: no eran
  puerta de la app (el ciclo nace en `crearSku`) y eran un segundo escritor de un periodo que ningún SKU respaldaba. Sus
  tests salen (función retirada o duplicado de `catalogo-skus`); los fixtures siembran ciclos con
  `insertarCiclosDePrueba` (tests/helpers/ciclo-de-prueba.ts), que pasa la meta y el inicio de clases al SKU virtual.
- La 0176 se cae entera si un ciclo SIN SKUs declara meta o inicio de clases (el DROP perdería el dato); no compara con
  los SKUs, porque desde el deploy nadie escribe esas columnas. `seed-datos` deja de sembrar ciclos: un ciclo nace con su
  primer SKU desde la pestaña Programa.
- El `OR deals.cohort_id` de `dealEnCiclo` NO es redundante por construcción, contra lo que decía la duda de la fase 1:
  quitar o anular la última línea deja el deal sin líneas y con su `cohort_id` (`escribirDerivados` no lo toca sin líneas
  de cupo). Hoy parte de los deals vigentes, pero el camino existe; el OR se queda.

## Cómo se implementó (8-dic, todo en main con CI verde)
Las fases de arriba eran el plan; así quedaron. Cada PR pasó por revisión de Codex (adversarial en base, dinero y borrados).

| PR | Squash | Qué |
|---|---|---|
| #222 | 2b8c9567 | Fase 1: la pertenencia a un ciclo se pregunta por los SKUs del deal (`dealEnCiclo`, `cicloDelDeal`, `ciclosDelDeal`); guardián contra filtrar por `deals.cohort_id`. |
| #223 | 1c099e00 | Fase 2a + 3: migración 0174 (columnas del SKU, `programs.meta_leads_dia`, `enlaces_pago.sku_id`, `compras_pasarela.sku_id`, backfill); `sincronizarCiclo` único escritor del espejo; la pasarela asigna por el SKU del enlace. |
| #224 | 4ca4bc1b | Fase 2b: los lectores leen del SKU y del programa (`lib/cohortes/del-sku.ts`); migración 0175 (la meta de leads del programa puede faltar); la fecha límite pactada se reajusta tras toda mutación de líneas, en una sola transacción. |
| #225 | 681a69a1 | Fase 4b: «¿Vamos a llegar?» se desglosa por SKU con cupo (con 2 o más); el ritmo del total ya no cuenta ventas del 1:1; las listas cuentan lo mismo que su cifra (`soloCupo`, SKU y cohorte sobre la misma línea); el CSV exporta todos los filtros de la lista. |
| #226 | eb2bd4ff | Fase 4a: popup y tabla de SKU con ventana, clases y meta; meta de leads en la pestaña Programa; Objetivos y el panel de Hoy de solo lectura para lo del SKU; selector de SKU en el enlace de pago; escritores viejos borrados; MCP `editar_programa` con la meta de leads. |
| #227 | 8670c4a7 | Hallado en el recorrido: «Hoy» y «La semana» leían el objetivo de leads de la cohorte activa; ahora del programa, con o sin cohorte; textos que mandaban a Configuración corregidos. |
| #228 | 5d4fd7eb | Fase 5: migración 0176 (DROP de `cohorts.meta_cupos`, `fecha_inicio_clases`, `meta_leads_dia`, con guarda); `crearCohorte` y `sinSkus` retirados; `seed-datos` no siembra ciclos. |

Migraciones en producción: 0174 y 0175 aplicadas el 8-dic con el ok de desarrollo. 0176 aplicada el 8-dic (noche) con su ok,
con el deploy de #228 vivo: antes, 0 ciclos sin SKU con meta o clases y 0 dependencias de las tres columnas; después,
`cohorts` queda con `id, program_id, codigo, fecha_inicio_ventas, fecha_cierre_ventas, notas`, el EXCLUDE sigue, el
tracker pasa de 177 a 178 y la app viva lee ciclos sin error (Students de Comunicarte, varios estudiantes en C3 y C4).
El test de la guarda (`tests/migracion-0176-guarda-del-ciclo.test.ts`) se borró en #229, como pedía su encabezado.

**Recorrido visual (8-dic, local `comunicarte-local`, gerente):** SKU sin cupo (meta oculta, ventana opcional) y con cupo
(meta y ventana obligatorias); ventana que cruza otro ciclo (error bajo las fechas, nada guardado); segundo SKU con cupo
en C1 (meta del ciclo 30 → 50 con rastro); desglose con ventanas distintas (Virtual cerrado, Presencial abierto; «—» con
su razón); meta de leads vaciada («Sin definir», Hub sin objetivo) y restaurada; panel de Configuración de solo lectura;
enlace Hotmart con SKU; change_log con actor en cada escritura.

**Quedó fuera, a propósito:** el error de cruce no nombra el ciclo con el que choca (mejora de texto); el tipo de
transacción obligatorio en las mutaciones de líneas (propuesto como sesión aparte); el MCP no edita la ventana ni la meta
de un SKU (ticket 386, si desarrollo la pide).

## Done cuando
- [x] Alcance decidido con desarrollo y escrito en un ADR que enmiende 0139 y 0140 (ADR 0151, 8-dic).
- [x] Fases 1, 2, 3, 4 y 5 en main con CI verde (8-dic).
- [x] Migración 0176 aplicada en producción tras el deploy de #228 (8-dic, noche).
