---
id: 576
etapa: hub
serves: "docs/graficas/plan.md · ADR 0155 (un solo filtro de deals) · ADR 0115 (N3, el dato que falta se ve)"
depends: [575]
status: en curso # datos en main (PR 357); falta la pantalla, ola 3
pedido_por: "Mani, 16-dic: origen de los deals por UTM, deals del mes, llamadas agendadas y ocurridas, y el estado de llamadas y deals. Problema: no se ve si entra suficiente ni cuántas citas quedan sin resultado"
usuarios: "gerencia y developer; el paid trafficker sin datos por closer"
pantalla: "Hub del programa, pestaña «Gráficas», bloques 2 y 3"
medida_de_uso: "la del 575, y en `mcp_llamadas` las consultas al hecho `deal`; a los 30 días"
---

# 576 · «¿Entra suficiente?» y «¿Qué pasa con las citas y los deals?»

Plan: [`docs/graficas/plan.md`](../graficas/plan.md). Usa el marco y la función de series del 575, sin copiarlos.

## El filtro de canal

- Un canal a la vez, en la barra de la pestaña Gráficas, para **todas** sus gráficas, incluidas las del 575. URL: `?canal=`.
- Es un campo de `FiltroDeDeals` (`lib/queries/metricas-filtros.ts`): deals cuyo envío de origen es de ese canal. Se resuelve con
  `dimensionesDeOrigen`, como `dealsDelArea`. `claveDeFiltroDeDeals` obliga a sumarlo a la memoria; sin eso, dos canales compartirían
  cifra. Caja, líneas y llamadas lo aplican por el deal.
- Valores: los canales que existen en el programa, más **«Sin UTM»** (hubo envío, sin fuente) y **«Sin envío de origen»** (alta manual).
  Son dos cosas distintas y no se juntan. Un valor que no existe no filtra a cero en silencio: se avisa.
- Las listas que abre un punto conservan el canal. `combinacionDeFiltrosValida` hoy solo lo admite en listas de origen: se amplía, y
  también para que `deals_creados` acepte etapa, que hoy es solo del embudo.
- Las demás pestañas no lo tienen: al cambiar de pestaña se quita de la URL, para que nadie crea que Comercial está filtrado.
- Con canal elegido no se dibuja el ritmo esperado.

## Las cuatro gráficas

1. **Deals creados por canal.** Barras apiladas, los cinco canales con más deals del periodo y «Otros»; los dos grupos sin origen siempre
   aparte. El orden y el color de un canal no cambian entre tramos. «Otros» no abre lista: la tabla alternativa trae cada canal con su
   enlace, y el hover dice cuántos agrupa.
   Con closer elegido: «—» y el porqué, la regla de `METRICAS_SIN_CLOSER`.
2. **Agendas creadas y llamadas realizadas.** Dos líneas. La tarjeta dice que tienen fechas distintas (cuándo se agendó y cuándo fue la
   cita), así que una entre la otra **no** es el show. Con closer elegido solo queda Realizadas, y se explica.
3. **Resultado de las citas.** Barras apiladas por día de la cita, que suman exactamente la tarjeta Citas:

   | Grupo | Regla que ya existe |
   |---|---|
   | Realizadas | `llamadaOcurrio` |
   | No asistió | `noAsistioSql` |
   | Sin resultado | `citaDebidaSinMarcar`, la lista `citas_sin_marcar` |
   | Por venir | agendada y `citaPorVenir` |

   Canceladas y reagendadas no son citas (ADR 0146): van en el hover, fuera del total. Encima, en texto: «N de M citas que ya debían
   ocurrir no tienen resultado», con enlace. Se extiende `tasa-show-por-cita.ts`, que ya agrupa por día.
4. **Deals por etapa.** Los creados en el periodo, en su etapa de **hoy**. Barras horizontales en el orden de `ETAPAS_EN_ORDEN`, con su nombre y
   cantidad, sin tramos. No es un embudo: no dice cuántos pasaron por cada etapa, y la tarjeta lo aclara.

🩸 Una carga masiva puede crear miles de deals en un día. La fecha es la del envío (`fechaAnclaDealCreado`), no la de la importación. Si
un día supera por mucho a los demás, la gráfica lo muestra; no se recorta ni se usa escala logarítmica.

## MCP

- Hecho nuevo **`deal`** en `lib/queries/hechos/deal.ts`, con la forma de los otros: medida `deals`; dimensiones día, semana, mes, área,
  canal, cuenta, dueño, cohorte, etapa y SKU. Su universo es `filtroDealsCreados`. La pantalla lee de aquí, no de otra consulta.
- `cita` suma la dimensión `resultado`: la columna ya está en `crm_definicion.citas`, **no hace falta migración**. `consultar_metrica` y
  `resumen_del_hub` aceptan el canal donde la pantalla lo acepta, y lo declaran en `filtros_aplicados`.
- `docs/mcp.md`, `docs/metricas.md`, `lib/metricas/registro.ts` y las guías de gerencia y de pauta.

## Tests

- Falla si los cuatro grupos no suman Citas: cita suelta, reagendada, anulada, y una de hoy antes y después de su hora.
- Falla si una cita vencida sin resultado se cuenta como no asistió o desaparece.
- Falla si una cifra filtrada por canal y su lista no son la misma población, en deals, citas, ventas, cupos y caja.
- Falla si «Sin UTM» y «Sin envío de origen» se mezclan, o si dos canales comparten memoria.
- Falla si la suma de canales no es `deals_creados`, o si un deal de otro programa entra.
- `tests/consultas-por-pagina.test.ts` con el tope exacto nuevo.

**Fuera:** el canal en las otras pestañas; varios canales a la vez; campañas y anuncios, que están en Pauta; capturar objeciones.

## Done cuando

- [ ] Cada gráfica cuadra con la cifra del Hub, su lista y el MCP, con y sin canal, en dos programas. Las cifras se muestran a Mani.
- [ ] Al salir de Gráficas con un canal elegido, las otras pestañas no cambian ni lo llevan en la URL.
- [ ] El plan de las consultas nuevas está medido con datos reales, en solo lectura; si una recorre la tabla entera, se corrige.
- [ ] Recorrido en claro, oscuro y 375 px, con un canal de nombre largo y un periodo sin datos.

## Para la pantalla

Los datos y el MCP ya están. En toda firma, `canal` es `undefined` sin filtro, `null` en «Sin UTM», `"sin_envio_origen"` sin envío, y
el texto del canal en los demás. En la URL, `null` viaja como `__null__`.

| Para | Se llama |
|---|---|
| Opciones de la barra | `opcionesDeCanalDelHub(db, programId)`, `id` listo para `?canal=` |
| Validar `?canal=` | `resolverCanalDelHub(db, programId, nombre, valor)`: uno que no existe lanza `ErrorDeApp` con las opciones, que la pantalla muestra como aviso |
| Deals por canal y por etapa | `agrupar(db, { programId, rango, agruparPor: ["dia", "canal"] \| ["etapa"], filtros, filtrosDeSku })` de `hechos/deal.ts`; con canal elegido, `filtros: { canal: [canal] }` |
| Citas por resultado | `resultadoDeCitasPorDia(alcance, ahora, db)` |
| Agendas por día | `agendasCreadasPorDia(alcance, db)`, `null` con closer; las realizadas salen de la fila de arriba |
| Gráficas del 575 y ritmo | `leerSeriesDeDinero` y `leerRitmoEsperado` con `canal`; la razón nueva es `canal_elegido` |
| Enlaces | `urlDeLista` con `filtrosDeOrigen: { canal }` y, en `deals_creados`, `subconjunto: { etapa }`; `detalleDeCifra` acepta `canal` y `etapa` |

Falta:

- El cargador del Hub pasa `canal` a la vista, las series, el ritmo y los detalles; las otras pestañas lo quitan de la URL.
- La acción que abre la lista de un punto acepta `canal` y `etapa`, y las métricas de estas cuatro gráficas.
- El texto de `canal_elegido` en la gráfica, y la insignia del canal activo en `hub/lista/page.tsx`.
- `detalleDeCifra` y `detalleDeDeals` (`lib/queries/vista-metrica.ts`) ponen el canal en el enlace de cualquier métrica, pero las que no
  están en `METRICAS_CON_CANAL` lo rechazan y su lista da 404: leads, cortesías, `sin_resultado`, `shows_sin_grain`, `atendidos_*`,
  `perdidos_con_pagos`, `grupo_*`, `etapa_*` y `embudo_comercial_*`. Antes de mostrarlas con canal elegido se decide, métrica por
  métrica, si su lista lo admite o si la cifra va sin enlace. `detalleDelResumen` solo abre agendas, shows, cierres y caja, que sí lo admiten.
- Cartera y compromisos ya reciben el canal por `FiltroDeDeals`, pero sus listas lo rechazan: para mostrarlos por canal se suman a
  `METRICAS_CON_CANAL` (`lib/queries/filtros-de-lista.ts`).
- `Meta` de la serie (`serie.meta`) sigue siendo la del programa: con canal elegido no se dibuja.
- `tests/consultas-por-pagina.test.ts` con el tope nuevo, y el plan de las consultas medido con datos reales.
