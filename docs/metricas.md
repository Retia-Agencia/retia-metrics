# Métricas del CRM: de dónde sale cada cifra

> **El diccionario de métricas del CRM, y el único** (desde el 15-oct; antes vivía en `docs/_archivo/hub.md` §5). Para
> cada métrica y cada dato: de qué tabla sale, qué cuenta y qué no, con qué fecha, en qué moneda, en qué función
> vive y cómo comprobarla contra la fuente. Sobre **qué hace hoy** una métrica, si el código y este documento
> discrepan, **manda el código** y este documento se corrige en el mismo cambio; sobre **qué debería hacer**, manda el
> ADR vigente, luego el ticket y al final el documento de reunión (ADR 0115, N8). Una métrica nueva entra aquí antes de llegar a una pantalla.

## 0. Reglas que valen para todas

| Regla | Qué significa | Dónde se enforza |
|---|---|---|
| El programa es frontera | Toda cifra es de UN programa. "Todos los programas" solo suma conteos, caja en USD y gasto; nunca una tasa, una meta, un costo ni el ROAS (ADR 0043, 0048) | el tipo de la consulta (`lib/queries/agregado-programas.ts`) |
| Personas, no filas | Un lead es `(programa, correo normalizado)`; el dedup vive en un índice único (ADR 0005) | `leads_programa_email_idx` |
| Fechas de Bogotá | Un instante se vuelve día con `AT TIME ZONE 'America/Bogota'` (siempre −05:00) | `lib/queries/hechos/fechas.ts`, `lib/format.ts` |
| Lo anulado no cuenta | Llamadas, deals, abonos y actividades anulados quedan fuera de toda métrica; una actividad anulada no cuenta como contacto ni gestión | `vigente()` en `lib/queries/vigente.ts`, vigilado por `tests/vigencia-centralizada.test.ts` |
| Días hábiles | Lunes a viernes; los festivos cuentan como hábiles (regla de Retia) | `lib/dias-habiles.ts` |
| Moneda a la vista | Ventas y caja en USD, pauta en COP; nada se convierte en silencio | `lib/format.ts` |
| Una sola definición | Si dos pantallas muestran la misma cifra, la cifra vive en un módulo y las dos lo importan (ADR 0024) | revisión, y los tests comparativos de cada módulo |
| Toda razón con su cobertura | Una tasa, un costo o un ROAS dice sobre qué base se midió y qué falta; con medio dato la pantalla dice "parcial" o "—" (ADR 0115 N3) | el tipo de la razón (ticket 351) |
| «Closer» tiene tres criterios | Llamadas, shows y agendas: **quien tomó la llamada**; ventas, vendido, recaudado, por cobrar y comisión: **el dueño del deal**; caja: **quien registró el abono** (o la devolución, 242). Cada ficha lo declara (`criterioDeCloser`) y el comparativo lo dice. `embudoPorCloser` y `embudoDelRango` comparten los conteos de llamadas | `conteosDeLlamadas` en `lib/queries/dashboard.ts`; `tests/closer-una-pregunta.test.ts` |
| Una cohorte vende por vez | Las ventanas de venta de dos cohortes del mismo programa no comparten ningún día (cierre inclusive); la base lo exige con `cohorts_sin_solape_de_ventas` (ADR 0123). Una venta cae en cada ciclo del deal (su cohorte derivada y los ciclos de sus SKUs, `dealEnCiclo`, ADR 0147), nunca por fecha | `EXCLUDE` en `cohorts`; `tests/cohortes-sin-solape.test.ts` |
| Periodo y cohorte son dos filtros | El **Periodo** (un atajo, un rango o **un mes concreto `AAAA-MM`**, del día 1 al último día del mes en Bogotá, ticket 400) filtra cada hecho por SU ancla de fecha (envío, agenda, cita, venta, abono); la **Cohorte** filtra por los ciclos del deal (`dealEnCiclo`: su cohorte derivada o un SKU vigente de ese ciclo, ADR 0147) en todos los hechos, y acepta varias (`?cohorte=<id>,<id>`: basta con estar en una, y el que está en dos cuenta una vez, ADR 0156), salvo el dinero: SKUs vendidos, Vendido, Recaudado, Por cobrar y Entró a caja cuentan solo las líneas de SKUs de ese ciclo y los abonos (y devoluciones) de esas líneas (`lineasDelFiltro`, 512). Un deal con Virtual C3 y Virtual C4 es una venta en las dos, pero a C4 solo le aporta el dinero de su línea C4. Los filtros de SKU siguen la misma regla; los dos se cruzan con Y. "Todas" + "Desde el inicio" es la historia del programa, y un id de otro programa se ignora. Un cruce vacío se dice ("No hubo actividad en octubre en C3"), no se pinta en ceros (ADR 0115 N5, ticket 377) | `filtroCaja`, `filtroLlamadas`, `filtroCierres`, `filtroLeads` y hermanos en `lib/queries/metricas-filtros.ts` (UN `cohorteId` en el `Alcance`); `cohorteDelHub` en `lib/queries/cohorte-del-hub.ts`; `tests/filtros-del-hub.test.ts` |
| Un solo filtro por pantalla | Sin cohorte pedida no se filtra por cohorte: la activa solo pone las fechas de «Desde el inicio» y los objetivos. Programa, cohorte, SKU y canal viajan juntos a cada lectura de deals del Hub (`FiltroDeDeals`), así la cifra y su lista son la misma población (ADR 0155) | `delFiltroDeDeals` en `lib/queries/metricas-filtros.ts`; `tests/filtros-sku-hub.test.ts` |
| Un nombre por concepto | El rótulo de cada métrica sale de un solo vocabulario, el de `overview.md` §11 (ADR 0115 N4) | guardián de rótulos (ticket 357) |

Las nueve reglas completas están en el ADR 0115.

### Conceptos: dónde vive cada uno (ADR 0115 N1)

Cada concepto tiene **una** función, y quien lo necesite la importa. La columna "Hoy" es lo que la auditoría del 30-oct
encontró; "Canónico" es a donde converge, y lo decide el ticket de la última columna. Mientras una fila tenga más de un
lugar en "Hoy", esas cifras pueden discrepar entre pantallas.

| Concepto | Hoy (auditoría 30-oct) | Canónico | Ticket |
|---|---|---|---|
| Venta (conteo y día) | ✅ una sola: `etapaVendida()` (SQL) y `esEtapaVendida` (memoria) con UNA consulta con día, `ventasConDiaEn` en `lib/queries/metricas-filtros.ts` (DA-1); la consulta gemela sin día se borró y los recorridos importan esta (`idsDeVentasEn`, `ventasDelPrograma`, hechos, ficha, Students); `cerradosEn` es otro concepto (Close date) | guardián: `tests/venta-una-definicion.test.ts` | 352 ✅, 392 ✅ |
| Cupos vendidos de la cohorte | ✅ `cuposDeLaCohorte` en `lib/queries/ventas-de-la-cohorte.ts`, sin límite inferior (DA-2); la usan Cupos, meta de hoy, Proyección y alertas | — | 352 ✅ |
| Meta de hoy y cumplimiento | ✅ `metaDeHoy` y `esperadoLineal` en `lib/dias-habiles.ts`; las importan `dashboard.ts`, `proyeccion.ts`, `metas.ts` y `alertas.ts` | — | 352 ✅ |
| Show / ocurrió | ✅ `RESULTADOS_QUE_OCURRIERON`, `ocurrio`, `ocurrioSql`, `noAsistio` y `noAsistioSql` en `lib/deals/resultados-de-llamada.ts`; las 8 envolturas se borraron | guardián N1: `tests/resultados-de-llamada.test.ts` | 353 ✅ |
| % de show y % de no show | ✅ `showPorDeal` (la cifra de Hoy, DA-3), `showPorCita` (dentro de «Cómo se calcula» y en la semana) y `noShowPorCita` como complemento nombrado (el no show por deal se retiró en el 504 con «Citas por semana», su único lector), en el mismo módulo; Pauta, el comparativo semanal y la escalera las importan | `tests/resultados-de-llamada.test.ts`, `tests/resultados-de-llamada-paridad.test.ts` | 353 ✅ · el % de show y el % de cierre viajan como `RazonConCobertura` (`razonShow`, `razonCierre`) en dashboard, Mi espacio, vista de todos y proyección (351, 9-nov); la proyección usa la razón aunque la cobertura sea parcial, pero lo dice en pantalla («parcial, N de M») y, si no hay valor, «—» con el motivo (decisión de desarrollo, 9-nov: nunca mostrar una cifra sin su cobertura) |
| Cita sin resultado | ✅ `citaVencidaSinResultado(ahora, "excluir" \| "incluir")` en `metricas-filtros.ts` (con `coalesce(fecha_agenda, fecha_llamada)`) y su gemela `citaSinResultado` en memoria; cada llamador declara si excluye negocios cerrados. Inbox y bandera del Hub: excluyen cerrados, el Inbox no sigue el periodo y la bandera sí | guardián N1 y `tests/resultados-de-llamada-paridad.test.ts` | 353 ✅ |
| Agenda | ✅ DA-4: la cita creada en el CRM, y cada reagenda es otra cita creada (`hechos/agenda.ts`); la agenda de Meta se muestra aparte con `EXPLICACION_AGENDA_CRM_VS_META` (`lib/vocabulario-metricas.ts`) | `tests/resultados-de-llamada-paridad.test.ts` | 353 ✅ |
| Llamada de un deal anulado | ✅ no cuenta en ninguna lectura de llamadas (ADR 0038, 11-nov): `llamadaSinDealAnulado(db)` en `lib/queries/llamada-sin-deal-anulado.ts`, dentro de `filtroLlamadas`, `filtroAgendasCreadas` y los hechos de agenda y cita. La llamada **suelta** (sin deal) sí cuenta. Unir el deal con `vigente` NO la saca (la vuelve suelta) | `tests/llamada-sin-deal-anulado.test.ts` (cifra y lista cuadran; guardián que exige decidir a todo archivo que una `deals` con `calls`) | 419 ✅ |
| Día de cada hecho (anclas) | ✅ `diaEnBogota`, `anclaEnvio`, `diaDeEnvio` y `diaDeCreacionDelDeal` en un solo módulo | `lib/queries/hechos/fechas.ts` | 354 |
| Registro y lead | ✅ lead: UN ancla, `fechaAnclaLead` (primera aplicación en Bogotá, sin respaldo), que escribe la ingesta al nacer el lead (`primeraAplicacion`) y que importan la métrica y la lista (`fechaDeEntradaDelLead`); el `coalesce` suelto de la lista se borró (ADR 0121). Registros: `filtroDeEnvios` en `hechos/envio.ts`, aún con el mismo nombre en pantalla | `fechaAnclaLead` para Leads; `hechos/envio.ts` para registros | 389 ✅ (lead), 354 (registros) |
| Sin UTM | ✅ `categoriaDeUtm` y su gemela `categoriaUtmSql`; `categoriaDe` borrada | `categoriaDeUtm` y `categoriaUtmSql` | 354 |
| Calendario (semana, sumar días, hábiles) | ✅ un solo módulo; `rangos.ts` queda con los presets | `lib/dias-habiles.ts` | 354 |
| Gasto convertido a USD o COP | ✅ un solo convertidor y un hecho: `gastoConvertido` (`hechos/gasto.ts`) reusa `convertirGasto` y `coberturaDeGasto`; el ROAS lo consume en vez de leer el gasto por su cuenta | `convertirMonto`/`convertirGasto` en `lib/pauta/convertir-gasto.ts` · `gastoConvertido` en `lib/queries/hechos/gasto.ts` | 351 ✅ · 355 ✅ |
| Embudo de Pauta por campaña y por canal | ✅ un cargador y una tabla: `cargarRoasDePauta` (`roas-de-pauta.ts`) expone registro, agenda, show, no show, venta, valor vendido, gasto y ROAS por campaña › conjunto › anuncio **o** por canal (par UTM, `resolverCanal`), con UNA ancla por paso. `pauta-interina.ts` borrada | `cargarRoasDePauta` en `lib/queries/roas-de-pauta.ts` | 355 ✅ |
| Caja recaudada | Abonos menos devoluciones, cada uno en SU fecha (242 D-2): una devolución resta en el día en que salió la plata y la caja del mes del pago no cambia. La definición vive en `movimientosDeCaja` (`lib/queries/metricas-filtros.ts`, una subconsulta `union all` sin idas extra a la base) y la leen `cajaRecaudada`, `cajaPorOrigen`, la caja por closer, `series-dinero.ts` (por día, 370), la lista de `metricas-con-filas.ts` (cada devolución es su propia fila, en negativo, con su motivo) y `gruposDeCajaPorCloser`. `filtroCaja` queda como la mitad de abonos: el hecho `abono` de `consultar_hechos` cuenta abonos, no caja | `movimientosDeCaja` | 361 · 411 F1 · 507 · 242 |

## 1. Los hechos: lo que se cuenta

Todas las métricas son conteos o sumas sobre estos hechos. Cada hecho tiene su módulo en `lib/queries/hechos/`,
que agrupa, filtra y lista con la **misma** consulta: la lista detrás de una cifra es la misma consulta sin agrupar.
Filtrar por cohorte usa la pertenencia al ciclo (ADR 0147: cohorte derivada o línea vigente de un SKU de ese ciclo). Agrupar por cohorte usa la misma pertenencia (`cicloDelDeal` / `agrupacionPorCiclo`, ticket 525 fase 1): un deal con SKUs de dos ciclos cae en la fila de cada uno, así que las filas pueden sumar más que el total, y cada fila es igual al Hub filtrado por esa cohorte. El abono toma el ciclo del SKU de su propia línea. Las listas siguen mostrando la cohorte derivada.

### 1.1 Envío (registro)

- **Tabla:** `submissions`, unida a `sources` (la fuente dice el programa).
- **Cuenta:** envíos **completos** (`es_parcial = false`) más los **parciales sin completar** (mismo formulario y token sin un completo), de las fuentes del programa (429). La dimensión `tipo` los separa en `completo` y `parcial`.
- **Fecha:** `submissions.fecha_envio`, en Bogotá.
- **Función:** `filtroDeEnvios` en `lib/queries/hechos/envio.ts` es el único predicado de registros/envíos;
  tanto `agrupar` como `listar` y la lista de `registros` del Hub lo usan.
- **Ojo:** un envío parcial y su completo son el mismo registro (ADR 0063): el parcial cuenta aparte solo si la persona
  nunca completó (429); si completó, cuenta el completo.
- **Verificar:** contar en el Typeform las respuestas completas del día (zona Bogotá) y comparar; los parciales sin completar
  se cuentan aparte con el filtro `tipo = parcial`.

### 1.2 Agenda

- **Tabla:** `calls`, unida a su deal (`deals`) y al envío que abrió ese deal (`deals.submission_origen_id`).
- **Cuenta:** llamadas **vigentes** del programa. Una agenda es una cita creada, no una cita ocurrida.
- **Fecha:** `calls.created_at` en Bogotá, es decir **el día en que se agendó**, no el día de la llamada.
- **Función:** `lib/queries/hechos/agenda.ts`.
- **Ojo:**
  - Una cita de Calendly o de Fluxi que quedó **suelta** en el Inbox (sin deal) sale con área `sin_envio_origen`: no cuenta
    como Paid hasta que un closer la asigna.
  - Una cita reagendada crea otra llamada, tanto desde Calendly o Fluxi como desde el CRM: la anterior conserva su fecha y la nueva cuenta como otra agenda el día en que se reagendó.
- **Verificar:** en Calendly, las citas creadas ese día en el tipo de evento del programa, contra la lista de la cifra.

### 1.3 Cita, llamada y show

- **Tabla:** `calls`.
- **Cita:** llamada vigente cuya cita cae en el rango y cuyo resultado no es `cancelada` ni `reagendada`. Ambas se
  informan aparte y no inflan "Citas". Esta exclusión vive en `citaNiCanceladaNiReagendada` y la comparten la cifra y su lista.
- **Cancelada:** llamada vigente cuya cita cae en el rango y cuyo resultado es `cancelada`.
- **Fecha:** el día de la cita, `coalesce(fecha_agenda, fecha_llamada)` en Bogotá (`fechaAnclaCall`).
- **Show:** el resultado está en `show`, `compromiso_pago`, `cerrada` o `perdida` (`ocurrio`, `lib/deals/resultados-de-llamada.ts`). **No show** es solo el resultado `no_show` (`noAsistio`): la cancelada y la cita sin marcar no lo son.
- **Tipo:** Primera, Setting, Reagenda, Seguimiento o Sin definir, calculado sobre todas las citas vigentes del deal. Una cancelada o reagendada no cuenta en Citas, pero sí determina el tipo de la siguiente. `crm_definicion.citas` y `tiposDeCitasDelDeal` son las dos implementaciones protegidas por paridad.
- **Cita pasada sin resultado:** sigue `agendada` y su hora, `coalesce(fecha_agenda, fecha_llamada)`, ya pasó (`citaVencidaSinResultado`). Es un dato que falta, no un no show. Quien la cuenta declara si excluye los negocios ya cerrados; la escalera la muestra aparte de sus escalones (353).
- **Por día:** `resultadoDeCitasPorDia` (`lib/queries/tasa-show-por-cita.ts`) reparte las Citas de cada día en Realizadas, No asistió, Sin resultado (su hora ya pasó) y Por venir, que suman exactamente Citas; canceladas y reagendadas van aparte. `agendasCreadasPorDia` da Agendadas por el día en que se creó la cita: con closer no hay cifra. Las dos series tienen fechas distintas, así que una entre la otra no es el show.
- **Función:** `lib/queries/hechos/cita.ts`, `llamadaOcurrio` en `lib/queries/metricas-filtros.ts` (que llama a `ocurrioSql`).
- **Ojo:** excluir la reagendada también mueve el % de show por cita y las tasas por persona que usan `citaDebida`:
  la cita vieja deja de ser una cita que debía ocurrir; un no show sí cuenta en el día de su cita. "Citas" y el grupo
  de tasas por persona siguen respondiendo preguntas distintas.

### 1.4 Venta

- **Tabla:** `deal_etapa_historial` unida a `deals`.
- **Cuenta:** deals vigentes, **sin cortesía**, que están **hoy** en **Abonado o Completo** (DA-1, desarrollo, 3-nov). Un
  deal es una venta una sola vez. La etapa actual la pregunta `etapaVendida()` (SQL) o `esEtapaVendida` (memoria):
  nadie más escribe esa lista (guardián).
- **Fecha:** el día de su **primer abono vigente** (ADR 0136); sin abonos, el primer día en que entró a una etapa vendida
  (Bogotá). La reversa de una venta (anular el abono que la vendió, ticket 200) la saca.
- **Función:** `ventasConDiaEn` en `lib/queries/metricas-filtros.ts` (la única consulta, 392) y
  `lib/queries/hechos/venta.ts`; los cupos de la cohorte entera, `cuposDeLaCohorte`. Los demás recorridos la importan:
  `idsDeVentasEn` (solo los deals, para `filtroCierres`, caja del día y ventas por closer) y `ventasDelPrograma` (escalera y ROAS, sin límite de fechas).
  Las gemelas en memoria (`esEtapaVendida` en la ficha, las tasas del grupo y el embudo por etapas) usan la misma lista.
  `cerradosEn` NO es venta: es la Close date (cuenta también perdidos y un perdido recuperado deja de estar cerrado).
- **Ojo:** un deal que pasa de Abonado a Cierre Perdido **deja de ser venta y cuenta como perdido** (DA-1, desarrollo,
  3-nov; en la práctica solo con una devolución, 242). Así lo cuentan Mes, Cohorte, alertas, % de cierre, escalera y
  ROAS, a la vez (352). Si una venta de octubre se pierde en noviembre, octubre baja en uno.
- **Cohorte:** los cupos vendidos antes de `fecha_inicio_ventas` cuentan para su cohorte (DA-2, desarrollo, 3-nov), igual en
  Cupos y en Proyección (`cuposDeLaCohorte`, hasta hoy).
- **Hecho `linea`:** `lib/queries/hechos/linea.ts` reparte en memoria las líneas vendidas del Hub (`lineasVendidasDelRango`, la misma lectura de Vendido y Cupos), sin una segunda consulta de venta. Medidas: `cupos` (las que ocupan cupo), `lineas` (todas) y `vendido` (USD de todas, centavos al final). Dimensiones: `dia`, `semana`, `mes`, `dueno` (el del deal, solo para quien ve al equipo comercial), `cohorte` (la del SKU de la línea, no la del deal) y los filtros de SKU. Lo lee `consultar_hechos`.
- **Hecho `deal`:** `lib/queries/hechos/deal.ts` agrupa, cuenta y lista los deals creados. Su población es `filtroDealsCreados` (vigentes del programa, cortesías incluidas) y su día, el del envío que abrió el deal (`fechaAnclaDealCreado`), no el de la importación. Medida: `deals`. Dimensiones: `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `dueno` (solo para quien ve al equipo comercial), `cohorte`, `etapa` (la de hoy) y los filtros de SKU. La suma de sus canales es Deals creados: «Sin UTM» y «Sin envío de origen» son dos grupos. Lo lee `consultar_hechos`.

### 1.5 Abono (caja recaudada)

- **Tabla:** `abonos`.
- **Cuenta:** abonos vigentes del programa, cada uno atribuido a su línea.
- **Fecha:** `abonos.fecha` (la fecha del pago, no la del registro).
- **Moneda:** USD en la app; la base acepta COP o USD (ADR 0124, `CHECK` de la migración 0126). Un abono en COP deja el saldo de su venta sin calcular, nunca lo resta contra dólares.
- **Pesos del comprobante (ADR 0161):** si el pago se cobró en pesos, `abonos.monto_cop` guarda los del comprobante y `monto` los USD con los que cuenta (los teclea el closer). Ventas, saldo, caja y metas solo suman `monto`; los pesos solo se guardan y se muestran, y los pesos entre los USD deben dar de 1.000 a 10.000 por dólar (`lib/abonos/cobro-en-cop.ts`).
- **Función:** `movimientosDeCaja` (abonos y devoluciones) y `cajaRecaudada`; lo abonado y el saldo de un deal, en `lib/queries/saldo.ts`, son netos: abonos menos devoluciones vigentes de sus líneas.
- **Devoluciones (242):** una devolución (`devoluciones`) es plata que entró y salió, no un abono anulado. **Resta de la caja en su fecha** (D-2), con los mismos ejes que el abono: programa, cohorte y SKU por su línea, canal por su deal, y por closer a **quien registró la devolución**. La lista de «Entró a caja» la muestra como su propia fila, con monto negativo, fecha, motivo y quién, y la suma de la lista cuadra con la cifra. Ventas no la lee: una devolución total pasa el deal a Cierre Perdido y la regla vigente ya lo saca de ventas (decisión de desarrollo, 19-dic). La comisión sí: resta en la fecha de la devolución, como la caja (ADR 0165).
- **Hecho:** `lib/queries/hechos/abono.ts` (411 F1) agrupa, cuenta y lista los ABONOS (brutos, la definición `crm_definicion.abonos`) sobre `filtroCaja` y suma con `sumaDeAbonos` (`saldo.ts`), siempre separada por moneda: nunca suma COP con USD. Dimensiones: `dia`, `semana`, `mes`, `moneda`, `plataforma`, `registrado_por`, `dueno`, `cohorte`; `dueno` y `registrado_por` solo para quien ve el trabajo del equipo comercial. Lo lee `consultar_hechos` del MCP.
- **Ojo:** caja y ventas son métricas separadas: un abono no es una venta ni al revés (ADR 0013).
- **Caja sin abonos = 0 (D-3, 18-nov; ADR 0115 N5):** `cajaRecaudada` (y la caja por closer y la lista de «Entró a caja») devuelve **una fila de la moneda del programa (`MONEDA_DE_CAJA`, USD) con 0** cuando no hay abonos; una suma sin filas es 0, no «—» ni «sin datos». El vacío lo decide solo `cajaConMonedaDelPrograma` (`lib/queries/dashboard.ts`); ninguna pantalla ni el MCP lo reinventa. Guardián: la regla de lint en `eslint.config.mjs` (falla si una pantalla pregunta `caja.length`, fabrica `USD 0` a mano o escribe su texto de vacío).

### 1.6 Gasto de pauta (días cerrados)

- **Tabla:** `gasto_pauta`, una fila por anuncio y día.
- **Origen:** la API de Meta (`insights`, `level=ad`, `time_increment=1`, campos `spend` y `conversions`),
  con el usuario de sistema `retia-insights` (solo lectura). La cuenta publicitaria dice el programa
  (`cuentas_publicitarias.program_id`): **todo el gasto de una cuenta va a un solo programa**.
- **Cuándo se escribe:** el cron `/api/cron/pauta` todos los días a las 6:00 de Bogotá
  (`vercel.json`, `0 11 * * *` UTC), reescribiendo **los últimos 7 días** (Meta corrige días pasados); un día que
  Meta corrigió a cero vuelve a cero.
- **Fecha:** el día que reporta Meta en la zona de la cuenta (todas están en `America/Bogota`).
- **Moneda:** la de la cuenta (COP o USD), guardada tal cual; cualquier otra la rechaza la base (ADR 0124).
- **Funciones:** `lib/pauta/sincronizar.ts` (lee Meta), `registrarGasto` en `lib/pauta/gasto.ts` (único escritor).
- **Hecho:** `lib/queries/hechos/gasto.ts`. `gastoConvertido` es el gasto en UNA moneda con su cobertura (lo consume el ROAS); `agrupar`, `contarGrupos` y `listar` (411 F1) dan el gasto Paid (`esGastoPaid`) **en su moneda nativa**, siempre separado por moneda y sin convertir, para `consultar_hechos` del MCP. Dimensiones: `dia`, `semana`, `mes`, `moneda`, `objeto_de_pauta`, `cuenta_meta` (416: la cuenta de Meta del objeto del gasto, `cuentaDelGasto`; nula en el gasto cargado a mano).
- **También:** gasto manual (`origen = manual`) con un área; solo el de área `paid` entra al costo por agenda.
- **Ojo:** un anuncio que no está en el árbol del programa (`pauta_objetos`) se omite y se cuenta en "omitidas".
- **Verificar:** en el Ads Manager de la cuenta, el gasto del día por anuncio contra `gasto_pauta`.

### 1.7 Gasto del día en curso (fotos)

- **Tabla:** `fotos_pauta`, una foto por campaña y momento.
- **Origen:** la misma API de Meta, solo el día de hoy. Se toma cuando Juanito pregunta por el semáforo o cuando
  alguien abre el Hub, como mucho una foto cada 20 minutos (`MINUTOS_ENTRE_FOTOS`).
- **Cuenta:** para un momento dado, la **última foto de cada campaña** tomada hasta ese momento.
- **Función:** `lib/pauta/dia-en-curso.ts`; la lectura, `costoDesdeFotos` en `lib/semaforo/costo-por-agenda.ts`.
- **Ojo:** el gasto de hoy no está en `gasto_pauta` hasta el cron del día siguiente.

### 1.8 TRM

- **Tabla:** `tasas_cambio`, cargada de datos.gov.co (`32sa-8pi3`, la TRM oficial).
- **Uso:** convertir a COP el gasto de una cuenta en USD con la tasa vigente **ese día**, y sugerir los USD de un abono cobrado en pesos (el closer los confirma; ADR 0161).
- **Función:** `tasasDelRango` en `lib/trm/consultar.ts` (la tasa de cada día de un rango, con sus faltantes y la etiqueta).
- **Ojo:** si falta la TRM de un día, esas filas en USD **no se suman** y la cifra lo dice con una nota
  ("Sin TRM del ...: N filas en USD no se sumaron"). Nunca se inventa una tasa.

### 1.9 Agendas según Meta

- **Origen:** el mismo `insights`, la conversión `offsite_conversion.fb_pixel_custom.invitee_meeting_scheduled`
  (`gasto_pauta.agendas_meta`, `fotos_pauta.agendas_meta`).
- **Uso:** **control**, nunca el costo oficial (H-4 de `docs/_archivo/hub.md`, ADR 0088). Sirve para ver la diferencia
  contra el CRM. Desde el 414 es fila propia de Tráfico en la tabla de Pauta («Agendas de Meta», `cargarPautaSemanal`):
  el mismo número que divide el costo según Meta de esa columna (solo campañas de agenda, D-2).
- **Por qué difieren (medido el 15-oct, ComunicArte, agendas creadas del 9 al 13-oct):**

  | Fuente | Agendas |
  |---|---|
  | Calendly (citas creadas, activas y canceladas) | la referencia |
  | CRM, todas las áreas | igual, una por cita de Calendly |
  | CRM, Paid (por el UTM del envío que abrió el deal) | cerca de dos tercios |
  | CRM, no Paid | el resto: la mitad `direct / organic` (campaña `direct`), la otra mitad de Instagram de las creadoras (linktree, manychat, stories) |
  | Meta (`invitee_meeting_scheduled`) | casi todas |

  - El total del CRM es confiable: coincide uno a uno con Calendly.
  - Meta se atribuye casi todas las citas, incluidas las que entraron por enlaces orgánicos. El pixel
    se dispara en toda cita del sitio, y Meta la cuenta como suya si la persona vio o tocó un anuncio en su ventana
    de atribución, aunque haya entrado por el Instagram de la creadora. No se puede revisar persona por persona.
  - El CRM solo cuenta como Paid la agenda cuyo formulario llegó con un UTM de anuncio. Es el piso: no cuenta a
    quien vio un anuncio y entró después por otro enlace.
  - Ninguna llegó sin UTM: la plantilla vieja de Meta (`facebook / cpc`) también cuenta como Paid. La
    plantilla solo decide si se sabe **qué anuncio** trajo la agenda, no si cuenta como pauta.
  - Ninguna agenda "se pierde" del CRM: lo que puede quedar mal es la **etiqueta** (orgánica cuando era de pauta).
  - **Lo que no se sabe:** de dónde sale el enlace `utm_source=direct&utm_medium=organic&utm_campaign=direct`.
    Si está dentro del recorrido de un anuncio (una landing, un mensaje automático), esas agendas son de
    pauta y se están perdiendo; se le preguntó a Pauta (15-oct).

### 1.10 Casos borde: qué cuenta cada cifra

Ninguna consulta mira cómo nació la cita (Calendly, Fluxi, creada a mano o reagendada desde el CRM): toda fila vigente de `calls` entra.
«Persona» es un deal. Las tasas son % de show y % de cierre por persona (`lib/queries/tasas-del-grupo.ts`, ADR 0079).

| La cita… | Agendadas (día en que se creó) | Citas (día de la cita) | Realizadas | Tasas por persona |
|---|---|---|---|---|
| se marcó show, compromiso de pago, cerrada o perdida | sí | sí | sí | suma en asistieron y en el total |
| no show | sí | sí | no | solo en el total |
| cancelada | sí | no, se informa aparte | no | solo en el total |
| reagendada (la vieja) | sí | no, se informa aparte | no | no: la representa la nueva |
| reagendada (la nueva) | sí, el día en que se reagendó | sí, en su propio día | según su resultado | según su resultado |
| todavía no es su hora | sí | sí, «por venir» | no | no |
| ya pasó y nadie la marcó | sí | sí, «sin resultado» | no | fuera del total; baja la cobertura y con más de 10 % la tasa dice «parcial» |
| no tiene deal (suelta) | sí | sí, salvo con filtro de cohorte o SKU | según su resultado | no |
| es de un deal de cortesía | sí | sí | según su resultado | no |
| se marcó show antes de su hora | sí | sí | sí | no, hasta que llegue su hora |
| está anulada, o su deal lo está | no | no | no | no |
| es la segunda del mismo deal en el periodo | sí, otra | sí, otra | según su resultado | la persona cuenta una vez; su closer es quien tomó el último show |
| su deal tiene SKUs de C3 y de C4 | una vez sin filtro o con las dos; también con cada una | igual | igual | igual |

| La venta… | Ventas | Vendido, Recaudado, Por cobrar | Entró a caja |
|---|---|---|---|
| tiene abonos | el día de su primer abono vigente, aunque sea anterior al deal | cada línea, en su día: su primer abono o, sin abono propio, el de la venta (o el día en que se agregó, si fue después) | cada abono, el día de su fecha |
| está en Abonado o Completo sin abonos | el día en que entró a esa etapa | solo las líneas con cupo | nada |
| tiene dos SKUs | una | las dos líneas | los abonos de las dos |
| suma otro SKU en un mes posterior | una, en el mes de su primer abono | cada línea en su mes; en la lista de Ventas, en cambio, cada venta muestra su valor completo | cada abono, el día de su fecha |
| tiene dos SKUs y se filtra por la cohorte de uno | una | solo la línea de esa cohorte | solo los abonos de esa línea |
| se capturó semanas después del pago | en el periodo del pago | igual | en el periodo del pago |
| perdió su único abono (se anuló) | no; la etapa se devuelve | no | no |
| pasó de Abonado a Cierre Perdido | no, y sale también del mes en que se vendió | no | sí: la plata entró |
| es cortesía | no | no | nada: no tiene pagos |
| tiene un abono en COP | sí | queda fuera de Recaudado y Por cobrar, y se avisa | aparte, en su moneda |
| se pagó de más | sí | el exceso se muestra aparte, no resta deuda de otra venta | completo |

**Closer, con tres criterios:** citas y realizadas, quien tomó la llamada; ventas y dinero vendido, el dueño del deal; caja, quien
registró el abono o la devolución. Con filtro de closer, Agendadas no responde: una reserva no es de nadie todavía (`filtroAgendasCreadas`).

## 2. El origen: a qué área pertenece cada cosa

Una agenda, una cita y una venta heredan el origen del **envío que abrió su deal**. La regla es una sola, en dos
gemelas que se prueban iguales: `resolverCanal` (`lib/atribucion/canal.ts`) y `areaSql`
(`lib/atribucion/canal-sql.ts`). En orden:

| Área | Cuándo |
|---|---|
| Paid | el envío trae un id de Meta (`utm_id`, `ad_id`, `adset_id` o `campaign_id`) que existe en el árbol del programa, **o** `utm_medium` es `cpc`, `paid_social` o `paid` |
| Referidos | `utm_medium = referido` (el link de captación de un closer) |
| Orgánico | trae `utm_source` o `utm_medium`, y no es nada de lo anterior |
| Sin UTM | no trae ninguno de los dos |
| Sin envío de origen | la llamada o la venta no tiene deal o su deal no tiene envío (p. ej. una cita suelta en el Inbox, o quien entró por Fluxi sin llenar un formulario) |

- Los valores se comparan sin mayúsculas ni espacios de más; una macro sin expandir (`{{campaign.name}}`) cuenta
  como ausente.
- **Canal:** la primera palabra de `utm_source`, con alias (`ig` = instagram, `fb` = facebook); **cuenta**: el
  resto (`instagram creador_b` = Instagram · creador B).
- El área **no se guarda**: se calcula al leer, así que cambiar la regla reclasifica hacia atrás.
- **«Ver solo › Canal» en Pauta (420 fase 3, decisión de desarrollo del 18-nov) es la plataforma de origen del registro, o sea el
  ÁREA de esta tabla** (Meta = Paid, Orgánico, Referidos, Sin UTM), no el canal compuesto de arriba. Un deal pertenece al corte
  por el área de su envío de origen (`areaDeLosEnvios`, la misma decisión del emparejador). Canal Meta es todo el gasto y todos
  los registros de Paid, o sea la lectura sin corte con su rótulo. Con otra plataforma lo que sale de deals y envíos (agendas,
  ventas, vendido, tasas de Comercial, listas, CSV, gráfica) se filtra por el área, y lo que sale del gasto de Meta (inversión, CAC,
  profit, ROAS, CPM, CTR, llegada, conversión, frecuencia, agendas de Meta y costos según Meta) dice «No disponible para este
  corte: el gasto solo existe para Meta» (`esCanalSinGasto`), nunca un 0. El gasto cargado a mano no tiene plataforma conocida:
  entra en Canal › Meta solo porque este es la lectura sin corte.

Las cifras de Hub › Origen son:

| Figura | Definición | Función |
|---|---|---|
| Registros y agendas por canal y par UTM | registros completos y llamadas vigentes creadas en el rango, atribuidas al envío que abrió su deal; los pares se agrupan bajo su área y canal | `origenDelPrograma` |
| Sin UTM | envíos del rango cuya regla resulta `sin_utm`; siempre se muestra con conteo y porcentaje | `origenDelPrograma` |
| Macros sin expandir | envíos del rango con al menos un UTM centinela `{{…}}`; siempre se muestra con conteo y porcentaje | `origenDelPrograma` |
| Nuevo | el par se vio por primera vez entre hoy y los seis días anteriores | `origenDelPrograma` |
| Plantillas por cuenta | anuncios activos por cuenta con plantilla vieja, de Pauta, otra o sin id de anuncio | `origenDelPrograma` |
| Traza Paid | distribución N3, N2 y N1 de los envíos Paid del rango (el universo son envíos, no ventas) | `origenDelPrograma` |

## 3. Métricas

Leyenda de estado, solo dos valores: ✅ en producción y con su ticket cerrado · 🟡 definida, sin construir o con su
ticket abierto (con su número). Los colores 🟢 🟡 🔴 ⚪ de §3.3 son del semáforo, no un estado.

### 3.0 Fichas de los conceptos registrados

> Generado desde el registro tipado (`lib/metricas/registro.ts`, ADR 0120) con `npm run docs:metricas`: no se edita a mano
> y un test falla si está desactualizado. Solo trae los conceptos que ya tienen ficha; el resto sigue en las tablas de
> abajo y en `lib/metricas/pendientes.ts`. La **fórmula en prosa** de cada uno sigue escrita a mano en §3.1.

<!-- registro:inicio (generado por `npm run docs:metricas`; no editar a mano) -->
| Concepto | Tipo | Unidad · moneda | Se ubica por | ¿Se suma entre programas? | Cobertura | Dimensiones | Vigencia | Función | Listas |
|---|---|---|---|---|---|---|---|---|---|
| Envíos (completos y parciales) (`registros`) | simple | personas | fecha del envío | sí | — | `tipo`, `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `campana`, `fuente`, `utm_source`, `utm_medium`, `categoria` |  | `filtroDeEnvios` (`lib/queries/hechos/envio.ts`) | `registros` |
| Agendadas (`agendadas`) | simple | citas | fecha de creación de la cita | sí | — | `dia`, `semana`, `mes`, `hora`, `area`, `canal`, `cuenta`, `utm_source`, `utm_medium`, `categoria`, `tiene_envio`, `dueno`, `cohorte`, `etapa` | `calls` | `agrupar` (`lib/queries/hechos/agenda.ts`) | `agendas_creadas` |
| Citas (`citas`) | simple | citas | hora de la cita (agenda, o la llamada si no tiene) | sí | — | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `dueno`, `cohorte`, `etapa`, `ocurrio`, `resultado`, `tipo` | `calls` | `agrupar` (`lib/queries/hechos/cita.ts`) | `agendas`, `citas_debidas`, `citas_sin_marcar`, `agendas_futuras` |
| Realizadas (`shows`) | simple | citas | hora de la cita (agenda, o la llamada si no tiene) | sí | — | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `dueno`, `cohorte`, `etapa` | `calls` | `ocurrioSql` (`lib/deals/resultados-de-llamada.ts`) · gemela `ocurrio` (`lib/deals/resultados-de-llamada.ts`) | `shows` |
| No asistió (`no_asistio`) | simple | citas | hora de la cita (agenda, o la llamada si no tiene) | sí | — | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `dueno`, `cohorte`, `etapa` | `calls` | `noAsistioSql` (`lib/deals/resultados-de-llamada.ts`) · gemela `noAsistio` (`lib/deals/resultados-de-llamada.ts`) | `no_shows` |
| Personas que asistieron (`asistencia`) | razon de `shows` y `no_asistio` | % | hora de la cita (agenda, o la llamada si no tiene) | no | razón con cobertura |  | `calls`, `deals` | `grupoDeCitas` (`lib/queries/tasas-del-grupo.ts`) · gemela `showPorDeal` (`lib/deals/resultados-de-llamada.ts`) | `grupo_pendientes`, `grupo_sin_show` |
| Se conectó sin confirmar (`show_sin_confirmar`) | razon de `shows` y `no_asistio` | % | hora de la cita (agenda, o la llamada si no tiene) | no | razón con cobertura |  | `calls`, `deals` | `confirmadaAntesDeLaCitaSql` (`lib/deals/confirmacion-de-cita.ts`) · gemela `calcularTasasDelGrupo` (`lib/queries/tasas-del-grupo.ts`) | — |
| Compraron tras asistir (`cierre_de_ventas`) | razon de `ventas` y `shows` | % | hora de la cita (agenda, o la llamada si no tiene) | no | razón con cobertura |  | `calls`, `deals` | `grupoDeCitas` (`lib/queries/tasas-del-grupo.ts`) · gemela `calcularTasasDelGrupo` (`lib/queries/tasas-del-grupo.ts`) | `grupo_shows` |
| Ventas (`ventas`) | simple | deals | día de su primer pago (abono vigente más antiguo; sin abono, el día de su entrada a Abonado o Completo) | sí | — | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `dueno`, `cohorte`, `grupo_de_cierre` | `deals` | `ventasConDiaEn` (`lib/queries/metricas-filtros.ts`) · gemela `esEtapaVendida` (`lib/deals/etapas.ts`) | `cierres` |
| SKUs vendidos (`skus_vendidos`) | simple | líneas | día de la línea (primer abono vigente propio; sin abono propio, el día de la venta del deal, o el día en que se agregó la línea si fue después) | sí | — | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `dueno`, `cohorte` | `deals`, `deal_lineas`, `abonos` | `lineasVendidasDelRango` (`lib/queries/dashboard.ts`) · gemela `esLineaVendida` (`lib/deals/linea-vendida.ts`) | `skus_vendidos` |
| Cupos vendidos (`cupos_vendidos`) | derivada de `skus_vendidos` | cupos | día de la línea (primer abono vigente propio; sin abono propio, el día de la venta del deal, o el día en que se agregó la línea si fue después) | sí | — |  | `deals`, `deal_lineas`, `abonos` | `leerCuposVendidos` (`lib/queries/ventas-de-la-cohorte.ts`) · gemela `esLineaVendida` (`lib/deals/linea-vendida.ts`) | — |
| Llevamos (`llevamos`) | derivada de `skus_vendidos` | cupos | día de la línea (primer abono vigente propio; sin abono propio, el día de la venta del deal, o el día en que se agregó la línea si fue después) | sí | — |  | `deals`, `deal_lineas`, `abonos` | `cuposDeLaCohorte` (`lib/queries/ventas-de-la-cohorte.ts`) · gemela `esLineaVendida` (`lib/deals/linea-vendida.ts`) | — |
| Vendido (`vendido`) | simple | dinero · USD | día de la línea (primer abono vigente propio; sin abono propio, el día de la venta del deal, o el día en que se agregó la línea si fue después) | sí | excluye y cuenta aparte | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `dueno`, `cohorte` | `deals`, `deal_lineas`, `abonos` | `dineroDeVentas` (`lib/queries/dinero-de-ventas.ts`) · gemela `esLineaVendida` (`lib/deals/linea-vendida.ts`) | `contratado` |
| Recaudado (`recaudado`) | simple | dinero · USD | día de la línea (primer abono vigente propio; sin abono propio, el día de la venta del deal, o el día en que se agregó la línea si fue después) | sí | excluye y cuenta aparte | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `dueno`, `cohorte` | `deals`, `deal_lineas`, `abonos`, `devoluciones` | `dineroDeVentas` (`lib/queries/dinero-de-ventas.ts`) · gemela `esLineaVendida` (`lib/deals/linea-vendida.ts`) | — |
| Por cobrar (`por_cobrar`) | derivada de `vendido` y `recaudado` | dinero · USD | día de la línea (primer abono vigente propio; sin abono propio, el día de la venta del deal, o el día en que se agregó la línea si fue después) | sí | excluye y cuenta aparte | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `dueno`, `cohorte` | `deals`, `deal_lineas`, `abonos`, `devoluciones` | `dineroDeVentas` (`lib/queries/dinero-de-ventas.ts`) · gemela `esLineaVendida` (`lib/deals/linea-vendida.ts`) | — |
| Entró a caja (`entro_a_caja`) | simple | dinero · USD · COP | fecha del abono | sí | — | `dia`, `semana`, `mes`, `dueno`, `cohorte`, `moneda` | `abonos`, `devoluciones` | `movimientosDeCaja` (`lib/queries/metricas-filtros.ts`) | `caja` |
| Comisión (`comision`) | derivada de `entro_a_caja` | dinero · USD | fecha del abono | no | excluye y cuenta aparte | `dia`, `semana`, `mes`, `dueno`, `cohorte`, `moneda` | `abonos`, `devoluciones`, `deal_lineas`, `deals` | `comisionesPorCloser` (`lib/queries/comision.ts`) · gemela `comisionDelMovimiento` (`lib/comision/regla.ts`) | — |
| Leads (`leads`) | simple | personas | día de su primera aplicación (Bogotá) | sí | — | `cohorte` |  | `filtroLeads` (`lib/queries/metricas-filtros.ts`) · gemela `primeraAplicacion` (`lib/ingesta/ingerir.ts`) | `leads` |
| Sin resultado (`citas_pendientes`) | simple | citas | hora de la cita (agenda, o la llamada si no tiene) | sí | — |  | `calls`, `deals` | `citaVencidaSinResultado` (`lib/queries/metricas-filtros.ts`) · gemela `citaCuentaComoPorMarcar` (`lib/deals/resultados-de-llamada.ts`) | `sin_resultado` |
| Citas del día (`citas_del_dia`) | derivada de `citas` | citas | hora de la cita (agenda, o la llamada si no tiene) | sí | — |  | `calls` | `embudoDelRango` (`lib/queries/dashboard.ts`) | — |
| Confirmadas (`citas_confirmadas`) | derivada de `citas` | citas | hora de la cita (agenda, o la llamada si no tiene) | sí | — |  | `calls` | `conteosDeLlamadas` (`lib/queries/dashboard.ts`) | `agendas` |
| Canceladas (`citas_canceladas`) | simple | citas | hora de la cita (agenda, o la llamada si no tiene) | sí | — |  | `calls` | `embudoDelRango` (`lib/queries/dashboard.ts`) | `canceladas` |
| % de show por cita (`show_por_cita`) | derivada de `shows` y `citas` | % | hora de la cita (agenda, o la llamada si no tiene) | no | excluye y cuenta aparte |  | `calls` | `showPorCitaDelRango` (`lib/queries/tasa-show-por-cita.ts`) · gemela `showPorCita` (`lib/deals/resultados-de-llamada.ts`) | `shows` |
| Ventas sobre llamadas (`ventas_sobre_llamadas`) | derivada de `ventas` y `shows` | % | día de su primer pago (abono vigente más antiguo; sin abono, el día de su entrada a Abonado o Completo) | no | razón con cobertura |  | `calls`, `deals` | `cifrasDelDia` (`lib/hub/cifras-de-comercial.ts`) | `cierres` |
| Ventas sobre citas (`ventas_sobre_citas`) | derivada de `ventas` y `citas` | % | día de su primer pago (abono vigente más antiguo; sin abono, el día de su entrada a Abonado o Completo) | no | razón con cobertura |  | `calls`, `deals` | `cifrasDelDia` (`lib/hub/cifras-de-comercial.ts`) | `cierres` |
| Personas con cita que compraron (`cita_a_venta`) | derivada de `asistencia` y `cierre_de_ventas` | % | hora de la cita (agenda, o la llamada si no tiene) | no | razón con cobertura |  | `calls`, `deals` | `grupoDeCitas` (`lib/queries/tasas-del-grupo.ts`) · gemela `calcularTasasDelGrupo` (`lib/queries/tasas-del-grupo.ts`) | — |
| Objetivo (`meta`) | parametro | cupos | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | no | — | `cohorte` |  | `leerCohortesYCupos` (`lib/queries/metas.ts`) | — |
| Objetivo de la cohorte (`objetivo_cohorte`) | parametro | cupos | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | no | — | `cohorte` |  | `leerCohortesYCupos` (`lib/queries/metas.ts`) | — |
| Objetivo de leads (`objetivo_de_leads`) | parametro | personas | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | no | — |  |  | `metaDeLeads` (`lib/queries/proyeccion.ts`) | — |
| Días para medir el ritmo (`dias_del_ritmo`) | parametro | días hábiles | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | no | — |  |  | `ventanaRitmoDeUrl` (`lib/queries/proyeccion.ts`) | — |
| Mínimo para confiar en una tasa (`citas_minimas`) | parametro | personas | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | no | — |  |  | `alcanzaMuestra` (`lib/queries/proyeccion.ts`) | — |
| Objetivo del mes (`objetivo_mes`) | derivada de `objetivo_cohorte` | cupos | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | no | — | `cohorte`, `mes` |  | `armarMetasDelMes` (`lib/queries/metas.ts`) | — |
| Objetivo de la semana (`objetivo_semana`) | derivada de `objetivo_mes` y `llevamos` | cupos | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | no | — | `mes` |  | `armarMetasDelMes` (`lib/queries/metas.ts`) | — |
| Esperado a hoy (`esperado_a_hoy`) | derivada de `objetivo_cohorte` | cupos | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | no | — | `cohorte` |  | `esperadoLineal` (`lib/dias-habiles.ts`) | — |
| Faltan (`faltan`) | derivada de `objetivo_cohorte` y `llevamos` | cupos | día de la línea (primer abono vigente propio; sin abono propio, el día de la venta del deal, o el día en que se agregó la línea si fue después) | no | — | `cohorte` | `deals`, `deal_lineas`, `abonos` | `leerProyeccion` (`lib/queries/proyeccion.ts`) | — |
| Por día hábil (`por_dia_habil`) | derivada de `faltan` | cupos | día de la línea (primer abono vigente propio; sin abono propio, el día de la venta del deal, o el día en que se agregó la línea si fue después) | no | — | `cohorte` | `deals`, `deal_lineas`, `abonos` | `metaDeHoy` (`lib/dias-habiles.ts`) | — |
| Objetivo del día (`objetivo_del_dia`) | derivada de `objetivo_mes` y `llevamos` | cupos | día de la línea (primer abono vigente propio; sin abono propio, el día de la venta del deal, o el día en que se agregó la línea si fue después) | no | — | `cohorte` | `deals`, `deal_lineas`, `abonos` | `metaDeHoy` (`lib/dias-habiles.ts`) | — |
| Proyección (`proyeccion`) | derivada de `llevamos` y `faltan` | cupos | día de la línea (primer abono vigente propio; sin abono propio, el día de la venta del deal, o el día en que se agregó la línea si fue después) | no | razón con cobertura | `cohorte` | `deals`, `deal_lineas`, `abonos` | `leerProyeccion` (`lib/queries/proyeccion.ts`) | — |
| Leads que hacen falta (`leads_que_hacen_falta`) | derivada de `objetivo_cohorte` y `asistencia` y `cierre_de_ventas` | personas | día de la línea (primer abono vigente propio; sin abono propio, el día de la venta del deal, o el día en que se agregó la línea si fue después) | no | razón con cobertura | `cohorte` | `deals`, `deal_lineas`, `abonos`, `calls` | `leerProyeccion` (`lib/queries/proyeccion.ts`) | — |
| Deals (completo) (`deals_desde_completo`) | simple | deals | fecha del envío | sí | — | `dia`, `semana`, `mes`, `cohorte` | `deals` | `filtroDealsDesde` (`lib/queries/metricas-filtros.ts`) | `deals_desde_completo` |
| Deals (parcial) (`deals_desde_parcial`) | simple | deals | fecha del envío | sí | — | `dia`, `semana`, `mes`, `cohorte` | `deals` | `filtroDealsDesde` (`lib/queries/metricas-filtros.ts`) | `deals_desde_parcial` |
| Ventas con caja (`cupos_con_caja`) | derivada de `ventas` y `entro_a_caja` | deals | fecha del abono | sí | — | `dia`, `semana`, `mes`, `dueno`, `cohorte` | `deals`, `abonos` | `leerSeriesDeDinero` (`lib/queries/series-dinero.ts`) | — |
| Ventas por escalón (`ventas_por_escalon`) | derivada de `ventas` y `shows` | deals | día de su primer pago (abono vigente más antiguo; sin abono, el día de su entrada a Abonado o Completo) | no | — | `dia`, `semana`, `cohorte`, `escalon` | `deals`, `calls`, `abonos` | `escalonDeDeal` (`lib/queries/escalera.ts`) | `escalera` |
| Embudo comercial (`embudo_comercial`) | simple | deals | fecha del envío | no | — | `dia`, `semana`, `mes`, `cohorte` | `deals`, `calls` | `cargarEmbudoComercial` (`lib/queries/embudo-comercial.ts`) | `embudo_comercial_creados`, `embudo_comercial_agendaron`, `embudo_comercial_shows`, `embudo_comercial_compraron` |
| Conversión por etapa (`conversion_por_etapa`) | simple | deals | fecha del envío | no | — | `etapa`, `cohorte` | `deals`, `deal_actividades` | `calcularEmbudoEtapas` (`lib/queries/embudo-etapas.ts`) | `etapa_entraron`, `etapa_paso`, `etapa_siguen`, `etapa_perdidos` |
| Días en la etapa (`tiempo_en_etapa`) | derivada de `conversion_por_etapa` | días hábiles | fecha del envío | no | — | `etapa`, `cohorte` | `deals`, `deal_actividades` | `calcularEmbudoEtapas` (`lib/queries/embudo-etapas.ts`) | `etapa_tiempo` |
| Días de la cita al pago (`dias_cita_a_pago`) | derivada de `ventas_por_escalon` | días hábiles | hora de la cita (agenda, o la llamada si no tiene) | no | — | `cohorte`, `escalon` | `deals`, `calls`, `abonos` | `resumirEscalera` (`lib/queries/escalera.ts`) | — |
| Perdidos por motivo (`perdidos_por_motivo`) | simple | deals | fecha del envío | sí | — | `cohorte` | `deals` | `calcularEmbudoEtapas` (`lib/queries/embudo-etapas.ts`) | — |
| Ticket perdido (`ticket_perdido`) | simple | dinero · USD | fecha del envío | sí | excluye y cuenta aparte | `cohorte` | `deals` | `calcularEmbudoEtapas` (`lib/queries/embudo-etapas.ts`) | — |
| Cita pasada sin resultado (`escalera_sin_resultado`) | derivada de `ventas_por_escalon` | deals | hora de la cita (agenda, o la llamada si no tiene) | sí | — | `dia`, `semana`, `cohorte`, `escalon` | `deals`, `calls` | `escalonDeDeal` (`lib/queries/escalera.ts`) | — |
| Grupo de citas (`grupo_de_citas`) | simple | deals | hora de la cita (agenda, o la llamada si no tiene) | sí | — |  | `deals`, `calls` | `grupoDeCitas` (`lib/queries/tasas-del-grupo.ts`) | `grupo_citas` |
| Con show y vendidos hoy (`con_show_y_vendidos_hoy`) | derivada de `grupo_de_citas` y `shows` y `ventas` | deals | hora de la cita (agenda, o la llamada si no tiene) | sí | — |  | `deals`, `calls` | `grupoDeCitas` (`lib/queries/tasas-del-grupo.ts`) | `grupo_vendidos` |
| Realizadas sin Grain (`realizadas_sin_grain`) | simple | citas | hora de la cita (agenda, o la llamada si no tiene) | sí | — | `dia`, `semana`, `mes`, `dueno`, `cohorte` | `calls` | `showsSinGrain` (`lib/queries/sin-grain.ts`) | `shows_sin_grain` |
| Realizadas sin valor vendido (`realizadas_sin_valor_vendido`) | simple | deals | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | sí | — | `etapa`, `cohorte` | `deals` | `sinValorVendido` (`lib/queries/banderas-del-pulso.ts`) · gemela `filtroAtendidos` (`lib/queries/banderas-del-pulso.ts`) | `atendidos_sin_valor` |
| Realizadas sin Grain a hoy (`realizadas_sin_grain_a_hoy`) | simple | deals | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | sí | — | `etapa`, `cohorte` | `deals`, `calls` | `conLlamadaSinGrain` (`lib/queries/banderas-del-pulso.ts`) · gemela `esAtendidaSinGrain` (`lib/queries/sin-grain.ts`) | `atendidos_sin_grain` |
| Cierre perdido con pagos (`cierre_perdido_con_pagos`) | simple | deals | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | sí | — | `etapa`, `cohorte` | `deals`, `abonos` | `filtroPerdidosConPagos` (`lib/queries/banderas-del-pulso.ts`) · gemela `conAbonoVigente` (`lib/queries/banderas-del-pulso.ts`) | `perdidos_con_pagos` |
| Compromisos verbales (`compromisos_verbales`) | simple | deals | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | sí | — | `cohorte`, `dueno` | `deals` | `compromisosVerbales` (`lib/queries/compromisos-verbales.ts`) · gemela `compromisoVencido` (`lib/queries/compromisos-verbales.ts`) | `compromisos_verbales` |
| Por cobrar hoy (`por_cobrar_hoy`) | simple | dinero · USD | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | sí | excluye y cuenta aparte | `cohorte`, `dueno` | `deals`, `deal_lineas`, `abonos` | `cartera` (`lib/queries/cartera.ts`) | `por_cobrar_hoy` |
| Deals por dueño (`deals_por_dueno`) | simple | deals | fecha del envío | sí | — | `cohorte`, `dueno` | `deals` | `filtroDealsCreados` (`lib/queries/metricas-filtros.ts`) | `deals_por_dueno` |
| Deals abiertos (`deals_abiertos`) | simple | deals | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | sí | — | `etapa`, `cohorte` | `deals` | `calcularEmbudoEtapas` (`lib/queries/embudo-etapas.ts`) | `etapa_abiertos` |
| Deals sin dueño (`deals_sin_dueno`) | derivada de `deals_abiertos` | deals | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | sí | — | `etapa`, `dueno`, `cohorte` | `deals` | `calcularEmbudoEtapas` (`lib/queries/embudo-etapas.ts`) | `etapa_sin_dueno` |
| Descuento promedio (`descuento_promedio`) | derivada de `vendido` y `ventas` | dinero · USD | día de su primer pago (abono vigente más antiguo; sin abono, el día de su entrada a Abonado o Completo) | sí | excluye y cuenta aparte | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `dueno`, `cohorte` | `deals` | `descuentoDeDeal` (`lib/queries/saldo.ts`) | — |
| % de descuento promedio (`descuento_promedio_porcentaje`) | derivada de `descuento_promedio` | % | día de su primer pago (abono vigente más antiguo; sin abono, el día de su entrada a Abonado o Completo) | no | excluye y cuenta aparte | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `dueno`, `cohorte` | `deals` | `descuentoDeDeal` (`lib/queries/saldo.ts`) | — |
| Presupuesto usado (`presupuesto`) | derivada de `inversion` | dinero · COP | día del gasto cargado (Bogotá) | sí | razón con cobertura | `cohorte` |  | `armarCumplimiento` (`lib/metas/cumplimiento-de-cohorte.ts`) | — |
| Agendas por día (`agendas_dia`) | derivada de `agendadas` | citas | fecha de creación de la cita | no | razón con cobertura | `cohorte` | `calls` | `armarCumplimiento` (`lib/metas/cumplimiento-de-cohorte.ts`) | — |
| Agendas por día necesarias (`agendas_req`) | derivada de `objetivo_cohorte` y `asistencia` y `cierre_de_ventas` | citas | —  (lo fija una persona o se reparte por cohorte, mes y día hábil) | no | razón con cobertura | `cohorte` | `deals`, `calls` | `armarCumplimiento` (`lib/metas/cumplimiento-de-cohorte.ts`) | — |
| Inversión por día necesaria (`inversion_req`) | derivada de `agendas_req` y `costo_agenda_crm` | dinero · COP | día del gasto cargado (Bogotá) | no | razón con cobertura | `dia` |  | `armarCumplimiento` (`lib/metas/cumplimiento-de-cohorte.ts`) | — |
| ROAS proyectado (`roas_proy`) | derivada de `roas` y `asistencia` y `cierre_de_ventas` | veces | fecha del envío | no | razón con cobertura | `dia`, `semana` | `deals`, `calls` | `calcularProyeccionDeRoas` (`lib/queries/proyeccion-roas.ts`) | — |
| Registros completos de pauta sin anuncio (`envios_sin_id`) | simple | personas | fecha del envío | sí | — | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `campana`, `fuente`, `utm_source`, `utm_medium`, `categoria` |  | `cargarRoasDePauta` (`lib/queries/roas-de-pauta.ts`) | — |
| Registros completos sin origen (`registros_sin_utm`) | simple | personas | fecha del envío | sí | — | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `campana`, `fuente`, `utm_source`, `utm_medium`, `categoria` |  | `trazaPorAnuncio` (`lib/queries/traza-por-anuncio.ts`) | — |
| Ventas sin anuncio identificado (`ventas_sin_anuncio`) | derivada de `ventas` y `envios_sin_id` | deals | fecha del envío | sí | — | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `dueno`, `cohorte` | `deals` | `cargarRoasDePauta` (`lib/queries/roas-de-pauta.ts`) | — |
| Paso del formulario (`embudo`) | razon de `registros` | personas | fecha del envío | no | razón con cobertura | `dia`, `semana`, `mes`, `area`, `canal`, `cuenta`, `campana`, `fuente`, `utm_source`, `utm_medium`, `categoria` |  | `embudoDelFormulario` (`lib/queries/embudo-formulario.ts`) | — |
| Inversión (`inversion`) | simple | dinero · COP | día del gasto cargado (Bogotá) | sí | razón con cobertura | `dia`, `semana` |  | `cargarPautaSemanal` (`lib/queries/hechos/pauta-semanal.ts`) | — |
| Inversión planeada (`inversion_planeada`) | parametro | dinero · COP | día del gasto cargado (Bogotá) | no | razón con cobertura | `dia`, `semana` |  | `planDelRango` (`lib/pauta/plan-de-inversion.ts`) | — |
| Diferencia contra el plan (`diferencia_plan`) | derivada de `inversion` y `inversion_planeada` | dinero · COP | día del gasto cargado (Bogotá) | no | razón con cobertura | `dia`, `semana` |  | `diferenciaContraElPlan` (`lib/pauta/plan-de-inversion.ts`) | — |
| Costo por agenda (`costo_agenda_crm`) | razon de `inversion` y `agendadas` | dinero · COP | fecha de creación de la cita | no | razón con cobertura | `dia`, `semana` | `calls` | `costoPorAgendaDelCrm` (`lib/queries/hechos/costo-agenda-crm.ts`) | — |
| Costo por venta (`cac`) | razon de `inversion` y `ventas` | dinero · COP | día de su primer pago (abono vigente más antiguo; sin abono, el día de su entrada a Abonado o Completo) | no | razón con cobertura | `dia`, `semana` | `deals` | `costoPorVenta` (`lib/pauta/costo-por-venta.ts`) | — |
| Agendas según Meta (`agendas_meta`) | simple | citas | día del gasto cargado (Bogotá) | sí | razón con cobertura | `dia`, `semana` |  | `cargarPautaSemanal` (`lib/queries/hechos/pauta-semanal.ts`) | — |
| Costo por agenda (según Meta) (`costo_agenda_meta`) | razon de `inversion` y `agendas_meta` | dinero · COP | día del gasto cargado (Bogotá) | no | razón con cobertura | `dia`, `semana` |  | `costoPorAgendaDeVentana` (`lib/semaforo/costo-por-agenda.ts`) | — |
| ROAS (`roas`) | razon de `vendido` y `inversion` | veces | fecha del envío | no | razón con cobertura | `dia`, `semana` | `deals` | `cargarRoasDePauta` (`lib/queries/roas-de-pauta.ts`) | — |
| Vendido de esta cohorte de registro (`vendido_cohorte`) | simple | dinero · USD | fecha del envío | no | razón con cobertura | `dia`, `semana` | `deals` | `cargarRoasDePauta` (`lib/queries/roas-de-pauta.ts`) | — |
| Ventas de esta cohorte de registro (`ventas_cohorte`) | simple | deals | fecha del envío | no | — | `dia`, `semana` | `deals` | `cargarRoasDePauta` (`lib/queries/roas-de-pauta.ts`) | `pauta_meta` |
| Profit (`profit`) | derivada de `vendido` y `inversion` | dinero · USD | fecha del envío | no | razón con cobertura | `dia`, `semana` | `deals` | `cargarPautaSemanal` (`lib/queries/hechos/pauta-semanal.ts`) | — |
| CPM (`cpm`) | simple | dinero · COP | día del gasto cargado (Bogotá) | no | razón con cobertura | `dia`, `semana` |  | `cargarPautaSemanal` (`lib/queries/hechos/pauta-semanal.ts`) | — |
| CTR (`ctr`) | simple | % | día del gasto cargado (Bogotá) | no | razón con cobertura | `dia`, `semana` |  | `cargarPautaSemanal` (`lib/queries/hechos/pauta-semanal.ts`) | — |
| Llegada a la landing (`llegada_landing`) | simple | % | día del gasto cargado (Bogotá) | no | razón con cobertura | `dia`, `semana` |  | `cargarPautaSemanal` (`lib/queries/hechos/pauta-semanal.ts`) | — |
| Conversión de la landing (`conversion_landing`) | razon de `registros` | % | fecha del envío | no | razón con cobertura | `dia`, `semana` |  | `cargarPautaSemanal` (`lib/queries/hechos/pauta-semanal.ts`) | — |
| Frecuencia (`frecuencia`) | simple | veces | día del gasto cargado (Bogotá) | no | razón con cobertura | `dia` |  | `cargarPautaSemanal` (`lib/queries/hechos/pauta-semanal.ts`) | — |
<!-- registro:fin -->

### 3.1 Embudo y ventas

| Métrica | Fórmula | Estado |
|---|---|---|
| Envíos (completos y parciales) | formularios completos del rango, más los parciales de quien se fue a mitad del formulario y nunca lo completó (429, opción B de desarrollo, 14-nov). El parcial de una persona que luego completó (mismo formulario y mismo token) no cuenta aparte. Se muestran las dos cifras, completos y parciales, cada una con su lista (filtro `tipo`); la dimensión `tipo` del hecho las separa también en el MCP. Comercial separa sus propios parciales con `filtroDealsDesde("parcial", …)` (`lib/queries/embudo-comercial.ts:83-90`, ticket 372) | ✅ 397 · 429 |
| Leads | personas distintas (`leads`, entrada por formulario) del programa cuya **primera aplicación** cae en el rango, en Bogotá (`fechaAnclaLead`), la misma persona una vez. La fecha la escribe la ingesta al nacer el lead: la del envío, o cuando el CRM lo recibió si es un parcial sin fecha. **Quien solo dejó un parcial cuenta** (decisión de desarrollo, 8-nov, 406; test de paridad cifra = lista en `tests/ingesta-escritura.test.ts`); el alta manual no es lead de formulario y no cuenta. Con closer no hay cifra (`—`) y la cohorte la da un deal vigente en ella. La lista Leads «creado» usa el mismo ancla (alta manual: su alta) | ✅ 389 |
| Dejó datos · Llegó al Calendly | embudo del formulario (ADR 0069, ticket 126) *(Unidad: personas. ¿Se suma entre programas?: sí. Función: `lib/queries/embudo-formulario.ts`.)* | ✅ |
| Agendó sobre llegó al Calendly | registros que agendaron ÷ registros que llegaron al Calendly; cada paso del embudo muestra su tasa sobre el paso anterior, nombrado ("de los que llegaron al Calendly"), y debajo la del total (Dejó datos); en la tabla por canal, solo la del paso anterior; base cero se muestra `—` (ADR 0067) *(Unidad: registros (`fuente`, `token`), por el día de Bogotá de su primer envío, sin filtro de closer. ¿Se suma entre programas?: no: por programa, nunca en "todos" (ADR 0048). Función: `tasasDelEmbudo` sobre `embudoDelFormulario`.)* | ✅ |
| No agendaron | **personas** (lead) con un registro (`fuente`, `token`) cuyo primer envío cae en el rango y que llegó al Calendly (agendó o calidad High); una fila por persona, con la fecha de su registro más antiguo. El deal que la representa es el de la persona: el abierto o, si no hay, el más reciente, desempate por id (`idsDelDealDeLaPersona`, `lib/queries/deal-de-la-persona.ts`; la misma regla cuelga el deal en la lista de registros). Sale si **hoy** ese deal tiene `calls` vigente o está en Agendado o una etapa posterior, Cierre perdido incluido (decidido por desarrollo, 24-oct); una cita posterior al envío la saca. Se verifica comparando `embudoDelFormulario.noAgendaron` con el total de la lista `no_agendaron`, incluyendo otro programa y un deal anulado, y agregando una cita vigente al día siguiente *(Unidad: personas, por programa. ¿Se suma entre programas?: no. Función: `llegoAlCalendly` y `noAgendaronDelFormulario` en `lib/queries/embudo-formulario.ts`; lista en `metricas-con-filas.ts`.)* | ✅ |
| Agendadas | llamadas vigentes creadas en el rango (§1.2), **sin las de un deal anulado** (ADR 0038). **Agendadas de Pauta** (fila de la tabla de Pauta, costo por agenda del CRM, semáforo y costo promedio de la cohorte) cuenta solo **la primera cita de cada deal** (tipo Primera o Setting de `crm_definicion.citas`; D-20, 503c): una reagenda o un seguimiento no es una agenda nueva que compró la pauta. Función: `agendasDePauta`, `listarAgendasDePauta` y `agendasPorDiaDelCorte` (`lib/queries/hechos/agenda.ts`). La meta de agendas de la cohorte (`agendasDeLaCohorte`, todos los orígenes) sigue contando cada cita creada | ✅ 397 · 503c |
| Ventas con caja | ventas (deals en Abonado o Completo) con **al menos un abono vigente** con fecha en el periodo, **una vez cada una**: el día de su primer abono del periodo (`min(abonos.fecha)` por deal, con el mismo `filtroCaja`). Un segundo abono del mismo deal no suma otra venta (pedido de desarrollo, 4-nov), y cinco puestos en un deal son una. Por paso suma las ventas que *empezaron* a pagar en el tramo y el acumulado del último punto es el total del periodo. Es el detalle de Entró a caja en Hub › Gráficas: cuenta las ventas con abonos en cualquier moneda, aunque la línea muestre una | ✅ |
| Ventas, Vendido y Entró a caja **por día** (ticket 370) | la serie diaria que alimenta «¿Vamos a llegar?» en Hub › Gráficas: cupos por el día de cada línea que ocupa un cupo (ADR 0159: un 1:1 no suma) y Vendido por el día de TODAS las líneas vendidas, con o sin cupo, así que la suma de sus días es el Vendido de la tarjeta (el Vendido de solo los cupos queda como detalle de Cupos); y caja por día de abono y moneda. El eje X es **el periodo elegido** (con cohorte C3 y «Desde el inicio», de su primera venta a hoy, recortado a hoy); no existe ninguna ventana fija. Paso (día, semana de lunes a domingo, mes) y forma (por paso, acumulado) se calculan en `lib/series-pasos.ts`; el último punto acumulado es el total de la cifra. La comparación es la de «Comparar con», día a día desde su primer día de venta (C3 contra C2 «al mismo día de venta»), y se corta donde B se acaba *(Unidad: cupos / plata por moneda. ¿Se suma entre programas?: sí (A y B cada uno con su cohorte). Función: `leerSeriesDeDinero` + `lib/series-pasos.ts`.)*. **Ritmo esperado** (`lib/queries/series-dinero.ts`): por día hasta hoy, lo esperado a ese día menos lo esperado al día anterior al inicio del periodo, así que empieza en cero y un periodo de varios meses suma la parte de cada mes. Con UNA cohorte, su ventana y su meta; sin cohorte, lo esperado de Objetivos mes por mes, y el de hoy es ese mismo número. En USD, por el precio de referencia de la cohorte. No hay ritmo con closer, SKU o canal elegido (la meta es del programa, ADR 0023), con varias cohortes, sin ventana, sin meta, y en USD sin el precio de una cohorte que aporta; cada caso trae su razón | ✅ |
| Deals que agendaron | deals creados del rango (misma fecha que Deals creados) con al menos una llamada vigente del mismo programa creada hasta el último día del rango; la gráfica muestra el % sobre los deals creados, acumulado por día hábil *(Unidad: deals. ¿Se suma entre programas?: sí (el % no). Función: `filtroDealsQueAgendaron` en `lib/queries/metricas-filtros.ts`, serie en `lib/queries/deals-contra-agendas.ts`.)* | ✅ |
| Deals creados desde un formulario | **Deals creados (total) · desde un formulario completo · desde un parcial (tickets 372 y 381, ADR 0069):** deals vigentes del programa cuyo **día** es el del envío que los abrió, `coalesce(fecha_envio, created_at)` en Bogotá (`fechaAnclaDealCreado`). Es **completo** si el lead tiene al menos un envío no parcial del mismo programa hasta el fin del rango (`coalesce(fecha_envio, created_at)` en Bogotá), aunque el deal se haya abierto con el parcial anterior; es **parcial** si hasta ese corte solo tiene parciales. Sin `submission_origen_id` es abierto a mano y no pertenece a ninguna mitad. Con closer no hay cifra (`—`), como el total | ✅ |
| % de deals que agendaron, de los que llenaron el formulario completo · de los parciales (ticket 372) | deals de **esa mitad** que agendaron ÷ deals de esa mitad, ambos con los mismos filtros (N2): jamás se divide los agendados de una mitad entre los deals de ambas, porque un parcial casi nunca agenda y la tasa bajaría sin que nada empeorara. El % de arriba del Hub y el paso «Agendadas» del embudo son el de los completos; el de parciales va al lado, rotulado. Listas `completos_que_agendaron` y `parciales_que_agendaron` *(Unidad: tasa por programa. ¿Se suma entre programas?: no. Su serie vivía en «Deals contra agendas», que se retiró del Hub en el 504 por decisión de desarrollo: repetía Citas.)* | retirada · 504 |
| Citas | llamadas vigentes cuya **cita** cae en el rango (§1.3), salvo las canceladas y reagendadas; no es Agendadas | ✅ 397 · 501 |
| Confirmadas | de las MISMAS citas que cuenta Citas en el periodo (misma lectura, `conteosDeLlamadas`; mismo filtro de closer, cohorte y SKU; sin anuladas, canceladas ni reagendadas), las que el closer marcó como confirmadas (`citaMarcadaConfirmadaSql`). Es una línea del panel de Citas con su «de N», no una tarjeta. Su lista es la de Citas con el filtro `confirmacion=confirmada`; la cifra es el total de esa lista. Con Citas en cero no hay «de N» ni porcentaje | ✅ 421 |
| Citas del día | la misma cita que Citas, con el rango de un solo día (Hub › Hoy): llamadas vigentes cuya cita es de hoy, salvo las canceladas; no tiene consulta propia (403) | ✅ 403 |
| Canceladas | llamadas vigentes cuya cita cae en el rango y tienen resultado cancelada; se muestran aparte y no suman en Citas | ✅ |
| Horas de agenda | hora de `calls.createdAt` en Bogotá; solo agendas de pauta y vigentes; cada cita creada cuenta con su hora, también la reagenda (DA-4, 353: antes decía que conservaba la primera y el código nunca lo hizo); el encabezado de cada programa muestra al lado las agendas de Meta del mismo día y el pie explica por qué pueden diferir (`EXPLICACION_AGENDA_CRM_VS_META`) *(Unidad: horas. ¿Se suma entre programas?: no. Función: `armarMensajeDeHorasDeAgenda`.)* | 🟡 298 (en main, sin checkpoint) |
| Realizadas | citas del rango que ocurrieron (§1.3) | ✅ 397 |
| No asistió | citas resueltas en las que la persona no se presentó; no incluye canceladas ni citas sin resultado | ✅ 397 |
| Personas que asistieron | deals del grupo con al menos una cita realizada ÷ deals con resultado marcado. Una cita pasada sin resultado queda fuera. Devuelve cobertura y marca de parcialidad cuando faltan resultados | ✅ 397 |
| Se conectó sin confirmar | deals del grupo cuya cita atributiva NO se confirmó antes de su hora (`confirmacion = confirmada` y `confirmacion_en` ≤ hora de la cita cuenta como confirmada; lo demás no) con al menos una cita realizada ÷ esos deals con resultado marcado. Mismo grupo y misma cobertura que Personas que asistieron | ✅ Mi espacio 2b |
| % de show por cita | citas del día que ocurrieron ÷ citas **vivas** del día que ya debían ocurrir o ya ocurrieron al corte (§1.3; canceladas y reagendadas no entran: `citaDebida`, la misma para la cifra y la lista). **Cobertura (N3, 4-nov):** las que siguen `agendada` con la hora ya pasada son "sin resultado marcado" (`citaDebidaSinMarcar`): no son no shows, son datos que faltan; la pantalla dice "Parcial: N sin resultado marcado" y, si NINGUNA tiene resultado, muestra — y no 0,0 %. Es otra pregunta que el % por deal | ✅ 501 |
| Ventas sobre llamadas | ventas del periodo, por el día del primer pago, ÷ llamadas realizadas del mismo periodo, por el día de la cita. Cada parte conserva su fecha y su atribución: ventas al dueño del deal, llamadas a quien tomó la llamada. Cuenta las ventas del periodo aunque su llamada haya sido otro día, igual que el Excel; base cero muestra — | ✅ 501 |
| Ventas sobre citas | ventas del periodo, por el día del primer pago, ÷ Citas del mismo periodo, por el día de la cita. Cada parte conserva su fecha y su atribución; cuenta las ventas del periodo aunque su llamada haya sido otro día, igual que el Excel; base cero muestra — | ✅ 501 |
| Tipo de cita | dimensión de cada cita vigente dentro de su deal: **Primera** para la primera sin setter, **Setting** para la primera con setter, **Seguimiento** si la cita anterior ocurrió, **Reagenda** si la anterior fue no-show, cancelada o reagendada, y **Sin definir** si la anterior aún no tiene un resultado que decida. Las anuladas no entran en la secuencia; empates se ordenan por hora de cita, creación e id. Citas excluye canceladas y reagendadas aunque ambas sí determinan el tipo de la siguiente | ✅ 503b |
| Citas por tipo | tabla de Comercial que parte exactamente las Citas del periodo. El tipo de cita solo clasifica Citas: cómo cierran las Ventas lo dice el **grupo de cierre** (ADR 0109, enmienda 0162), dimensión `grupo_de_cierre` del hecho venta, cuyos valores son Cerró en la llamada, Cerró días después y Ventas sin llamada registrada, y suman Ventas. «Perdido», «Sigue abierto» y «No llegaron a la llamada» son de deals sin vender y no son valores de la venta. Cada cifra abre la lista con el mismo filtro | ✅ 503b, 577 |
| % de no show | **de citas resueltas** (Pauta, por canal y campaña): no shows ÷ (ocurrieron + no shows) = `noShowPorCita`; una cita sin marcar o cancelada no entra. Nunca se resta 100 − show a mano *(Unidad: %. ¿Se suma entre programas?: no. Función: `lib/deals/resultados-de-llamada.ts`.)* | ✅ 353 |
| Compraron tras asistir | deals con cita realizada que hoy están vendidos ÷ deals con cita realizada. Conserva la cobertura y marca de parcialidad de Personas que asistieron; una cita sin resultado nunca se inventa como No asistió | ✅ 397 |
| Personas con cita que compraron | deals con show vendidos hoy ÷ deals del grupo (= Personas que asistieron × Compraron tras asistir; antes «Cita a venta», «Cita → venta» y «Agenda → venta», D-C del 10-nov); los pendientes de resultado quedan fuera del grupo y visibles aparte | ✅ 403 |
| Cita pasada sin resultado (por marcar) | citas vigentes que siguen `agendada` con su hora (`coalesce(fecha_agenda, fecha_llamada)`) ya pasada, de deals **no cerrados**. La cita suelta (sin deal) queda fuera y vive en la pestaña «Sin deal» del Inbox; **decidido por desarrollo el 7-nov: no cuenta como por marcar** (`CITA_SUELTA_CUENTA_COMO_POR_MARCAR = false`). Es un dato que falta, no un no show. **Captura (390):** se empuja al closer sin bloquearlo: chip «Sin resultado» en Mi espacio y, en el Inbox del equipo, el conteo por closer. Lectura del 7-nov: 46 en Confianza y 676 entre Comunicarte y Tactical | ✅ 390 |
| Cita pasada sin resultado en la escalera | deals NO vendidos con una cita `agendada` cuya hora ya pasó (`citaSinResultado` en `UbicacionEnLaEscalera`). Es una marca **aparte** del escalón: el deal sigue en «Dejó datos» o donde lo ponga la fórmula, y la tarjeta cuenta cuántos hay, con su lista (`escalon=cita_sin_resultado`), para que no se lean como falta de asistencia (C-05) *(Unidad: deals. ¿Se suma entre programas?: sí. Función: `escalonDeDeal`, `resumirEscalera` en `lib/queries/escalera.ts`.)* | ✅ 353 |
| Grupo de citas | deals vigentes, sin cortesía, con al menos una cita que ya debía ocurrir en el rango; cada deal cuenta una vez y una reagendada la representa su cita nueva. Es el grupo común de Personas que asistieron, Compraron tras asistir y Personas con cita que compraron | ✅ 397 |
| Con show y vendidos hoy | deals del grupo de citas que tuvieron una llamada atendida y hoy están en Abonado o Completo; un vendido sin show en el grupo no entra | ✅ 397 |
| Embudo comercial | un solo universo de deals creados en el rango: **creados → agendaron → tuvieron show → compraron**. Cada paso es subconjunto del anterior; compró el deal cuya venta es de cualquier día hasta el fin del rango, también si su primer pago es anterior a la creación del deal (ADR 0155); `pctDelPaso` es cantidad ÷ paso anterior (`—` si la base es cero) y `perdidos` es la resta exacta. Se puede leer completo, parcial o manual; **se corta por área y por campaña o anuncio (el corte de pauta, 458)**, el mismo filtro que el área de la tanda 1, sin ser métrica nueva. Los cuatro pasos abren su lista desde `metricas-con-filas`; **pauta las abre con proyección de persona (sin closer, deal ni monto; ADR 0138)** *(Unidad: deals y %. ¿Se suma entre programas?: no: siempre por programa. Función: `pasosDelEmbudoComercial` / `cargarEmbudoComercial` en `lib/queries/embudo-comercial.ts`; agrupación por campaña y anuncio en `lib/queries/embudo-comercial-por-pauta.ts`; listas `embudo_comercial_*`.)* | ✅ |
| Deals abiertos | deals que llegaron a una etapa del embudo y siguen ahí; es una foto de ahora, separada por etapa | ✅ 419 |
| Deals sin dueño | deals abiertos sin responsable asignado, separados por etapa y antigüedad | ✅ 419 |
| Deals por dueño | los deals de Deals creados (los que abre el envío del rango, o su alta si no tienen envío) repartidos por el dueño que tienen hoy; los que no tienen dueño son un grupo aparte, «Sin dueño», y los grupos suman Deals creados. Closer = dueño del deal; con closer, la lista trae sus deals, y con «Sin dueño», los que hay que repartir | ✅ |
| Ventas | deals vendidos en el rango (§1.4) | ✅ |
| Cupos vendidos (hoy) | los cupos vendidos cuyo día de la línea es hoy, de cualquier cohorte (`leerCuposVendidos`, ADR 0159): cada línea vendida de un SKU que cuenta como cupo es uno, así que cinco puestos en un deal son cinco. Un 1:1 no cuenta. Se compara con el objetivo del día; su lista es SKUs vendidos, solo los que ocupan un cupo | ✅ |
| Llevamos (a hoy) | los cupos vendidos de la cohorte (`cuposDeLaCohorte`) o del mes (`leerCuposVendidos`) hasta hoy; la cohorte, sin límite inferior (DA-2). En USD, el Vendido de esas mismas líneas. Su lista es SKUs vendidos con `FiltrosDeMetrica.soloCupo` (en la URL `?cupo=ocupa`, insignia «Solo los que ocupan un cupo»): una fila por cupo. Un 1:1 vendido no sale en ella aunque su deal sí esté en Ventas (ADR 0159) | ✅ |
| Ventas por escalón | la escalera de conversión (ADR 0109) conserva siete escalones y arriba los agrupa sin cambiar fórmulas: **Cerró en la llamada** = `pago_en_llamada`; **Cerró días después** = `pago_rapido` + `pago_despues` (su mediana se calcula sobre los deals de ambos); **Perdido** = `atendio_no_compro` con el deal en `cierre_perdido` y **Sigue abierto** = `atendio_no_compro` con el deal en cualquier otra etapa (juntos, lo que antes se llamaba «No cerró»; ambos usan la etapa del deal HOY: un deal creado en un periodo viejo y perdido hoy cuenta como Perdido en ese periodo); aparte, **Ventas sin llamada registrada** = `pago_sin_llamada` y **No llegaron a la llamada** = `agendo_no_se_presento` + `dejo_datos` *(Unidad: deals. ¿Se suma entre programas?: no: distribución por programa. Función: `GRUPOS_DE_CIERRE` y `grupoDeCierre` en `lib/queries/escalera.ts`; la pertenencia de un deal la da `esDelGrupoDeCierre`.)* | ✅ |
| Descuento promedio en USD | promedio simple de `ticket de la cohorte − valor vendido` por venta; una venta sin ticket o sin valor no entra. USD, sumable entre programas solo en la misma unidad | ✅ 419 |
| Descuento promedio en porcentaje | promedio simple de `(ticket de la cohorte − valor vendido) ÷ ticket` por venta; una venta sin ticket o sin valor no entra. Es una tasa y nunca se combina entre programas | ✅ 419 |
| Conversión por etapa | conserva la lectura anterior y agrega dos caminos: **setter** (En gestión → Contactado → Calificado) y **llamada** (Agendado → Atendido → Compromiso → Ganado). En cada etapa `pasaron + siguen aquí + se perdieron aquí = llegaron`. El tiempo agrega mediana de días hábiles y devuelve `null` con menos de cinco deals *(Unidad: deals y días hábiles. ¿Se suma entre programas?: sí, por programa y cohorte. Función: `lecturaConversion` / `lecturasPorCamino` / `calcularTiempos` en `lib/queries/embudo-etapas.ts`; listas en `lib/queries/embudo-con-filas.ts`.)* | ✅ |
| Días en la etapa | mediana de los días hábiles que pasan los deals en la etapa. Con menos de cinco deals no se calcula; es el tiempo de la etapa en el programa y no cambia por camino | ✅ |
| Días de la cita al pago | mediana de los días hábiles entre la cita atendida y el primer abono para Pagó rápido y Pagó después; quien pagó en la llamada y quien pagó sin llamada no entran | ✅ |
| Perdidos por motivo | deals que pasaron a Cierre perdido en el periodo, agrupados por el motivo que eligió el closer; sin motivo se agrupan en «Sin motivo». Anular un registro no es perderlo: lo anulado no cuenta | ✅ |
| Ticket perdido | suma del precio de lista de la cohorte de cada deal perdido, en USD. Es el precio de lista del programa, no un valor pactado. Un deal cuya cohorte no tiene precio de lista no suma y se cuenta aparte | ✅ |
| SKUs vendidos | Líneas vendidas cuyo día de la línea cae en el periodo; cada línea cuenta 1 y se desglosa por nombre de SKU. Día de la línea (`diaDeLaLinea`, ADR 0159) = primer abono vigente propio; sin abono propio, el último entre el día de la venta del deal y el día en que se agregó la línea. Un deal puede aportar varias líneas: no suman Ventas | ✅ |
| Vendido | Σ `deal_lineas.valor_vendido_usd` de esas mismas líneas vendidas, por el día de cada línea. Cada línea cuenta el día en que se vendió. Una venta sin línea vendida queda fuera y se cuenta aparte. Va siempre junto a Recaudado y Por cobrar | ✅ |
| Recaudado | Σ abonos vigentes de esas mismas líneas vendidas, a hoy, sin importar cuándo se abonaron después, menos sus devoluciones vigentes (neto, `saldo.ts`, 242). El conjunto se elige por el día de cada línea | ✅ |
| Por cobrar | Vendido − Recaudado sobre esas mismas líneas elegidas por su día; un sobrepago de una línea se muestra aparte y no resta deuda a otra línea. Invariante: Vendido = Recaudado + Por cobrar − sobrepago | ✅ |
| Comisión | Σ, por cada línea, lo recaudado en el periodo (abonos menos devoluciones vigentes, cada uno en su fecha) × el % de la regla del dueño del deal ese mes, a centavos, más el fijo mensual del closer, entero por cada día 1 de mes del periodo (ADR 0165). Una cuota de una venta anterior paga en el mes en que entra. Se cuentan aparte, sin sumar: lo recaudado sin regla, lo de deals sin dueño, las líneas en otra moneda y el fijo en COP. Un SKU que no paga comisión suma 0. Con cohorte, SKU o canal suma solo esas líneas y no cuenta el fijo. La cifra y su lista salen de la misma lectura, `comisionesPorCloser` | ✅ |
| Entró a caja | Σ abonos vigentes con fecha en el periodo, de cualquier línea, **menos las devoluciones vigentes con fecha en el periodo** (cada una resta en su fecha, no en la del pago: 242), por moneda y sin convertir. Contesta «¿cuánta plata entró esta semana?»; no se infiere de las ventas ni al revés | ✅ |
| Desglose de Entró a caja | El total se parte, en este orden, en abonos de ventas hechas en el periodo y abonos que completan ventas anteriores (una devolución resta de la parte de su deal). Las dos partes usan exactamente el mismo alcance y vigencia que Entró a caja y siempre suman su total por moneda | ✅ 507 |
| Saldo de un deal | contratado − abonado; negativo es sobrepago, no deuda *(Unidad: USD. ¿Se suma entre programas?: ·. Función: `saldosDeDeals`, `saldoLegible`.)* | ✅ |
| Meta del mes, de la semana y de la cohorte | cupos de la cohorte repartidos por días hábiles (020, 146) *(Unidad: cupos. ¿Se suma entre programas?: no. Función: `lib/queries/metas.ts`.)* | ✅ |
| Meta en USD del mes y de la cohorte | meta de cupos × precio de la cohorte (la del mes, por cohorte y sumada; la de la cohorte, entera) (371) *(Unidad: USD. ¿Se suma entre programas?: no. Función: `armarMetasDelMes` (mes), `armarVamosALlegar` (cohorte).)* | ✅ |
| "¿Vamos a llegar?": llevamos, meta, %, faltan, esperado a hoy, por día hábil que queda (solo la cohorte: en el mes lo dice «Objetivo del día», DQ-1 del 505) y proyección, de mes y cohorte × cupos y USD. Vive solo en Hub › Objetivos (505) | llevamos = cupos vendidos del mes o de la cohorte, o el Vendido de esas mismas líneas (`dineroDeConjuntosDeLineas`): el resto de su deal no entra, así que un deal con puestos de dos meses o dos cohortes no se cuenta dos veces; esperado = `esperadoLineal`; por día hábil = `metaDeHoy` (meta de apertura, 352); proyección = `leerProyeccion`, y la de USD valora los cupos que faltan al precio de la cohorte. No lee ningún filtro y la meta no se reparte por closer (ADR 0023) *(Unidad: cupos y USD. ¿Se suma entre programas?: no. Función: `lib/queries/vamos-a-llegar.ts` (`leerVamosALlegar`).)* | ✅ |
| Desglose por SKU de «¿Vamos a llegar?» | bajo la fila de la cohorte, una columna de cupos por cada SKU con cupo del ciclo que vende (ADR 0151 punto 4), **solo si tiene 2 o más** (con uno repetiría el total). Meta = `skus.meta_cupos`; los SKUs son los de `skusConCupoDelCiclo`, la misma condición de `metaCuposDelCicloSql`, así que sus metas suman la meta de la cohorte. Llevamos = los cupos vendidos de ese SKU, uno por línea (los de `cuposDeLaCohorte` partidos por SKU): cada cupo es de un solo SKU, así que los Llevamos suman el del total. Los Llevamos, el «antes de hoy» y la ventana del ritmo salen de los cupos por (SKU, día) (`cuposPorSku`, agregados en SQL: las filas las acota el calendario, no el número de cupos). Llevamos abre su lista: total = su Llevamos y sus cinco primeros cupos en el orden de la lista, de TODOS los suyos (`primerosCuposPorSku`, `row_number()` por SKU, sin el tope de 50 de una página), solo con desglose y para quien abre listas (`leerVistaPreviaPorSku`). Su enlace abre los SKUs vendidos de la cohorte que ocupan un cupo, filtrados por el SKU por nombre (`?sku_nombre=`): con la cohorte identifica al SKU (`skus_programa_slug_cohorte_idx`), y la pantalla no filtra por id (514, decisión de desarrollo). Con los dos filtros, toda cifra y lista de deals del Hub exige UNA línea vigente de un SKU con ese nombre en esa cohorte (`dealsConSku`, 525; el dinero ya iba por línea, `lineasDelFiltro`; en producción, el 8-dic-2026, ningún deal cambia de resultado), así que un deal con Virtual C3 y Presencial C4 no sale en «Virtual C4» y el total de la lista es el Llevamos del SKU. Faltan, esperado a hoy, por día hábil y proyección son las mismas fórmulas de la cohorte (`celdaDeMeta`, `esperadoLineal`, `metaDeHoy`, `ventanaDelRitmo` + `ritmoYProyeccion`) con la ventana de ventas del SKU: ritmo = los cupos de su Llevamos en los últimos 10 días hábiles recortados a su inicio de ventas (`cuposEnLaVentana`); proyección = llevamos + ritmo × hábiles de mañana a su cierre. Antes de abrir, por día hábil reparte desde su inicio de ventas y la proyección es «—». Solo cupos, sin USD. `resumen_del_hub` lo devuelve en `norte.desglose_por_sku` con la misma condición *(Unidad: cupos. ¿Se suma entre programas?: no. Función: `leerDesglosePorSku` en `lib/metas/desglose-por-sku.ts`; lectura `cuposPorSku` en `lib/queries/ventas-de-la-cohorte.ts`.)* | ✅ 525 |
| Esperado a hoy | lo que el objetivo pedía haber vendido al cierre de hoy: el objetivo repartido por igual entre los días hábiles de la ventana, por los hábiles transcurridos; antes del inicio es 0 y pasado el cierre es el objetivo entero (352, R-09) | ✅ 403 |
| Por día hábil | lo que falta al abrir hoy, repartido entre los días hábiles que quedan contando hoy; las ventas de hoy no se descuentan (352, DA-5); pasado el cierre da el faltante entero | ✅ 403 |
| Leads que hacen falta (por día) | agendas por día que exige el objetivo, hacia atrás con las tasas medidas hoy (Cierre de ventas, Asistencia y la conversión de leads a cita), ÷ esa conversión; se calcula, no se escribe. Con una muestra menor a «Mínimo para confiar en una tasa» no se usa y da `—` con su razón (N3). El Cierre de ventas es por persona y el objetivo es por cupo: si alguien compra varios puestos, pide más leads de los necesarios | ✅ 403 |
| Objetivo de la cohorte | cupos que la empresa quiere vender en toda la cohorte: la suma de las metas de sus SKUs que cuentan como cupo (`skus.meta_cupos`, ADR 0151; `metaCuposDelCicloSql`, `lib/cohortes/del-sku.ts`), 0 si no tiene ninguno. La escribe una persona en cada SKU (o en la Configuración de Hoy, que la traduce al SKU); no se reparte entre closers (ADR 0023) | ✅ 403 |
| Objetivo del mes | la parte del objetivo de cada cohorte que cae en el mes, por días hábiles, sumada entre las cohortes del programa (020, 146) | ✅ 403 |
| Objetivo de la semana | suma, por cohorte, de `objetivo de la cohorte ÷ días hábiles de su ventana de venta × días hábiles de esa ventana que caen en la semana` (lunes a domingo). La compensación ocurre **dentro de la semana**: al abrir cada día toma `máx(objetivo semanal − ventas de días anteriores de la semana, 0)` y lo reparte entre los días hábiles que quedan, contando hoy; las ventas de hoy no se descuentan. Ejemplo: objetivo semanal 10, 3 ventas antes del miércoles y 3 días hábiles restantes: `(10 − 3) ÷ 3 = 2,33` por día. Solo se calcula para el mes actual (`armarMetasDelMes`, `lib/queries/metas.ts:226-246`; regla del 146) | ✅ 403 |
| Días para medir el ritmo | ajuste de pantalla, no una cifra: cuántos días hábiles hacia atrás se miran para medir el ritmo de venta y de conversión; 5, 10 o 20 (por defecto 10); un valor fuera de esas opciones vuelve al de por defecto, nunca falla | ✅ 403 |
| Mínimo para confiar en una tasa | ajuste del programa (`programs.muestra_minima_conversion`, 20 por defecto): con menos personas con cita atendida o no asistida no se usa una tasa medida para proyectar | ✅ 403 |
| Objetivo de leads | leads por día que el programa se propuso conseguir, el mismo para todo periodo (`programs.meta_leads_dia`, ADR 0151 punto 5; `metaLeadsDiaDelProgramaSql`, `lib/cohortes/del-sku.ts`); lo escribe una persona en la Configuración de Hoy, nadie lo calcula y nunca se sustituye por el requerido calculado (`metaDeLeads`, `lib/queries/proyeccion.ts`) | ✅ 403 |
| Faltan | objetivo de la cohorte menos las ventas de la cohorte (§1.4), sin bajar de 0; lo entrega `leerProyeccion` y lo repiten «¿Vamos a llegar?» y Hoy | ✅ 403 |
| Proyección | cupos vendidos de la cohorte + ritmo de esos mismos cupos × días hábiles que quedan (`ritmoYProyeccion` dentro de `calcularProyeccion`, vista desde `leerProyeccion`, §3.4; el desglose por SKU usa la misma función con la ventana del SKU); «—» con su razón si el ritmo no se puede medir (N3) | ✅ 403 |
| Objetivo del día | lo que hay que vender hoy para ir al ritmo del objetivo del mes: lo que falta al abrir hoy repartido entre los días hábiles que quedan (`metaDeHoy`, `lib/dias-habiles.ts`), la misma regla de Por día hábil aplicada al objetivo del mes | ✅ 403 |
| Realizadas sin Grain | citas realizadas del periodo (misma definición que Realizadas) cuya llamada no tiene enlace de grabación; las cuenta `showsSinGrain` y su lista es `shows_sin_grain` | vigente |
| Realizadas sin valor vendido | deals **realizados** (Atendido, Compromiso verbal, Ganado parcial o Completo; sin cortesías) en una etapa que exige el valor vendido y lo tienen en 0 o nulo. **Foto de hoy**: el periodo no la acota. Es la bandera «atendido sin valor» del §3.6 con nombre propio | vigente |
| Realizadas sin Grain a hoy | los mismos deals realizados con al menos una llamada vigente realizada sin enlace de grabación (ADR 0066). **Foto de hoy**. Es la bandera «atendido sin Grain» del §3.6 | vigente |
| Cierre perdido con pagos | deals no anulados en Cierre perdido que conservan al menos un abono vigente: una inconsistencia de datos, no un resultado del negocio. **Foto de hoy**, sin porcentaje. Es la bandera de 405 del §3.6 | vigente |
| Compromisos verbales | deals vigentes en Compromiso verbal, por su `fecha_limite_pago`: vencidos (estrictamente anterior a hoy, la regla del Inbox, `compromisoVencido`), hoy, próximos 7 días (de mañana a hoy + 7), más adelante y sin fecha; los tramos suman el total. Closer = dueño del deal. **Foto de hoy** | vigente |
| Por cobrar hoy | saldo en USD de los deals vigentes en Ganado parcial con saldo > 0, por la fecha efectiva de pago contra hoy: al día (hoy o después), vencido 1 a 7 días, 8 a 30, más de 30 y sin fecha de referencia; los tramos suman el total. Con cohorte o SKU el saldo es solo el de las líneas que cumplen. Un deal cuyo saldo no se puede calcular se cuenta aparte, nunca como cero. **Foto de hoy**. **No es «Por cobrar» de Dinero**, que mira solo las ventas del periodo | vigente |

**El grupo de citas** (para las tres tasas): los deals vigentes, sin cortesía, con al menos una cita **ya
ocurrida** en el rango (show, no-show, cancelada o sin resultado; la reagendada no, la representa la nueva). Se
cuenta por deal, no por llamada (ADR 0079). Por closer, cada deal va a quien tomó su último show.

**A quién se acredita cada cifra por closer** (356): citas, shows y no show a quien tomó la llamada; cierres y comisión al dueño del deal; caja a quien registró el abono o la devolución. Lo que no tiene closer sale en la fila «Sin closer».

**La escalera de conversión** (ADR 0109, tickets 319 y 320): en qué escalón paga, o se queda, cada deal. La
decide `escalonDeDeal` (pura) y la carga `cargarEscalera`, ambas en `lib/queries/escalera.ts`; nadie más calcula
un escalón, y el escalón se calcula al leer, nunca se guarda.

| Escalón | Regla (en este orden) |
|---|---|
| 1 · Pagó en la llamada | primer abono vigente de ticket el **mismo día (Bogotá)** de la **primera** cita atendida que no es posterior a él. Pagar el día de una segunda llamada es escalón 2 o 3, contado desde la primera (desarrollo, 17-dic) |
| 2 · Pagó rápido | primer abono hasta `programs.corte_pago_rapido_dias` días hábiles **después** de esa cita (sábado y domingo no cuentan; el mismo día es 0) |
| 3 · Pagó después | primer abono más tarde que el corte. **Sin corte** (nulo) los escalones 2 y 3 se juntan aquí y la tarjeta lo dice |
| 4 · Pagó sin llamada registrada | venta sin una cita atendida anterior o igual al primer abono (enmienda del ADR 0109, 28-oct): ventas migradas de las hojas, cerradas solo por setteo (por ejemplo, por WhatsApp; desarrollo, 17-dic: se quedan así) o cuya llamada no se anotó. Sin días medianos; si se carga la llamada, el deal sube solo. Una venta **sin abono vigente de ticket** (sin fecha de pago) cae aquí también, **aunque tenga llamadas atendidas** |
| 5 · Atendió y no compró | alguna cita atendida (`RESULTADOS_QUE_OCURRIERON`), sin venta |
| 6 · Agendó y no se presentó | alguna cita **vencida sin atender** (hora pasada, resultado no show o cancelada), ninguna atendida, sin venta. Las citas **pendientes** (futura, agendada sin resultado, reagendada) no cuentan: no han sucedido (enmienda del ADR 0109, 28-oct) |
| 7 · Dejó datos y sin cita ocurrida | ninguna cita atendida ni vencida, sin venta: incluye al deal que solo tiene citas pendientes, que sube solo cuando la cita sucede |

- **Universo de un periodo:** los deals **vendidos** en él (`ventasConDiaEn`, la misma definición de venta del Hub:
  los escalones 1 a 4 suman exactamente las ventas del periodo, comprobado por test contra la lista `cierres`) más
  los deals **creados** en él (día de Bogotá de `deals.created_at`) que **nunca** se han vendido (5 a 7). Un deal
  creado en el periodo y vendido después sale de 5-7 y entra a 1-4 en el periodo de su venta. Las cortesías y los
  deals anulados no cuentan. Se cuenta por **deal**, no por persona (un lead retomado cuenta cada intento).
- **Fecha de la cita:** `coalesce(fecha_agenda, fecha_llamada)` en Bogotá, la misma de `fechaAnclaCall`. Atendida =
  resultado en show, compromiso de pago, cerrada o perdida; las citas anuladas no cuentan.
- **Primer abono:** `min(abonos.fecha)` de los abonos **vigentes** (todo abono paga una línea, ADR 0137; el concepto
  adicional se retiró, ticket 520).
- **Todos los programas:** la escalera es una distribución y nunca se combina entre programas (ADR 0048): en `/hub` vive
  en el detalle del programa elegido (ticket 508), con las mismas cifras de su Hub.
- **Días medianos:** mediana de los días hábiles de la cita al primer abono, solo en los escalones 2 y 3.
- **Porcentaje:** sobre todos los deals del universo filtrado; base cero se muestra `—`. Es una distribución por
  programa: **nunca se suma entre programas** (ADR 0048).
- **Calor:** presentación, continuo: la intensidad es el porcentaje de la celda sobre su propia fila; sin color «Sin closer». No cambia ninguna cifra.
- **Dimensiones** (lista blanca): closer (el dueño del deal), calidad (`submissions.lead_quality` del envío que abrió
  el deal, tal como llegó; sin dato, «Sin calidad») y cohorte. El comparativo por closer no se acota (ADR 0023).
- **Lista:** `hub/lista?metrica=escalera&escalon=…&calidad=…&closer=…`, del mismo cálculo que la cifra. La fecha de
  la fila es la de la venta (1 a 4) o la de creación del deal (5 a 7).
- **Corte:** `programs.corte_pago_rapido_dias`, editable en Programa › por quien administra (rastro en
  `change_log`, campo `cortePagoRapidoDias`). Nulo no se inventa.
- **Verificar:** la suma de los escalones 1 a 4 contra Ventas del mismo periodo; abrir la lista de una celda y
  contar sus filas contra la cifra (`tests/escalera.test.ts`).

### 3.2 Pauta

| Métrica | Fórmula | Unidad | ¿Se suma? | Función | Estado |
|---|---|---|---|---|---|
| Gasto | Σ gasto de las cuentas del programa (§1.6 y §1.7), convertido con la TRM del día (§1.8) por **un solo convertidor**: semáforo a COP, ROAS a USD. Un día sin TRM no suma y se avisa; una moneda que no es COP ni USD es error, nunca 0. Su cobertura (primer y último día con gasto en `gasto_pauta`, días sin fila) la da `coberturaDeGasto`; el día en curso sale de las fotos solo en el semáforo, en el ROAS se dice | COP o USD | sí | `convertirGasto` en `lib/pauta/convertir-gasto.ts`; `coberturaDeGasto` en `lib/pauta/cobertura-de-gasto.ts` | ✅ |
| Costo por agenda del semáforo | gasto de agenda ÷ agendas **según Meta** de esas campañas (§3.3; ADR 0088, enmienda del 16-oct). Lo ven el reporte por WhatsApp y Programa › General. **Con cobertura (ADR 0115 N3, 351):** devuelve `costoCobertura` (`RazonConCobertura`); en una ventana, los días fuera del gasto cargado van en `faltan` y el costo es `null` con el motivo ("Gasto de Meta desde el …"). El día en curso, desde las fotos, cuenta como cubierto | COP | no | `costoPorAgenda`, `costoPorAgendaDeVentana` en `lib/semaforo/costo-por-agenda.ts` | ✅ |
| Costo por agenda del Hub | gasto de campañas con propósito `agenda` (D-2; la campaña sin propósito va aparte en "Otras campañas" y no entra) ÷ agendas **del CRM** de área Paid, **la misma cifra que pinta la celda "Agendadas"** (`agendasDePauta`, con la misma cohorte; el denominador no se vuelve a contar). Sin gasto de agenda el costo es "—" con motivo (`razonDeCosto`, `lib/cobertura.ts`), nunca COP 0 (§1.2, §2; ADR 0088 punto 1). Un día sin fila de gasto entre el primero y el último cargado no cuenta como cubierto (`diaCubierto`). Con cobertura (N3). Devuelve también el gasto total y "Otras campañas" (total − agenda − lanzamiento) | COP | no | `costoPorAgendaDelCrm` en `lib/queries/hechos/costo-agenda-crm.ts` (función pura sobre la `costoPorAgendaDeVentana` ya leída de la fila Meta; 503c quitó la segunda lectura por columna) | ✅ 412 · 503c |
| CPL de lanzamiento | semáforo: gasto de campañas de lanzamiento ÷ registros según Meta (`complete_registration`) | COP | no | `costoPorAgenda` en `lib/semaforo/costo-por-agenda.ts` | ✅ |
| Agendas según Meta | número de agendas que reporta el píxel de Meta (§1.9), distinto de las citas del CRM; es el denominador de Costo por agenda (según Meta) | agendas | sí | `cargarPautaSemanal` en `lib/queries/hechos/pauta-semanal.ts` | ✅ 429 |
| Diferencia Meta contra CRM | (según Meta − CRM) ÷ CRM, por campaña y semana cerrada | % | no | 249 | 🟡 |
| CPL | gasto de Paid ÷ registros de Paid | COP | no | 123 | 🟡 |
| Costo por venta (CAC) | **la celda Inversión ÷ la celda Ventas del mismo periodo** de la tabla de Pauta (415): toda la inversión de Paid en COP (todas las campañas, no solo las de agenda) ÷ ventas de área Paid **por fecha de venta** (el día del primer pago, ADR 0136; sin abono, el de su entrada a Abonado o Completo), con la misma cohorte. Las dos partes no se vuelven a leer, así que el costo y sus celdas no divergen (N1). Sin ventas es "—" con "No hubo ventas: no hay entre qué dividir"; sin inversión calculable (sin gasto cargado, sin TRM o gasto en cero) es "—" con el motivo de la Inversión; nunca COP 0 (N3). Una venta de otra área no entra. **Ancla distinta a la del ROAS** (que usa el día del envío): aquí gasto y venta son del mismo periodo, como en el Excel de Paid Media. Verificar: Inversión ÷ Ventas de la misma columna. Estado contra el objetivo `costo_por_venta` de la cohorte (Programa › Objetivos, en COP; el de Paid gana al de todas las áreas; un objetivo en otra moneda no colorea), migración 0136 | COP | no | `costoPorVenta` en `lib/pauta/costo-por-venta.ts` · `tests/costo-por-venta.test.ts`, `tests/numeros-dorados-pauta.test.ts` | ✅ |
| ROAS | valor vendido de las ventas de Paid (USD) ÷ gasto en USD (cada día con su TRM). **UNA ancla por paso (355):** registro = el día del envío; agenda, show y no show = la cita de los envíos de esa cohorte; **venta = la cohorte de registro, el día del envío que trajo a la persona** (`fecha_envio` si existe y, en un parcial, `created_at`), aunque compre semanas después; no la fecha de venta. **Tabla semanal (D-B, ADR 0063 enmienda 10-nov):** la misma ancla: la semana es la del envío, no la de la venta; es el único ROAS de la pestaña Pauta. **Con cobertura (ADR 0115 N3, 351):** cada renglón devuelve `roas: RazonConCobertura`; base = ventas cuyo día de registro tiene gasto cargado, faltan = las que caen fuera, y con alguna fuera el ROAS es `null` (“—”) con el motivo (“Gasto de Meta desde el …”), nunca un número a medias. **Reconciliación con Comercial (355):** la tabla muestra "Ventas del periodo sin envío de pauta de origen o de registros de otro periodo" = ventas vigentes del periodo por su fecha (`ventasConDiaEn`) menos las atribuidas por cohorte; nunca se esconde. **Madurez en la cobertura (AJUSTE 3-nov, 355):** la `RazonConCobertura` del ROAS trae `agendasPendientes` = citas `agendada` con hora futura de deals ABIERTOS sin venta (`citaPorVenirDeDealAbierto`, `resultados-de-llamada.ts`; una cita futura de un deal ya vendido o cerrado no cuenta); con alguna, `estadoDeCobertura` da `parcial` y la tarjeta (`CifraDeRazon`) y `pauta_roas` del MCP dicen lo mismo («parcial: N agendas pendientes»); se muestra, no se bloquea. **Por canal el gasto y el ROAS son no disponibles** (`gastoUsd` `null`, motivo «Meta da el gasto por anuncio, no por canal»), nunca 0. El parcial se pliega en su completo por `(source_id, token)`. La atribución toma anuncio, si no conjunto, si no campaña de Meta; solo lo que no resuelve campaña queda en “Sin campaña de Meta”. El gasto convertido viene de `gastoConvertido` (`hechos/gasto.ts`) | razón | no | `diaDelEnvio` y `cargarRoasDePauta` en `lib/queries/roas-de-pauta.ts` · 123, 350, 355 | ✅ |
| Vendido de esta cohorte de registro | **El numerador del ROAS y del Profit como fila** (D-2, 18-nov; nombre aprobado por desarrollo, el de ventas es su gemelo propuesto): valor vendido (USD, `valoresVendidosDeDeals`) y número de ventas de Paid de las personas **registradas** en la semana (ancla = día del envío), aunque compren después. De la MISMA lectura que el ROAS (`cargarRoasDePauta`, `total.valorVendidoUsd` y `total.ventas`): ROAS = esta fila ÷ gasto en USD, en cada semana y en el Total. **No es «Vendido»/«Ventas»**, que se anclan al día de venta (por eso Vendido y ROAS no cuadraban a la vista). Con ventas sin valor vendido la cifra es parcial. Verificar: `tests/numeros-dorados-pauta.test.ts` («el numerador del ROAS a la vista») | USD | no | `cargarPautaSemanal` en `lib/queries/hechos/pauta-semanal.ts` | ✅ |
| Ventas de esta cohorte de registro | El número de ventas de Paid de las personas registradas en la semana (mismo universo y ancla que «Vendido de esta cohorte de registro»; `cargarRoasDePauta`, `total.ventas`). No es «Ventas», que se ancla al día de venta. La celda abre su lista (8-dic, 386): la de Pauta en el paso «venta» del Total Paid, con el mismo periodo, cohorte y corte. Verificar: `tests/numeros-dorados-pauta.test.ts`; la lista cuenta lo mismo que la celda en `tests/pauta-semanal.test.ts` | ventas | no | `cargarPautaSemanal` en `lib/queries/hechos/pauta-semanal.ts` | ✅ |
| Profit | Vendido de Paid menos el gasto total de Paid. Vendido sale de `valoresVendidosDeDeals` sobre las ventas de la **cohorte de registro** de Paid (misma ancla que el ROAS, D-B: semana del envío); el gasto se convierte a USD por día. Si falta TRM o valor vendido, no se calcula. Fecha: día del envío y día del gasto, Bogotá. Verificar: Vendido de la cohorte − gasto USD del mismo rango | USD | no | `cargarPautaSemanal` en `lib/queries/hechos/pauta-semanal.ts` | ✅ |
| Total de la tabla de Pauta (pantalla y `resumen_del_hub`) | La columna Total se calcula sobre el **periodo entero** (no es la suma de las semanas) y con **la cohorte que filtra el resto de la vista** (`cohorteDeLaPauta` = `filtroDeCohorte.cohorteId`), nunca con `elegida`: sin cohorte pedida (la pantalla por defecto y el MCP, ADR 0155) es «Todas». D-13 (auditoría 18-nov): el MCP pasaba la cohorte activa y daba Agendadas y Profit distintos de los de la pantalla. Verificar: `tests/pauta-total-una-definicion.test.ts` | — | no | `cohorteDeLaPauta` en `lib/queries/vista-dashboard.ts`; la usan `app/(app)/p/[programa]/hub/page.tsx` y `resumenDelHubMcp` | ✅ |
| Metas del mes y cohorte de `resumen_del_hub` (D-8) | `norte.metas_del_mes` y `norte.cohorte` son del **mes en curso** y de la **cohorte activa a hoy**, nunca del periodo pedido; ya no se confunden: la salida trae `rotulo` en las dos y `mes_en_curso` (AAAA-MM de Bogotá) en las metas. Verificar: `tests/pauta-total-una-definicion.test.ts` (pide octubre y exige el rótulo) | cupos / USD | no | `aSalidaDeResumen` en `lib/mcp/salidas/resumen.ts` | ✅ |
| % de show, Ventas sobre llamadas y Ventas sobre citas de la tabla semanal de Pauta | Son las fórmulas del Excel restringidas a leads de Paid: llamadas realizadas ÷ citas que ya debían ocurrir, ventas de la fila Ventas ÷ llamadas realizadas y ventas de la fila Ventas ÷ citas vivas. Las citas y llamadas salen de `showPorCitaDelRango` con el recorte de pauta; las citas sin resultado dejan cobertura parcial en % de show y en Ventas sobre llamadas (su denominador depende del resultado; Ventas sobre citas no) y toda base cero muestra «—» con motivo. Ventas sobre llamadas y sobre citas cuentan las ventas por su fecha de venta, así que una celda puede pasar de 100 %: no se acota y su explicación lleva la nota «Incluye ventas de llamadas (o citas) de periodos anteriores…» (una nota, no cobertura parcial). Cada celda abre la lista de su numerador con el mismo recorte de área o corte de Meta. | % + cobertura | no | `showPorCitaDelRango` en `lib/queries/tasa-show-por-cita.ts` y `cargarPautaSemanal` en `lib/queries/hechos/pauta-semanal.ts` · 507 | ✅ 507 |
| Inversión de la tabla semanal | gasto de Meta de la semana en COP. Una semana sin gasto cargado (antes de la primera fila de `gasto_pauta`, o un día sin fila) muestra **«—» con «Gasto de Meta desde el …»**, igual que Profit y CPM; 0 solo cuando el gasto cargado sumó cero (D-E, ADR 0115 enmienda 10-nov; N3, N5) | COP | sí | `cargarPautaSemanal` en `lib/queries/hechos/pauta-semanal.ts` · 403 F3 bis | 🟡 403 |
| Inversión planeada | Σ, por día y por cuenta de Meta, el monto diario del tramo de `plan_inversion` vigente ese día (417; «Inversión sugerida» del Excel de Paid Media). Lo carga Pauta en Programa › Ventas, en la moneda de la cuenta; a COP con la TRM del día y el mismo convertidor de Inversión. **Sin plan no es cero:** un día con gasto de una cuenta sin tramo (o gasto cargado a mano, sin cuenta) deja la columna en «—» con «Sin plan para N días»; solo cuenta hasta hoy. Con «Ver solo» a una campaña, conjunto o anuncio no se calcula (el plan es por cuenta) | COP | no | `planDelRango` en `lib/pauta/plan-de-inversion.ts` | 🟡 417 |
| Diferencia contra el plan | la celda Inversión − la celda Inversión planeada de la misma columna (417; «Diferencia vs plan» del Excel). Positivo = se gastó de más. Si falta una de las dos, «—» con la razón de la que falta | COP | no | `diferenciaContraElPlan` en `lib/pauta/plan-de-inversion.ts` | 🟡 417 |
| Retorno de caja de la semana | vendido de las ventas con **fecha de venta** en la semana ÷ gasto de la semana. Cifra aparte, con otro nombre, para quien pregunte «¿esta semana vendimos más de lo que gastamos?»; **no es el ROAS** (D-B, ADR 0063 enmienda 10-nov). No se construye hasta que alguien la pida | razón | no | por definir | 🟡 |
| CPM | Gasto COP de las filas que tienen impresiones ÷ suma de impresiones × 1.000. Nunca promedia CPM diarios; una fila nula da cobertura parcial y todas nulas dan «—». Fecha: `gasto_pauta.fecha`, Bogotá. Verificar contra la suma de gasto e impresiones de Meta del rango | COP | no | `cargarPautaSemanal` en `lib/queries/hechos/pauta-semanal.ts` | ✅ |
| CTR | Σ `gasto_pauta.clics_enlace` ÷ Σ impresiones de las mismas filas. Nunca promedia porcentajes; parcial si Meta omitió parte de las filas. Fecha: `gasto_pauta.fecha`, Bogotá. Verificar contra los totales de clics e impresiones de Meta | porcentaje | no | `cargarPautaSemanal` en `lib/queries/hechos/pauta-semanal.ts` | ✅ |
| Llegada a la landing | Σ `gasto_pauta.vistas_landing` ÷ Σ clics al enlace de las mismas filas. Nunca promedia porcentajes; parcial si Meta omitió parte de las filas. Fecha: `gasto_pauta.fecha`, Bogotá. Verificar contra los totales de Meta | porcentaje | no | `cargarPautaSemanal` en `lib/queries/hechos/pauta-semanal.ts` | ✅ |
| Conversión de la landing | Registros completos de Paid del CRM (solo completos: es la cifra de Meta y del Excel; no es «Envíos») (`hechos/envio`) ÷ Σ `gasto_pauta.vistas_landing`. Solo cuentan los días en que Meta mandó vistas de la landing: los registros de un día sin vistas no entran al numerador (mismos días en numerador y denominador, como CTR y Llegada a la landing) y la celda queda parcial con «N días sin vistas de Meta». Los registros se anclan al día del envío y la vista al día de gasto; Total y semana recalculan la razón. Verificar contra registros Paid y vistas de Meta del mismo rango | porcentaje | no | `cargarPautaSemanal` en `lib/queries/hechos/pauta-semanal.ts` | ✅ |
| Frecuencia | Σ impresiones ÷ alcance cuando el rango es un solo día. Para más de un día devuelve «—» porque el alcance no es aditivo; una cobertura parcial de Meta se declara. Fecha: `gasto_pauta.fecha`, Bogotá. Verificar contra impresiones y alcance diarios de Meta | razón | no | `cargarPautaSemanal` en `lib/queries/hechos/pauta-semanal.ts` | ✅ |
| Presupuesto usado | Σ gasto desde que abrió la venta de la cohorte, comparado con la inversión planeada en Programa › Objetivos; no convierte monedas ni inventa presupuesto | COP | sí | `armarCumplimiento` en `lib/metas/cumplimiento-de-cohorte.ts` | ✅ 419 |
| Agendas por día (real) | agendadas de la cohorte ÷ días hábiles transcurridos de su venta; antes de abrir no hay ritmo y, sin un día hábil completo, sale «—» | agendas/día | no | `armarCumplimiento` en `lib/metas/cumplimiento-de-cohorte.ts` | ✅ 420 |
| Agendas requeridas por día | ventas requeridas ÷ cierre ÷ asistencia; usa el objetivo declarado de cita a venta cuando existe y declara muestra insuficiente | agendas/día | no | `armarCumplimiento` en `lib/metas/cumplimiento-de-cohorte.ts` | ✅ 253 |
| Inversión por día necesaria | agendas requeridas por día × costo por agenda objetivo; la línea secundaria usa el costo promedio real de la cohorte: inversión de pauta de la cohorte ÷ sus Agendadas de Pauta (`agendasDePauta` con la cohorte; antes dividía entre las agendas de todos los orígenes y abarataba el costo, 503c) | COP/día | no | `armarCumplimiento` en `lib/metas/cumplimiento-de-cohorte.ts` | ✅ 420 |
| Registros completos de pauta sin anuncio | registros completos Paid del periodo que no alcanzan el nivel de anuncio; se separan los que llegan hasta campaña o conjunto de los que solo se saben Paid | personas | sí | `cargarRoasDePauta` en `lib/queries/roas-de-pauta.ts` | ✅ 420 |
| Registros completos sin origen | registros completos sin fuente ni medio; es un hecho irrecuperable de lo que ya entró y se corrige el enlace hacia adelante | personas | sí | `trazaPorAnuncio` en `lib/queries/traza-por-anuncio.ts` | ✅ 420 |
| Ventas sin anuncio identificado | ventas Paid cuyo registro no alcanza el nivel de anuncio; es subconjunto de Ventas y no inventa atribución | ventas | sí | `cargarRoasDePauta` en `lib/queries/roas-de-pauta.ts` | ✅ 420 |
| Citas pendientes del rango | las citas **por venir** (`agendada`, hora posterior al corte) de deals ABIERTOS sin venta de los envíos de Paid del periodo: las mismas que ya marcan «parcial: N agendas pendientes» en el ROAS (`citaPorVenirDeDealAbierto`, 355). **No incluye** las pasadas sin marcar (esas son «Cita pasada sin resultado», §3.1). Se abre con su lista (paso `pendiente` de `pauta_meta`, la misma consulta que la cifra) y se avisa: «Faltan N citas de estos envíos (la última el …): el ROAS de hoy todavía puede subir» | citas | sí | `citasPendientesDeLaVista` en `lib/queries/proyeccion-roas.ts` · 375 | ✅ |
| ROAS proyectado | (Vendido a hoy + Σ por cita pendiente de **prob. de show × prob. de cierre × precio de la cohorte del deal**) ÷ gasto en USD. Las probabilidades son **por closer dueño de la cita**, de las últimas `SEMANAS_DE_MUESTRA` (3) semanas (`grupoDeCitas`): show = personas con show ÷ personas con cita, cierre = vendidas ÷ con show. Un closer con menos de `programs.muestra_minima_conversion` personas con cita usa la tasa del programa y la pantalla lo dice; si el programa tampoco llega, **«—» con motivo**. Con gasto no completo (la cobertura del ROAS a hoy es `null`), o una cita de una persona sin cohorte, también «—» con su motivo (N3). USD, un programa (nunca cruza). **Se guarda:** un cron diario (`/api/cron/proyeccion-roas`, 30 min después del de pauta) guarda UNA fila por programa y día (`proyecciones_roas`, periodo = mes en curso de Bogotá hasta ese día) y **nunca reescribe lo proyectado**. La confirmación automática contra el ROAS real se retiró el 9-dic (ADR 0126, enmienda) | razón | no | `calcularProyeccionDeRoas`, `proyectarRoas` y `guardarProyeccionDelDia` en `lib/queries/proyeccion-roas.ts` · 375 | ✅ |
| Inversión por origen (¿Qué trae ventas?) | el gasto de Meta del renglón (campaña, conjunto o anuncio) en el periodo, **en COP**, del mismo convertidor que el ROAS (`gastoConvertido` con destino COP); nace en el anuncio y se acumula hacia arriba. Por canal es «—» con motivo (Meta da el gasto por anuncio, no por canal) y en Sin anuncio también (no viene de un anuncio pago), nunca 0. Fecha: `gasto_pauta.fecha`, Bogotá. Verificar: la suma de las filas de anuncio da la del Total | COP | sí, entre anuncios | `cargarRoasDePauta` (`gastoCop`) en `lib/queries/roas-de-pauta.ts`; Cifra en `filaDeQueTraeVentas` (`lib/pauta/cifras-de-origen.ts`) | ✅ 420 |
| Retorno por propósito de campaña (¿Qué trae ventas?) | el mismo ROAS y las mismas cifras del renglón, agrupados por `pauta_objetos.proposito` de la campaña: Agenda, Lanzamiento, Otro, Sin clasificar (campaña sin propósito) y Sin campaña (envíos sin campaña de Meta y gasto cargado a mano). Gasto, registros, citas, ventas y vendido se mueven juntos: el gasto por la campaña de su anuncio, y la venta por la campaña del envío que abrió el deal. **Suman el total, que no cambia:** ROAS y Profit siguen con el gasto total (D-2 del 412). La fila «Solo campañas de agenda» va debajo del Total en todas las vistas. **Un lanzamiento con gasto y sin registros ni ventas en el CRM no tiene retorno:** «—» con motivo, nunca 0, también en su campaña, conjuntos y anuncios (sus ventas no están en el CRM). **No es** el costo por agenda del Hub ni cambia su denominador | razón | no; sus gastos y conteos, sí | `propositos` de `cargarRoasDePauta` en `lib/queries/roas-de-pauta.ts` | ✅ |
| Costo por agenda por origen | inversión del renglón ÷ sus agendadas (las citas de los envíos de pauta del renglón, la misma cifra de la celda Agendadas). Sin agendadas o sin inversión, «—» con motivo. **No es el costo del semáforo** (que divide entre agendas según Meta) **ni el del Hub** (que solo toma campañas de agenda): es el de la fila. «Revisar» marca un anuncio con inversión y cero agendadas | COP | no | `filaDeQueTraeVentas` (`lib/pauta/cifras-de-origen.ts`) | ✅ 420 |
| Nivel de la traza | **por envío, no por venta**: el id más profundo del envío que resuelve en el árbol: anuncio (N3), conjunto o campaña (N2), solo área (N1), sin UTM (N0). La distribución es sobre los envíos Paid del rango (§2, Traza Paid). Una traza por venta no existe | % | no | `emparejar` en `lib/atribucion/emparejar.ts`, `origenDelPrograma` · 247 | ✅ |

El gasto sigue naciendo en anuncio y se acumula hacia conjunto y campaña. Si un registro solo resuelve conjunto o
campaña, cuenta en esos niveles y aparece como “Anuncio sin identificar”; nunca se reparte entre anuncios.

### 3.3 El costo por agenda, paso a paso

Es la métrica del semáforo por WhatsApp. Para un programa y un día:

1. **Gasto:**
   - Hoy: la última foto de cada campaña hasta el momento del cálculo (§1.7).
   - Un día cerrado: `gasto_pauta` de ese día (§1.6), el de Meta más el manual de área Paid.
   - Entra solo el gasto de campañas clasificadas como **agenda**. El gasto manual de área Paid, que no tiene
     campaña, también cuenta como agenda. Una campaña **sin clasificar** no entra al costo, ni al color, ni a la racha
     hasta que alguien la clasifique: el reporte la lista en 🆕 y su gasto sí está en el total del programa (22-dic;
     antes contaba como agenda, 314). Las campañas de **lanzamiento** se muestran aparte y tampoco entran al costo.
   - Lo que viene en USD se pasa a COP con la TRM del día.
2. **Agendas:** el semáforo usa las agendas que reporta Meta (pixel). Muestra al lado las agendas del CRM (§1.2)
   creadas ese día, hasta el momento del cálculo, de área **Paid** (§2), para detectar diferencias. El costo por agenda
   del Hub, sin construir (249), usará como denominador las agendas del CRM (ADR 0088 punto 1 y enmienda del 16-oct).
3. **Costo del semáforo = gasto de agenda ÷ agendas según Meta de esas campañas.** Con gasto y 0 agendas de Meta queda rojo; si Meta no
   reporta el dato, queda sin dato.
4. **Umbral:** el objetivo "Costo por agenda" (área Total) de la **cohorte activa** del programa, que se carga en
   Programa › Ventas › Objetivos de la cohorte: `meta` y `aceptable` en COP. Lo pueden editar quien administra y
   el paid trafficker (266).
5. **Color** (`lib/semaforo/color.ts`): durante el día, al cierre y para la racha de días cerrados se compara
   siempre contra el objetivo de la cohorte activa: ≤ meta 🟢; ≤ aceptable 🟡; más 🔴. Sin agendas de Meta pero
   con gasto 🔴; sin gasto de agenda ⚪; sin dato de agendas de Meta ⚪ (ADR 0088 y 0089, enmiendas del 16-oct).
6. **Racha de días cerrados** (`racha`, 17-oct, desarrollo): el color del último día cerrado (ayer) y cuántos días
   cerrados seguidos tienen ESE mismo color (🟢, 🟡 o 🔴), contra el umbral **de hoy** (no el que había esos días),
   hasta 20. Se corta en el primer día de otro color o ⚪, y hoy no cuenta. Antes solo contaba el rojo, y un día
   verde con "1 día seguido en rojo" se leía como si hoy estuviera en rojo.
- **Funciones:** `semaforoDelPrograma` en `lib/semaforo/semaforo.ts`; el texto, `armarMensajeDeLaHora` en
  `lib/reporte-whatsapp/mensaje.ts`.
- **Verificar un día cerrado:**
  1. Gasto: en el Ads Manager, el gasto del día de cada cuenta del programa (las USD × TRM del día).
  2. Agendas: la lista de la cifra en Hub › Pauta (cada agenda con su envío de origen y su `utm_medium`).
  3. Dividir y comparar con el mensaje del cierre.

### 3.4 Planeación

| Métrica | Fórmula | Unidad | Estado |
|---|---|---|---|
| Ritmo | cupos vendidos de la cohorte (los mismos de Llevamos, `cuposDeLaCohorte`; un 1:1 no cuenta) por día hábil de los últimos 5, 10 o 20 días hábiles (`?ritmo=`, 10 por defecto), recortados al inicio de ventas de la cohorte (`cuposEnLaVentana` + `ritmoYProyeccion`) | cupos/día | ✅ 253, 525 |
| Proyección | vendidos + ritmo × días hábiles que quedan de la cohorte (`calcularProyeccion`); vendidos y ritmo cuentan los mismos cupos | cupos | ✅ 253 |
| Ventas requeridas por día | faltan ÷ días hábiles que quedan (`calcularProyeccion`) | cupos/día | ✅ 253 |
| Shows requeridos por día | ventas requeridas ÷ % de cierre (`calcularProyeccion`); el % de cierre exige al menos 20 shows y una venta | shows/día | ✅ 253 |
| Leads requeridos por día | agendas requeridas ÷ (agendas ÷ registros) de la misma ventana, ambos del programa entero (`calcularProyeccion`, C-18) | leads/día | ✅ 253 |
| Origen del cierre | por venta: agenda del día, seguimiento o sin llamada | ventas | 🟡 254 |
| Cierre del ciclo | rojos con una acción registrada ÷ rojos, y horas hasta la acción | % | 🟡 261 |

**Propuestas sin decidir (HQ-7 de `docs/_archivo/hub.md`):** CAC en COP y en USD; los tres grupos del origen del cierre
salen del deal sin pedirle un clic al closer.

### 3.5 Hub › Objetivos

**Objetivos (505, 506; `lib/queries/objetivos.ts`).** El programa entero, hoy en Bogotá, sin filtros del Hub. No
calcula cifras propias: `armarDatosDeObjetivos` toma de `armarVistaDelDashboard` (periodo Hoy) las ventas del día y de
la semana contra su meta (`cuposContraMeta`), de `leerProyeccion` lo que falta, y suma los registros de la semana.
La línea «Día X de 5 hábiles de la semana» es `diaHabilDeLaSemana` (lunes a viernes).

- **Objetivo del día** (antes "Meta del día"). Lo que faltaba **al abrir hoy** (meta menos lo vendido hasta ayer) ÷ días hábiles de venta que
  quedan contando hoy (`metaDeHoy`). **No descuenta las ventas de hoy** (DA-5, desarrollo, 3-nov): si las descontara,
  vender 4 contra una meta de 2 daba un cumplimiento de 333 %. El último día hábil da el faltante entero, y es la
  misma cifra que "ventas requeridas por día" de la Proyección. La meta de hoy de la semana (`porDia`) usa el mismo
  borde. La proyección a futuro (ritmo y reparto semanal) sigue contando desde mañana.
- **Meta de leads.** La del día y la de la semana es siempre `programs.meta_leads_dia` (ADR 0151), decidida por `metaDeLeads`; en
  la semana se multiplica por los días hábiles. No se sustituye por el requerido calculado.
| Necesarios para llegar; leads por día hábil | lo requerido para cumplir la meta de cupos: ventas por día ÷ conversión agenda→venta declarada, o ÷ cierre ÷ show, y luego ÷ agenda por lead. Muestra origen, cohorte, muestra, maduración y pendientes; no es una meta declarada | `leerProyeccion` | día hábil | 253, aclarado en 378 |
| Planes de acción | fuera de Hoy hasta tener datos | · | · | 🟡 257 |
| Masivos, cola y respuestas de Kapso | fuera | · | · | H-9: no viven en el CRM |
| El texto por closer ("9 agendas: 1 cierre, 2 no-show...") | la lista de cada cifra | · | · | fuera del 299 |

**Lo que no viaja en el tiempo:** las banderas (llamadas pasadas sin resultado, atendidos sin valor, sin Grain)
son una foto de ahora (la **cartera vencida** también, §3.6: existe aparte de Por cobrar, que no mira fechas y sigue los filtros); qué cohorte está activa también se lee de ahora.

### 3.6 Métricas operativas fuera del Hub (398, H-28)

> Cifras que las pantallas de Programa, Mi espacio y el MCP ya muestran y que el diccionario no definía. Cada fila se
> comprobó contra el código el 7-nov. **El rótulo visible lo fija el glosario del ticket 397**: aquí va el nombre que hoy
> usa el código. «Retiro» marca lo que otro ticket decide quitar o unir.

| Métrica (nombre en el código) | Qué cuenta | Unidad | ¿Se suma? | Función | Estado |
|---|---|---|---|---|---|
| Cartera vencida | deals vigentes en **Abonado** con saldo > 0 cuya fecha límite de pago ya pasó (estrictamente anterior a hoy, Bogotá). Fecha efectiva = `fecha_limite_pago` del deal; sin ella, el inicio de clases de su cohorte o de la activa; sin ninguna, se cuenta aparte en `sinFechaDeReferencia`. El saldo sale de `saldosDeDeals`. **No es Por cobrar** (§3.1): Por cobrar suma el saldo de las ventas del periodo sin mirar fechas; la cartera vencida es una lista con fecha, foto de hoy (ADR 0053) | deals y USD/COP | no: por programa | `carteraVencida` en `lib/queries/cartera.ts:55` (la usan Students, Kanban, Inbox, notificaciones y la tool `cartera_vencida` del MCP) | ✅ |
| Students (lista) | deals en etapa vendida (`etapaVendida()`, la misma de una venta) con su saldo, acuerdo de pago, si están vencidos y su onboarding; filtros por cohorte, closer, búsqueda y onboarding | estudiantes | no | `estudiantesDe` en `lib/queries/estudiantes.ts:36`, `studentsDelPrograma` | ✅ |
| Students (totales) | sobre las **mismas líneas visibles (tras el filtro de SKU)**: Σ abonado y Σ saldo > 0 por moneda, y cuántas no tienen valor vendido; no consulta ni recalcula saldos; en COP, × TRM de hoy (Recaudado a la TRM de cada pago con el interruptor); un abono con pesos del comprobante (`monto_cop`) suma esos pesos tal cual en las dos vistas (`copDeAbono`, ADR 0161) | USD · COP por moneda | no | `totalesDeStudents` en `lib/queries/estudiantes-totales.ts:20` | ✅ |
| Cortesías | deals del programa marcados `cortesia` que entran al rango; **no son ventas** ni entran al grupo de citas ni a las banderas (llevan valor 0) | deals | sí | `contarCortesias` (`lib/queries/dashboard.ts:211`) sobre `filtroCortesias` (`metricas-filtros.ts:301`) | ✅ |
| Descuento promedio en USD (`descuento_promedio`) | por venta, ticket de la cohorte − valor vendido, y su promedio simple en el rango; una venta sin ticket o sin valor no entra | USD | sí, en la misma unidad | `descuentoDeDeal` en `lib/queries/saldo.ts:72`; promedio en `lib/queries/vista-dashboard.ts:299` | ✅ 419 |
| Descuento promedio en porcentaje (`descuento_promedio_porcentaje`) | por venta, (ticket de la cohorte − valor vendido) ÷ ticket, y su promedio simple en el rango; una venta sin ticket o sin valor no entra | % | no, nunca | `descuentoDeDeal` en `lib/queries/saldo.ts:72`; promedio en `lib/queries/vista-dashboard.ts:299` | ✅ 419 |
| Perdidos por motivo | deals que pasaron a Cierre perdido en el periodo, agrupados por el motivo que eligió el closer; sin motivo se agrupan en «Sin motivo». Anular un registro no es perderlo: lo anulado no cuenta | deals | sí | `calcularEmbudoEtapas` en `lib/queries/embudo-etapas.ts` | vigente |
| Ticket perdido | suma del precio de lista de la cohorte de cada deal perdido, en USD. Es el precio de lista del programa, no un valor pactado. Un deal cuya cohorte no tiene precio de lista no suma y se cuenta aparte | USD | sí | `calcularEmbudoEtapas` en `lib/queries/embudo-etapas.ts` | vigente |
| Ventas por cohorte | las ventas del rango (§1.4) agrupadas por cada ciclo del deal (`cicloDelDeal`, ticket 525: un deal de dos ciclos cuenta en ambas filas), con su contratado y las tres cifras del dinero (369) de las líneas de ese ciclo; incluye las de cohortes que aún no inician clases y las «sin cohorte» | ventas y USD | sí | `ventasPorCohorte` en `lib/queries/dashboard.ts:511` | ✅ |
| Banderas del pulso: atendido sin valor | sobre los deals **atendidos** (Atendido, Compromiso verbal, Ganado parcial o Completo; sin cortesías), los que están en una etapa que exige el valor vendido y lo tienen en 0 o nulo; % sobre los atendidos. **Foto de hoy**: el periodo no la acota | deals y % | sí (el % no) | `sinValorVendido`, `filtroAtendidos`, `banderasDelPulso` en `lib/queries/banderas-del-pulso.ts:29,47,76`; su lista, `metricas-con-filas.ts` | ✅ |
| Banderas del pulso: atendido sin Grain | los mismos atendidos con al menos una llamada vigente atendida sin enlace de grabación (ADR 0066); foto de hoy | deals y % | sí (el % no) | `conLlamadaSinGrain` (`banderas-del-pulso.ts:55`) y `esAtendidaSinGrain` (`lib/queries/sin-grain.ts:31`) | ✅ |
| Banderas del pulso: Cierre perdido con pagos registrados (405) | deals **no anulados en Cierre perdido** del programa que conservan al menos un **abono vigente** (un abono anulado no cuenta). Es una **inconsistencia de datos** (plata cobrada sobre una venta perdida), no un caso de negocio; hoy son 0 y la bandera existe para que, si aparece uno, se vea. Foto de hoy, sin porcentaje (no hay denominador natural). Con 0 se muestra el 0, no un vacío | deals | sí (el conteo) | `filtroPerdidosConPagos`, `conAbonoVigente` y `banderasDelPulso` en `lib/queries/banderas-del-pulso.ts`; su lista, `perdidos_con_pagos` en `metricas-con-filas.ts` | ✅ |
| Alertas de cohorte (por persistencia) | por umbral activo del programa, la **racha** de días hábiles cerrados seguidos con cumplimiento (vendido hasta ese día ÷ esperado lineal) por debajo del `aceptable`; se dispara cuando la racha llega a `diasSeguidos`. Hoy no cuenta, un día sin esperado corta la racha, se calcula al leer (ticket 147) | racha y días | no | `alertasDelPrograma` y `evaluarAlerta` en `lib/queries/alertas.ts:119,96` | ✅ |
| Embudo por pregunta | por pregunta de cada formulario de Typeform, cuántas personas llegaron y se salieron, **leído en vivo** de la API de Insights con el token de la fuente y con caché de 5 minutos; no guarda nada y no pasa por la base (ticket 126 B) | personas | no | `embudoPorPregunta` en `lib/queries/embudo-por-pregunta.ts:38` | ✅ |
| Potencial y Confirmado del tablero | por columna del Kanban: **Potencial** = Σ del precio de sus tarjetas (el del saldo del deal o, sin él, el de la cohorte; `kanban.ts:480`); **Confirmado** = Σ lo abonado, solo en las etapas donde se abona (en el resto, `null`) | USD | no | `confirmadoDeColumna` y `potencialUsd` en `lib/queries/kanban.ts:116-141` | ✅ |
| Inbox: llamadas sin resultado, sueltas, sin closer, perdidos en Calendly y «lo mío que necesita atención» | cinco listas **de ahora**, no siguen el periodo: citas pasadas sin resultado (`citaVencidaSinResultado`, excluye negocios cerrados), citas de Calendly sin deal, citas cuyo anfitrión no tiene cuenta, registros High parciales sin dueño tras `MINUTOS_PERDIDO_EN_CALENDLY` (5) y deals con motivo (`MotivoAtencion`: reagenda sin fecha, compromiso vencido, pago vencido, abono sin comprobante, reenvío sin atender, link sin cita, próximo contacto vencido, estancado) | filas | no | `inboxDelPrograma` (`lib/queries/inbox.ts:258`), `llamadasSueltasDelPrograma` (`:390`), `llamadasSinCloserDelPrograma` (`:336`), `perdidosEnCalendly` (`:181`) | ✅ |
| Bandeja | los pendientes del día de quien la pide, según su rol, para el MCP y Mi espacio | filas | no | `bandejaParaActor` en `lib/queries/operacion.ts:58` | ✅ |
| Leads (lista del programa) | personas `(programa, correo)` con filtros por calidad, closer, fuente y duplicado; **no es «Leads» del Hub** (que cuenta personas nuevas del rango, §1.1/N1): es el universo completo del programa | personas | no | `lib/queries/leads.ts` (`CALIDADES_DE_LEAD` `:55`) | ✅ · nombre visible: lo fija el 397 |
| Calidad del lead | el `lead_quality` que mandó el formulario, **tal como llegó** (High, Mid, Low o «sin calidad»); filtro de Leads y dimensión de la escalera. **Es texto copiado de la fuente**: el único valor que el código lee es `High`, y solo en la frontera de abajo | texto | no | `esCalidadAlta` en `lib/ingesta/etapa-de-entrada.ts:52`; filtro en `lib/queries/leads.ts:137`; escalera `escalera.ts:298` | ✅ |
| Posibles duplicados | contactos cuyo correo entró por teléfono y nadie confirmó (ADR 0035), con el teléfono en común; el closer ve solo los de sus deals abiertos | contactos | no | `PosibleDuplicado` y `DUPLICADOS_POR_PAGINA` en `lib/queries/leads.ts:376-392`; el aviso entre programas, `otrosProgramasDelCorreo` (`lib/queries/otros-programas-del-correo.ts:35`), **no entra en ninguna métrica** | ✅ |
| Reagendadas | citas del rango con resultado `reagendada`; se muestran aparte (no cuentan en el grupo de tasas: la representa la nueva) | citas | sí | `reagendadas` en `embudoDelRango` (`lib/queries/dashboard.ts:123-126,405`) | ✅ |
| Meta CAPI (salud del envío de eventos) | de los **últimos 7 días**, eventos del programa por tipo (ventas y asistencias) y estado (`enviado`, `fallido`, `vencido`, `omitido`), y cuántos enviados llevaron `fbc`; es monitoreo de la integración, no una métrica de negocio | eventos | no | `resumenMetaCapi` en `lib/meta-capi/resumen.ts:14` | ✅ |
| Nerd Stats | conteos de control del developer: personas, llamadas, ventas y abonos por programa y por origen, últimos cambios, usuarios activos por rol y salud de las fuentes. No es una métrica de negocio y no se cita como cifra | conteos | no | `conteosPorPrograma` y `fuentesConSalud` en `lib/queries/nerd-stats.ts:36,198` | ✅ |

**Constantes de método** (cada una con su override si lo tiene): `UMBRAL_SIN_MARCAR = 0.1` y `DIAS_PARA_MADURAR = 30` en
`lib/queries/tasas-del-grupo.ts` (el segundo con `diasParaMadurarDe` por programa), `MUESTRA_MINIMA_CONVERSION = 20` en
`lib/queries/proyeccion.ts` (con override por programa).

**Frontera de `lead_quality`.** `lead_quality` es **texto del formulario** y se guarda como llegó (ADR 0004). El código decide
con un solo valor, `High` (sin mayúsculas ni espacios): `esCalidadAlta` (`lib/ingesta/etapa-de-entrada.ts:52`) manda un envío
completo a Calificado y a un parcial a Potencial; `perdidosEnCalendly` (`lib/queries/inbox.ts:213`) reescribe el mismo
`lower(trim(…)) = 'high'` en SQL; `llegoAlCalendly` (§3.1) lo cuenta; y el adaptador de Dapta lo **escribe**
(`adaptador-dapta.ts:110-124`: `High` o `Low`). Es una constante de frontera, no un enum: un formulario que cambie la etiqueta
manda a todos a Registrado sin error, y por eso existe la alarma «sin calidad» de `salud-fuentes.ts`. Las dos lecturas de `High`
(TypeScript y SQL) tienen que cambiar juntas.

## 4. Cuentas de Meta por programa (producción, 15-oct)

Lo que hoy suma el gasto de cada programa (`cuentas_publicitarias`, todas en `America/Bogota`):

| Programa | Cuentas | Moneda |
|---|---|---|
| ComunicArte | Cuenta publicitaria de creador A · cuenta publicitaria de creador B | COP |
| ComunicArte | Cuenta en USD de creador A · cuenta en USD de creador B | USD |
| Comunícate con Confianza | `<id-de-la-cuenta-publicitaria>` | COP |
| Tactical Investor | Cuenta publicitaria de creador D | COP |

`Cuenta publicitaria restringida de creador A` (USD) es visible para el usuario de sistema pero está restringida y **no entra**
(desarrollo, 15-oct). Las cuentas que nombró Pauta son todas las de la tabla: la de creador D es la de Tactical y la de creador C es `<id-de-la-cuenta-publicitaria>` (Power Talk, Comunícate con Confianza). Power Talk **es** Comunícate con Confianza
(Paid Media, 17-nov, Q-1 de `docs/_archivo/paid-media-excels-2026-11-10.md` §7): no se crea ningún programa nuevo.
