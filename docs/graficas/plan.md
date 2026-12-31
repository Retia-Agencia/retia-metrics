# Gráficas en el Hub (plan del 16-dic-2026)

**Estado:** las cuatro olas en main; la 4 (pantalla del 577, PR 364; Perdido y Sigue abierto y la escalera con canal, PR 363) la aprobó desarrollo el 17-dic, y todo cuadra con producción en dos programas. 576 y 577 cerrados. Queda el criterio 4: el uso a los 30 días (17-ene-2027).

**Acción central:** gerencia abre una pestaña, ve cómo se mueve la operación con los filtros del Hub, y cada punto abre los
registros que lo componen.

**Problema.** El Hub dice cuánto va, pero casi nunca cómo se mueve: solo hay tres gráficas, repartidas entre Dinero y Pauta. La
referencia es el tablero de HubSpot que usa gerencia; se toma su cobertura, no su diseño.

**No hace.** No crea métricas paralelas a las del Hub. No pone objetivos que gerencia no ha definido. No abre el Hub a los closers
(ADR 0082). No agrega la pestaña a `/hub` (todos los programas). No deja armar gráficas a mano.

## Dónde queda cada gráfica

| Bloque y pregunta | Gráfica | Qué cuenta y con qué fecha | Al hacer clic | Ticket |
|---|---|---|---|---|
| 1. ¿Vamos a llegar? | **Cupos vendidos** contra el ritmo esperado | Líneas que ocupan cupo, día de la línea (ADR 0159) | `skus_vendidos`, solo cupo | 575 |
| | **Vendido** contra el ritmo esperado | Valor de todas las líneas vendidas, en USD, día de la línea | `contratado`, todas las líneas | 575 |
| | **Entró a caja** | Abonos vigentes, día del abono, una moneda a la vez | `caja` | 575 |
| 2. ¿Entra suficiente? | **Deals creados por canal** | `filtroDealsCreados`, día en que nació el deal | `deals_creados` | 576 |
| | **Agendas creadas y llamadas realizadas** | Agendas: día en que se agendó. Realizadas: día de la cita | `agendas_creadas`, `shows` | 576 |
| 3. ¿Qué pasa con las citas y los deals? | **Resultado de las citas** | Las de la tarjeta Citas, día de la cita | la lista de cada resultado | 576 |
| | **Deals por etapa** | Los creados en el periodo, en su etapa de hoy | `deals_creados` de esa etapa | 576 |
| 4. ¿Dónde está la plata? | **Cuándo cierran** | Ventas por grupo de cierre (en la llamada, días después, sin llamada registrada), día de la venta | `cierres` de ese tipo | 577 |
| | **Compromisos verbales por vencimiento** | Foto de hoy, por fecha límite de pago | los deals del tramo | 577 |
| | **Por cobrar hoy, por antigüedad** | Foto de hoy, saldo por fecha límite | los deals del tramo | 577 |
| 5. ¿Quién? | **Por closer**, con selector de métrica | La métrica elegida, con su propio criterio de closer | la lista de ese closer | 577 |

«Cupos vendidos» y «Ventas con caja» salen de Dinero: la primera se muda y la segunda pasa a ser el detalle de «Entró a caja». **El
movimiento diario se queda en Pauta**, porque depende del filtro de campaña («Ver solo»), con el diseño nuevo.

## Lo que pidió desarrollo y dónde se responde

| Pedido | Respuesta |
|---|---|
| Origen de los deals (UTM) | Deals creados por canal, y el filtro de canal en toda la pestaña |
| Deals del mes a la fecha; todo por mes | Periodo «Este mes» por defecto; cada gráfica elige día, semana o mes |
| Recaudado, vendido y cupos | Bloque 1 |
| Estado de llamadas y deals | Bloque 3 |
| «Lo que han dicho» | Solo existe el motivo de pérdida, que ya está en Comercial. La objeción de quien sigue interesado no se captura: ver Huecos |
| Llamadas agendadas y ocurridas | Agendas creadas y llamadas realizadas |
| Agendas, ventas, deals y cierres por closer | Bloque 5. «Cierres» es Ventas, la misma métrica del Hub |
| Cuándo se cierran: en llamada, reagenda, después, setteo | Cuándo cierran |
| Compromisos verbales; por cobrar | Bloque 4 |
| Objetivo contra real | Cupos y vendido en el bloque 1. Registros por día sigue en Objetivos. Llamadas, deals y recaudo esperan a gerencia |

## Reglas para todas

1. **Una sola pieza de dibujo.** Toda gráfica pasa por `components/graficas/`; ninguna pantalla importa Recharts ni `ui/chart`.
2. **Una sola definición por métrica (N1).** La serie llama a la función que ya calcula la cifra del Hub y solo reparte por día. La
   suma de los tramos es igual a la cifra y al total de la lista, con los mismos filtros. Si no cuadra, la serie está mal.
3. **Los filtros son los del Hub** (ADR 0155): periodo, comparación, closer, cohorte, SKU y, desde el 576, canal. Si una gráfica no
   puede aplicar uno, lo dice en la tarjeta; nunca lo ignora en silencio.
4. **Tres interruptores en la URL** (`?g_<clave>=`, `lib/series-pasos.ts`): paso (día, semana, mes) y forma (por paso, acumulado). Una
   foto de hoy no los tiene y dice «Hoy», porque el periodo no la mueve.
5. **Hover da el detalle; clic abre los registros** por la misma acción que hoy (`detalleDePuntoAccion`). Sin ratón: la tabla
   alternativa trae los mismos enlaces.
6. **Dos unidades nunca comparten eje**, y COP y USD nunca se suman.
7. **El dato que falta se ve.** Una tasa con citas sin resultado dice cuántas faltan, en la misma tarjeta. Cero y «no se puede
   calcular» se ven distinto.
8. **El color no es la única señal:** leyenda, texto y orden dicen lo mismo. Solo tokens de Tinta.
9. **La pantalla y el MCP leen la misma función** (`docs/mcp.md` §5). Se amplían `consultar_hechos` y `consultar_metrica`; no hay
   herramienta nueva.
10. **Rol en el servidor.** Entra quien tiene `veTableroDelPrograma`. Sin `veEquipoComercial` no llegan ni el bloque 5 ni el filtro de
    closer ni los enlaces a listas: no se cargan, no solo se esconden.

## Decisiones

| Decisión | Por qué | Se reabre si |
|---|---|---|
| shadcn/ui charts (Recharts) reemplaza a ECharts | Desarrollo, 16-dic: se ve mejor. Hoy solo se dibujan líneas, barras y zoom, y el CRM ya usa shadcn | Se pide un tipo que Recharts no tiene, como un mapa de calor |
| Se dibuja el **ritmo esperado**, no la meta como línea horizontal | La línea plana aplasta la serie (ADR 0106, punto 6). El ritmo llega hasta hoy y queda en la escala de lo vendido | No previsto |
| El periodo por defecto es «Este mes» | «Ayer», el de Comercial y Dinero, daría un solo punto | Gerencia pide otro |
| Sin ritmo cuando hay closer, SKU o canal elegido | La meta es del programa (ADR 0023): compararía una parte contra el todo | Hay metas por closer |
| Deals por closer usa el dueño de hoy y muestra «Sin dueño» | Un deal nace sin dueño; la regla de `deals_creados` no cambia | No previsto |
| Líneas rectas entre puntos, no curvas | Desarrollo, 16-dic: la curva dibuja subidas y bajadas entre un punto y otro que no son datos | No previsto |
| La unidad va en el eje y no se repite en el título | Desarrollo, 16-dic: decía lo mismo dos veces | No previsto |
| El objetivo acompaña al título solo con todo el programa (sin closer ni SKU) y una cohorte o un periodo dentro de un mes | Desarrollo, 16-dic: «Objetivo de diciembre» junto a varios meses o a un closer compara cosas distintas | Hay metas por closer |
| La gráfica que queda sola en su fila ocupa todo el ancho | Desarrollo, 16-dic: dejaba un hueco al lado | No previsto |
| Nada de escalas logarítmicas ni cantidades y dinero en un mismo eje | Esconden los cambios; es lo que no se copia del tablero de referencia | No previsto |

## Huecos que las gráficas no resuelven

- **Citas sin resultado:** una parte grande de las citas pasadas no lo tiene. Se arregla con el hábito del closer. Mientras siga así,
  el bloque 5 no sirve para juzgar a nadie, y la tarjeta lo dice.
- **Caja futura:** no hay cuotas pactadas registradas, así que no se puede proyectar.
- **Objeción de quien sigue interesado:** no hay dónde guardarla.
- **Tiempo al primer contacto:** casi nadie usa las etapas de setteo.
- **Objetivos de llamadas, deals y recaudo:** los define gerencia. Son ticket aparte cuando existan; no se inventa un valor.

## Cómo se construye

Los datos de un ticket no dependen del dibujo; las pantallas sí comparten archivos. Por eso 575, 576 y 577 se parten en dos PR: datos
(consultas, MCP, tests) y pantalla. El ticket se cierra con el segundo.

| Ola | En paralelo | Antes de seguir |
|---|---|---|
| 1 | 574 completo · 575 datos (`linea`, series, ritmo) · 577 datos de cartera y compromisos | Desarrollo ve las tres gráficas de hoy con el diseño nuevo |
| 2 | 575 pantalla · 576 datos (canal, `deal`, resultado de citas) | Desarrollo ve la pestaña y el bloque 1: fija el estilo de las demás |
| 3 | 576 pantalla · 577 datos que faltan (`grupo_de_cierre`, `deals_por_dueno`, por closer) | Desarrollo ve los bloques 2 y 3 |
| 4 | 577 pantalla | Desarrollo ve la pestaña completa |

Choques conocidos, que resuelve la sesión orquestadora al integrar: `docs/metricas.md`, `docs/mcp.md`, `lib/metricas/registro.ts`,
`lib/queries/hechos/registro.ts`, `lib/queries/filtros-de-lista.ts` y los topes de `tests/consultas-por-pagina.test.ts`. El canal llega en
la ola 2: cartera y compromisos lo reciben en la 3, por `FiltroDeDeals`.

## Se acepta cuando

1. Gerencia responde las cinco preguntas desde una pestaña, sin abrir otra.
2. Cada total cuadra con su cifra del Hub, su lista y el MCP, con los mismos filtros.
3. Claro, oscuro y 375 px se leen bien, y ninguna pestaña quedó más lenta que antes.
4. A los 30 días se mira el uso; lo que nadie abre se retira.
