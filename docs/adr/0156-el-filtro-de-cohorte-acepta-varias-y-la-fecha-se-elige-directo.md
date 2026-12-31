# 0156: El filtro de cohorte acepta varias, y la fecha se elige directo

- **Estado:** aceptado, 10-dic-2026 (desarrollo: «en Calls (y esto aplica a cualquier pantalla), solo me dejan elegir una sola cohorte o
  todas, debería elegir varias cohortes»; «filtrar por fecha no tiene sentido intuitivo porque antes de poner una fecha pide
  elegir Agendada o Llamada»).
- **Completa:** ADR 0155 (el Hub abre sin filtro) y 0147 (`dealEnCiclo`).
- **Enmienda:** ADR 0106 punto 1 (la comparación con la cohorte anterior) y el contrato de `?cohorte=`.

## Decisión

1. **`?cohorte=` lleva uno o varios valores separados por coma** en Hub, Hub de todos, Calls, Deals y Students, y en el MCP. Un
   deal entra si está en **alguna**; el que está en dos cuenta una vez. Los enlaces con una sola siguen valiendo.
2. **El tipo del filtro es uno,** `FiltroDeCohorte` (`lib/queries/deal-en-ciclo.ts`): `null` (todas), un id o varios. Las consultas
   lo abren con `cohortesDelFiltro`, nunca comparando con `=`.
3. **Lo que es de UNA cohorte usa la más reciente de las elegidas:** objetivos, meta de agendas y «¿Vamos a llegar?». Sumar
   metas de ventanas distintas no responde ninguna pregunta. La excepción es la línea de meta de la gráfica de Dinero, que
   suma los cupos de las elegidas porque las ventas de la gráfica también los suman.
4. **«Desde el inicio» arranca en la más vieja de las elegidas,** y con varias no hay «Cohorte anterior» para comparar.
5. **En el Hub de todos el valor es el código** (`C3`) y cada programa filtra por las suyas. Sale de la pantalla solo el que no
   tiene ninguna.
6. **Calls se filtra por el día de la llamada,** sin elegir antes cuál fecha. «Agendada» (el día en que se reservó la cita) se
   retira de esa lista: esa pregunta la responde «Agendadas» en el Hub (ADR 0115).
7. **En una lista con varias fechas (Deals, Leads) se elige primero el periodo** y la fecha por la que se mide queda al lado,
   con su opción habitual ya puesta. El periodo elegido sale entre los filtros activos: un filtro que recorta se ve.

## Alternativas descartadas

- **Un parámetro repetido (`?cohorte=a&cohorte=b`).** Los enlaces guardados y `origenDeLaPagina` leen un solo valor por clave.
- **Aplicar cada clic del selector.** Cada cambio navega y recalcula la pantalla: elegir tres cohortes eran tres cargas.
- **Renombrar «Agendada» en Calls.** Seguía obligando a elegir entre dos fechas para la pregunta de todos los días.

## Consecuencias

- Marcar todas las cohortes muestra la historia desde la primera, que la pantalla no ofrecía desde el ADR 0155.
- Pertenencia y conteo los cuida `tests/filtros-sku-hub.test.ts`; las fechas, `tests/filtros-del-hub.test.ts`; la meta,
  `tests/series-dinero.test.ts`.
