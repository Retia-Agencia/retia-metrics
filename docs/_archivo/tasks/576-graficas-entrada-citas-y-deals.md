---
id: 576
etapa: hub
serves: "docs/graficas/plan.md · ADR 0155 (un solo filtro de deals) · ADR 0115 (N3, el dato que falta se ve)"
depends: [575]
status: done # 17-dic: datos (#357, #363) y pantalla (#361) en main, aprobada por desarrollo y cuadrada con producción en dos programas
pedido_por: "desarrollo, 16-dic: origen de los deals por UTM, deals del mes, llamadas agendadas y ocurridas, y el estado de llamadas y deals. Problema: no se ve si entra suficiente ni cuántas citas quedan sin resultado"
usuarios: "gerencia y developer; el paid trafficker sin datos por closer"
pantalla: "Hub del programa, pestaña «Gráficas», bloques 2 y 3"
medida_de_uso: "la del 575, y en `mcp_llamadas` las consultas al hecho `deal`; a los 30 días"
---

# 576 · «¿Entra suficiente?» y «¿Qué pasa con las citas y los deals?»

Plan: [`docs/graficas/plan.md`](../../graficas/plan.md). Usa el marco y la función de series del 575, sin copiarlos.

## El filtro de canal

- Un canal a la vez, en la barra de la pestaña Gráficas, para **todas** sus gráficas, incluidas las del 575. URL: `?canal=`.
- Es un campo de `FiltroDeDeals` (`lib/queries/metricas-filtros.ts`): deals cuyo envío de origen es de ese canal. Se resuelve con
  `dimensionesDeOrigen`, como `dealsDelArea`. `claveDeFiltroDeDeals` obliga a sumarlo a la memoria; sin eso, dos canales compartirían
  cifra. Caja, líneas y llamadas lo aplican por el deal.
- Valores: los canales que existen en el programa, más **«Sin UTM»** (hubo envío, sin fuente) y **«Sin envío de origen»** (alta manual).
  Son dos cosas distintas y no se juntan. Un valor que no existe no filtra a cero en silencio: se avisa.
- Las listas que abre un punto conservan el canal. `combinacionDeFiltrosValida` lo admite en las listas de `METRICAS_CON_CANAL` y en las de origen (la escalera incluida), y
  `deals_creados` acepta etapa.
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

- [x] Cada gráfica cuadra con la cifra del Hub y su lista, con y sin canal, en dos programas (17-dic, solo lectura, cero diferencias). Las cifras se mostraron a desarrollo en el chat.
- [x] Al salir de Gráficas con un canal elegido, las otras pestañas no cambian ni lo llevan en la URL.
- [x] El plan de las consultas nuevas está medido con datos reales, en solo lectura (17-dic): ninguna pasa de 42 ms y ningún recorrido entero preocupa a la escala de hoy. `opcionesDeCanalDelHub` se leía dos veces con `?canal=`; desde #365 se lee una vez por solicitud.
- [x] Recorrido en claro, oscuro y 375 px, con un canal de nombre largo y un periodo sin datos (17-dic). El canal más largo de producción filtra igual en gráfica y lista; con un periodo vacío cada gráfica lo dice en texto.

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

- [x] Con canal elegido, una cifra cuya lista no admite canal (leads, cortesías, `sin_resultado`, `shows_sin_grain`, `atendidos_*`,
  `perdidos_con_pagos`, `grupo_*`, `etapa_*` y `embudo_comercial_*`) va filtrada y **sin enlace**, con el motivo «Esta lista no se puede
  filtrar por canal» (decidido por desarrollo, 17-dic). `listaAdmiteCanal` (`lib/queries/filtros-de-lista.ts`) es la única respuesta y la usan
  `combinacionDeFiltrosValida`, `detalleDeCifra`, `detalleDeDeals` y `detalleDelResumen`: `href` vacío y `motivoSinLista`. La escalera
  admite canal y sus cifras enlazan con él. El motivo se escribe en el diálogo (`ResumenDeCifra`) y en la evidencia (`lista.motivoSinLista`,
  sin botón).
- [x] El plan de las consultas nuevas medido con datos reales, y el recorrido de los «Done cuando».
