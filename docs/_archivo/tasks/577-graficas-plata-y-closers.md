---
id: 577
etapa: hub
serves: "docs/graficas/plan.md · ADR 0053 (cartera) · criterios de closer de docs/metricas.md"
depends: [576]
status: done # 17-dic: datos (#360, #362, #363) y pantalla (#364) en main, aprobada por desarrollo y cuadrada con producción en dos programas
pedido_por: "desarrollo, 16-dic: cuándo se cierran los deals (en llamada, reagenda, después, setteo), compromisos verbales, por cobrar, y agendas, ventas y deals por closer. Problema: los compromisos vencidos y lo que falta cobrar no se ven juntos en ninguna parte"
usuarios: "gerencia y developer; el paid trafficker ve el bloque 4 sin listas y no recibe el 5"
pantalla: "Hub del programa, pestaña «Gráficas», bloques 4 y 5"
medida_de_uso: "la del 575, y en `mcp_llamadas` las consultas a `compromisos_verbales` y `por_cobrar_hoy`; a los 30 días"
---

# 577 · «¿Dónde está la plata?» y «¿Quién?»

Plan: [`docs/graficas/plan.md`](../../graficas/plan.md). Cierra la pestaña. Cada gráfica termina en una lista de personas a quienes llamar.

## Antes de «Cuándo cierran»: una sola forma de medir el cierre (desarrollo, 16-dic)

Hoy el Hub clasifica la misma venta de dos maneras, una al lado de la otra en Comercial. Desarrollo pidió dejar **una sola, fundamentada y
confiable**. Bloquea solo la gráfica 1; las demás de este ticket no dependen de esto.

| | Grupo de cierre (escalera, ADR 0109) | Tipo de cierre (503b) |
|---|---|---|
| Qué responde | cuánto pasó entre la llamada y el pago | qué cita de la secuencia fue la última antes de la venta |
| Valores | Cerró en la llamada, Cerró días después, Perdido, Sigue abierto; aparte, sin llamada registrada y no llegó a la llamada | Primera, Setting, Reagenda, Seguimiento, Sin definir, Sin llamada |
| Regla | última cita ocurrida hasta el primer abono: mismo día = en la llamada; después = días después | última cita ocurrida hasta el día de la venta; su tipo sale del resultado de la cita **anterior** |
| Universo | ventas del periodo, más deals **creados** en el periodo sin vender | solo ventas del periodo |
| Función | `escalonDeDeal`, `grupoDeCierre` | `ventasConTipoDeCierreDelAlcance`, `tiposDeCitasDelDeal` |

Lo que se encontró al cruzarlas venta por venta en producción (16-dic, solo lectura; las cifras no van aquí, el repo es público):

- Las dos usan la misma cita, así que no se contradicen en cuál fue la llamada. Se contradicen en **lo que se entiende**: una venta que
  pagó días después de su única llamada sale «Cerró días después» en una y «Primera» en la otra.
- **«Seguimiento» no tiene ninguna venta.** Probablemente el seguimiento se hace sin crear otra cita (inferencia, por confirmar
  con las closers); hoy ese tipo no mide el cierre con seguimiento. Al revés, una venta pagada el día de una segunda llamada saldría «Cerró en la llamada».
- **Una parte grande de las ventas no tiene llamada**, y casi todas porque el deal no tiene ninguna cita, no porque falte marcarla.
  Ninguna clasificación es confiable mientras eso siga así.
- Perdido y Sigue abierto cuentan deals por su fecha de creación y los otros dos grupos por fecha de venta: no son partes de un mismo total.

**Decidido (desarrollo, 16-dic):** queda el **grupo de cierre** como única medida. Es lo que pidió gerencia el 3-nov (en la llamada, con
seguimiento, no cerró, hoy partido en Perdido y Sigue abierto) y es la clasificación que usarán los insights de llamadas (329 y 330). El tipo de cita queda solo para contar
**Citas**; deja de clasificar Ventas.

Por hacer:

- [x] Desarrollo elige la medida única: los 3 grupos (16-dic).
- [ ] (pasa al handoff) Validar «mismo día = en la llamada» y «días después» contra una muestra de ventas revisada con las closers.
- [x] Desarrollo parte «No cerró» en **Perdido** (deal en Cierre Perdido) y **Sigue abierto** (deal vigente sin venta), 17-dic: piden
  acciones distintas. Datos hechos (ola 4): `grupoDeCierre(escalon, etapa)` y `esDelGrupoDeCierre` en `lib/queries/escalera.ts`, grupos
  `perdido` y `sigue_abierto` en `lib/escalones.ts`; los escalones no cambian. Pantalla en #364.
- [ ] (pasa al handoff) Qué pasa con una venta pagada el día de una segunda llamada (en producción, cerca de una venta; sin fuente de regla aún).
- [ ] (pasa al handoff) Revisar por qué hay ventas sin ninguna cita en el deal y cómo se registra esa llamada. Siguen visibles aparte, nunca repartidas.
- [x] Quitar el tipo de cierre de las Ventas en el Hub, las listas, el CSV, el MCP y las definiciones, en el mismo PR que pone los grupos.
  El tipo de cita sigue en Citas. ADR 0162 enmienda el 0109.

## ¿Dónde está la plata?

1. **Cuándo cierran.** Ventas por grupo de cierre, barras apiladas por día de la venta: Cerró en la llamada, Cerró días después y
   Ventas sin llamada registrada. Sale de `cargarEscalera` y `grupoDeCierre` (`lib/queries/escalera.ts`), nunca de una regla propia.
   Suma Ventas. **«Sin llamada registrada» siempre visible**: es un dato que falta y la tarjeta lo dice. Perdido y Sigue abierto no son ventas:
   no entra en las barras, y cómo se muestra depende de la decisión de universo de arriba.
2. **Compromisos verbales por vencimiento.** Foto de hoy de los deals vigentes en `compromiso_verbal`, por `fecha_limite_pago`:
   vencidos, hoy, próximos 7 días, más adelante y sin fecha. Los vencidos en tono `peligro` y primero. «Vencido» es anterior a hoy, la
   regla del Inbox (`compromiso_vencido`): se saca a una función que usan los dos.
3. **Por cobrar hoy, por antigüedad.** Foto de hoy en USD: al día, vencido de 1 a 7 días, de 8 a 30, más de 30, y sin fecha.
   - `carteraVencida` (`lib/queries/cartera.ts`) ya calcula saldo y fecha efectiva, pero devuelve solo lo vencido. Se extiende para dar
     toda la cartera; lo vencido es un filtro de ella. Students y la herramienta `cartera_vencida` no cambian de resultado.
   - Hoy filtra por cohorte; suma closer (el dueño), SKU y canal con `FiltroDeDeals`.
   - Un deal con saldo no calculable se cuenta aparte, en texto; nunca como cero.
   - 🩸 **No es «Por cobrar» de Dinero**, que mira solo las ventas del periodo. Por eso se llama «Por cobrar **hoy**» y lo explica.

En las fotos, el periodo y la comparación no aplican y la tarjeta dice «Hoy»; los demás filtros sí.

## ¿Quién?

**Por closer**, barras horizontales de mayor a menor y un selector de métrica en la URL. Solo con `veEquipoComercial`: sin él, el servidor
no la carga.

| Métrica | A quién se le cuenta |
|---|---|
| Citas, Llamadas realizadas | quien tomó la llamada |
| Ventas, Cupos, Vendido | el dueño del deal |
| Entró a caja | quien registró el abono; una moneda a la vez |
| Deals | el dueño de hoy, con «Sin dueño» como barra propia |

- El criterio va escrito en la tarjeta y cambia con el selector (`criterioDeCloser`). Los valores salen de las funciones que alimentan
  el comparativo del Hub (`embudoPorCloser`, `lib/queries/dashboard.ts`). Lo que falte se agrega ahí, no en la gráfica.
- Con Citas o Realizadas, cada closer muestra cuántas de las suyas siguen sin resultado. **No se calcula ninguna tasa por closer.**
- «Deals» es una métrica nueva, `deals_por_dueno`, con su ficha y su lista. `deals_creados` sigue sin atribuirse a un closer.
- Con closer elegido se ve a todo el equipo y se resalta el suyo: el comparativo no se filtra por closer (ADR 0023). Los demás
  filtros sí aplican. «Sin dueño» abre la lista para repartir.

## MCP

- `METRICAS_DE_LISTA` suma `compromisos_verbales`, `por_cobrar_hoy` y `deals_por_dueno`; con eso entran a `consultar_metrica`, al CSV y a
  las definiciones. Las dos primeras son fotos: van en `METRICAS_FOTO_DE_HOY`.
- `venta` suma la dimensión grupo de cierre, no `tipo_de_cierre`. `docs/mcp.md`, `docs/metricas.md`, `lib/metricas/registro.ts` y la guía de gerencia.

## Tests

- Falla si los grupos de cierre de las ventas no suman Ventas, o si una venta sin llamada desaparece.
- Falla si un compromiso que vence hoy sale vencido, o si el Inbox y la gráfica no coinciden.
- Falla si la cartera vencida de Students cambia, o si los tramos no suman el saldo total.
- Falla si un saldo no calculable suma cero, o si un deal anulado o perdido entra a una de las dos fotos.
- Falla si el paid trafficker recibe datos por closer, en la pantalla, la acción del punto o el MCP.
- Falla si «Deals» pierde los que no tienen dueño.
- `tests/consultas-por-pagina.test.ts` con el tope exacto nuevo.

**Fuera:** proyectar caja futura (no hay cuotas pactadas), metas y tasas por closer, cobrar o avisar desde la gráfica.

## Done cuando

- [x] Cada gráfica cuadra con la cifra del Hub que le corresponde, su lista y el MCP, en dos programas, con y sin canal y en dos periodos (17-dic, solo lectura, cero diferencias). Las cifras se mostraron a desarrollo en el chat. Sin datos reales hoy para probar: por cobrar de 1 a 7 días y sin fecha de referencia, saldo no calculable, y compromisos de hoy y sin fecha.
- [x] Desde un compromiso vencido se llega a la ficha del deal en dos clics: la cifra de la tabla abre la lista y la fila abre la ficha. Desde la barra son tres, porque pasa por el resumen.
- [x] Recorrido por rol (17-dic): gerente ve todo; el paid trafficker ve el bloque 4 sin listas y no recibe el 5 ni nombres de closers en el HTML; el closer no ve el Hub. La acción del punto rechaza todo rol sin `veEquipoComercial` (`acciones-graficas.ts`). Developer no se recorrió aparte: tiene todas las capacidades.
- [x] Recorrido en claro, oscuro y 375 px (17-dic). Criterios del plan: 1, 2 y 3 revisados; el 4 (uso a los 30 días) queda para el 17-ene-2027.

## Para la pantalla

Datos de «¿Quién?» ya en `embudoPorCloser` (`FilaPorCloser`): `cupos`, `vendidoUsd` y `deals` por closer, y las citas sin resultado
en `estadosDeCitas`. «Sin dueño» es la fila de clave `historico:`, y su lista se abre con el código de esa clave. Se piden con
`embudoPorCloser(..., { conMetricasDeGraficas: true })`: sin esa opción no se leen y salen en 0, así que ninguna pestaña paga de más. `deals_por_dueno` es la lista de «Deals»; `compromisos_verbales`,
`por_cobrar_hoy` y `deals_por_dueno` aceptan `canal`. Las Ventas se parten por grupo de cierre con la dimensión `grupo_de_cierre` del hecho `venta`
(`cerro_en_la_llamada`, `cerro_con_seguimiento`, `ventas_sin_llamada`; ADR 0162); el tipo de cierre ya no existe.

Lo que falta en `app/(app)/p/[programa]/hub/lista/page.tsx` para `compromisos_verbales` y `por_cobrar_hoy` (los datos ya salen):

- Mostrar `sinSaldoCalculable` en texto, aparte del total.
- Columna «Por cobrar» por deal (`columnaDeImporte`): el saldo en USD de cada fila.
- Mostrar el tramo en lugar de «Días», y «Sin fecha» cuando la fila no trae fecha; lo vencido en tono `peligro`.
- Insignia del tramo activo (`tramo` en la URL).
