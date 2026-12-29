import { and, asc, between, eq, gt, inArray, isNotNull, isNull, lte, ne, notExists, notInArray, or, sql } from "drizzle-orm";
import { alias, type PgColumn } from "drizzle-orm/pg-core";
import { abonos, calls, deals, dealEtapaHistorial, devoluciones, leads, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { diaDeCalendario } from "@/lib/dias-habiles";
import { llamadaSinDealAnulado } from "@/lib/queries/llamada-sin-deal-anulado";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import type { Alcance, AlcanceDePrograma } from "@/lib/queries/dashboard";
import {
  etiquetaDeCloserSql,
  claveDeCloserSql,
  igualCloser,
  parsearClaveCloser,
} from "@/lib/closers/identidad";
import { noAsistioSql, noReagendadaSql, ocurrioSql } from "@/lib/deals/resultados-de-llamada";
import { ETAPAS_EN_ORDEN, ETAPAS_VENDIDAS, type EtapaDeal } from "@/lib/deals/etapas";
import type { Rango } from "@/lib/queries/dashboard";
import { diaDeCreacionDelDeal, diaDeEnvio, diaEnBogota } from "@/lib/queries/hechos/fechas";
import { dimensionesDeOrigen } from "@/lib/queries/hechos/origen";
import { dealEnCiclo, type FiltroDeCohorte, cohortesDelFiltro } from "@/lib/queries/deal-en-ciclo";
import { dealsConLinea, lineasConFiltro } from "@/lib/queries/filtros-de-sku";

/**
 * Fecha de calendario (Bogota) que ancla una fila de `calls`. Todo el embudo de
 * llamadas se ancla en UNA sola fecha por fila: `coalesce(fechaAgenda, fechaLlamada)`.
 * Asi `agendas` (todas las filas del rango) y sus subconjuntos `llamadasConShow` y
 * `cierres` salen del mismo universo, y las dos tasas cuadran. El `coalesce` evita
 * perder en silencio las filas viejas de Sheets que traen `fechaLlamada` pero no
 * `fechaAgenda`.
 *
 * Los timestamp son `timestamp with time zone`: se convierten a fecha de calendario
 * en Bogota ANTES de comparar. Comparar el timestamp crudo meteria el sesgo de zona
 * (una llamada del 15-sep 22:00 Bogota contaria como del 16-sep).
 */
export function fechaAnclaCall() {
  return diaEnBogota(sql`coalesce(${calls.fechaAgenda}, ${calls.fechaLlamada})`);
}

/**
 * Condicion de closer sobre una fila que tiene FK + texto historico (ticket 167,
 * Decision 7). `claveCloser` es `users.id` (cuenta) o `historico:<texto>`:
 *
 *  - cuenta: casa la FK, y ADEMAS las filas historicas SIN FK cuyo texto es el de
 *    ESE usuario (subconsulta por id; si el usuario no tiene `closer_id`, la rama
 *    historica no casa nada).
 *  - historico: solo las filas sin FK cuyo texto normaliza igual.
 *
 * Nunca compara texto en crudo (ADR 0030). Devuelve `undefined` si la clave no es
 * valida: el `and()` de drizzle lo descarta y la consulta no se filtra.
 */
function porClaveConFk(
  columnaUserId: PgColumn,
  columnaTexto: PgColumn,
  claveCloser: string | null | undefined,
  db: Db,
) {
  const clave = parsearClaveCloser(claveCloser);
  if (clave == null) return undefined;
  if (clave.tipo === "historico") {
    // La clave histórica vacía es la fila "sin closer" del comparativo (ticket 188): sin FK y sin
    // texto. Comparar el texto contra `null` no casaría nada y su celda no abriría lista.
    if (clave.clave === "") {
      return and(isNull(columnaUserId), sql`coalesce(${claveDeCloserSql(columnaTexto)}, '') = ''`);
    }
    return and(isNull(columnaUserId), igualCloser(columnaTexto, clave.clave));
  }
  // El texto historico de ESTE usuario, resuelto por id: una fila vieja sin FK que
  // trae el mismo texto que su `closer_id` tambien es suya. Sin `closer_id`, el
  // `in (...)` queda vacio y la rama historica no suma nada.
  const textoDelUsuario = db.select({ clave: claveDeCloserSql(users.closerId) })
    .from(users)
    .where(eq(users.id, clave.userId));
  return or(
    eq(columnaUserId, clave.userId),
    and(isNull(columnaUserId), inArray(claveDeCloserSql(columnaTexto), textoDelUsuario)),
  );
}

/**
 * Condicion de closer sobre `calls`, cuyo closer es SIEMPRE una FK (`closer_user_id`; el texto
 * `closer_id` se retiro, 401 M10). Una clave de cuenta filtra por el id; la historica vacia es la
 * fila "sin closer" del comparativo; una historica con texto ya no tiene que casar en las llamadas.
 */
function porClaveDeLlamada(claveCloser: string | null | undefined) {
  const clave = parsearClaveCloser(claveCloser);
  if (clave == null) return undefined;
  if (clave.tipo === "usuario") return eq(calls.closerUserId, clave.userId);
  return clave.clave === "" ? isNull(calls.closerUserId) : sql`false`;
}

/**
 * Condicion de closer sobre `deals`, cuyo dueno es SIEMPRE una FK (`owner_user_id`,
 * ADR 0037). Para una clave de cuenta se filtra por el id; para una historica se cae
 * al texto de `users.closerId` del dueno (el comportamiento previo al ticket 167),
 * que exige el join de `users` por `deals.ownerUserId` del llamador.
 */
export function porClaveDeDeal(claveCloser: string | null | undefined) {
  const clave = parsearClaveCloser(claveCloser);
  if (clave == null) return undefined;
  if (clave.tipo === "usuario") return eq(deals.ownerUserId, clave.userId);
  // La clave histórica vacía es "sin dueño" (ticket 188): la fila del comparativo sin closer.
  if (clave.clave === "") return isNull(deals.ownerUserId);
  return igualCloser(users.closerId, clave.clave);
}

/**
 * El dia (Bogota) en que la etapa registro la venta: la PRIMERA entrada del deal a Ganado Pago Parcial o
 * Ganado Pagado Completo. Es una pregunta distinta de "¿cuando se vendio?" (ADR 0136): contesta "¿cuando
 * se capturo la venta en el CRM?". Hoy la leen dos cosas: el respaldo de `diaDeVenta` (un deal vendido sin
 * abono) y las cortesias, que por definicion no tienen pago.
 *
 * 🩸 Contar cualquier fila del historial que llegue a Ganado Pago Parcial o Ganado Pagado Completo dentro del rango
 * (como se hacia hasta el 29-sep) cuenta la MISMA venta en dos periodos: un deal que pasa a
 * Abonado en septiembre y a Completo en octubre salia como cierre en los dos meses. Sin error y con cifras creibles.
 */
function diaDeEtapaDeVenta() {
  return diaEnBogota(sql`min(${dealEtapaHistorial.fecha})`);
}

const PRIMER_PAGO = "primer_pago_por_deal";

/**
 * El primer pago de cada deal: su abono VIGENTE mas antiguo (todo abono paga una linea, ADR 0137).
 * `abonos.fecha` ya es un dia de calendario de Bogota. Subconsulta cerrada, sin
 * correlacion, agrupada una vez por deal (AGENTS.md): se une por `dealId` y no suma consultas por pagina.
 */
function primerPagoPorDeal(db: Db) {
  return db
    .select({ dealId: abonos.dealId, dia: sql<string>`min(${abonos.fecha})`.as("dia_primer_pago") })
    .from(abonos)
    .where(vigente(abonos))
    .groupBy(abonos.dealId)
    .as(PRIMER_PAGO);
}

/**
 * La fecha de VENTA de cada deal (ADR 0136, Mani 18-nov): el dia del PRIMER PAGO, el abono vigente mas antiguo
 * del deal. Un deal vendido sin abono (cortesia aparte; venta directa por pasarela sin abono) cae al dia de la
 * etapa (`diaDeEtapaDeVenta`). Es la unica respuesta a "¿cuando se vendio?": toda venta, cohorte, ROAS y
 * proyeccion la leen de `ventasConDiaEn`, que la usa.
 *
 * Por que el pago y no la etapa: un lote capturado tarde movia la venta de mes (el 11-nov, 9 ventas de
 * un programa de octubre a noviembre). El pago es el hecho; la etapa es cuando alguien lo anoto.
 * Exige la subconsulta `primerPagoPorDeal` unida al deal por el llamador.
 */
function diaDeVenta(primerPago: ReturnType<typeof primerPagoPorDeal>) {
  return sql<string>`coalesce(min(${primerPago.dia}), ${diaDeEtapaDeVenta()})`;
}

/**
 * La REVERSA de una venta (ticket 200): salir de Abonado o Completo hacia una etapa abierta. Solo la
 * escribe A1, al anular el abono que habia vendido el deal: un error de tecleo, no un resultado del
 * negocio. Completo -> Abonado (A2) sigue vendido y Abonado -> Cierre Perdido (P) es una venta que
 * despues se perdio (ADR 0038): ninguna de las dos es reversa. La usan el SQL de abajo y el embudo
 * por etapas en memoria (`esReversaDeVenta`), con la misma lista.
 */
const DESTINOS_DE_REVERSA: readonly EtapaDeal[] = ETAPAS_EN_ORDEN.filter(
  (etapa) => !ETAPAS_VENDIDAS.includes(etapa) && etapa !== "cierre_perdido",
);

export function esReversaDeVenta(de: EtapaDeal | null, a: EtapaDeal): boolean {
  return de != null && ETAPAS_VENDIDAS.includes(de) && DESTINOS_DE_REVERSA.includes(a);
}

const reversaDeVenta = alias(dealEtapaHistorial, "reversa_de_venta");

/**
 * Las dos piezas que definen una venta: que movimientos cuentan y en que dia cae la primera.
 * Una cortesía no es una venta (ADR 0071 punto 10).
 * `ventasConDiaEn` es la UNICA consulta de venta (392, N1/N7): quien solo necesita los deals la proyecta con
 * `idsDeVentasEn`, que no recorre nada por su cuenta.
 *
 * Cuenta un movimiento que vendio el deal y que NINGUNA reversa posterior deshizo (ticket 200): el dia
 * de la venta es la primera entrada a Abonado o Completo despues de la ultima reversa, y un deal cuyo
 * unico abono se anulo deja de ser venta en toda metrica. La subconsulta va con operadores de drizzle
 * sobre un alias, no con la plantilla `sql`, para que las columnas salgan calificadas (AGENTS.md).
 */
const esMovimientoDeVenta = (db: Db) => and(
  inArray(dealEtapaHistorial.a, [...ETAPAS_VENDIDAS]),
  notExists(
    db
      .select({ id: reversaDeVenta.id })
      .from(reversaDeVenta)
      .where(and(
        eq(reversaDeVenta.dealId, dealEtapaHistorial.dealId),
        inArray(reversaDeVenta.de, [...ETAPAS_VENDIDAS]),
        inArray(reversaDeVenta.a, [...DESTINOS_DE_REVERSA]),
        gt(reversaDeVenta.fecha, dealEtapaHistorial.fecha),
      )),
  ),
);
/**
 * El predicado de venta sobre el deal (352, DA-1, Mani 3-nov): su etapa ACTUAL es Abonado o Completo.
 * Un deal que pasa a Cierre Perdido deja de ser venta y cuenta como perdido, en toda metrica a la vez.
 * Es la gemela SQL de `esEtapaVendida` (`lib/deals/etapas.ts`) y la UNICA lista de etapas con que se
 * cuenta una venta (guardian: `tests/venta-una-definicion.test.ts`).
 */
export const etapaVendida = () => inArray(deals.etapa, [...ETAPAS_VENDIDAS]);

const vendidoEnElRango = (rango: Rango) => between(diaDeEtapaDeVenta(), rango.desde, rango.hasta);

const ETAPAS_DE_CIERRE = [...ETAPAS_VENDIDAS, "cierre_perdido"] as const;

/**
 * Los deals CERRADOS en el rango (ticket 141): la "Close date" de HubSpot, que vale para los
 * ganados y los perdidos. Es el dia (Bogota) en que el deal entro a su cierre ACTUAL: la primera
 * entrada a Abonado, Completo o Cierre Perdido despues de su ultima reapertura.
 *
 * - Abonado y despues Completo es UN cierre: cuenta el dia de Abonado (la etapa, no el pago: es la Close date).
 * - Un perdido que se recupera (Cierre Perdido -> En Contacto, transicion R) deja de estar
 *   cerrado: su fecha vieja no cuenta, y si despues se vende, cierra el dia de la venta.
 * - Un deal abierto no tiene fecha de cierre.
 *
 * Se decide en memoria sobre el historial de los deals vigentes del programa (sin subconsultas
 * correlacionadas, AGENTS.md): a esta escala es gratis y la regla se lee. No es una venta: para
 * eso esta `ventasConDiaEn`. Es otro concepto, la Close date (cuenta tambien los perdidos y un perdido
 * recuperado deja de estar cerrado), y por eso no importa la definicion de venta (392).
 */
export async function cerradosEn(db: Db, filtro: FiltroDeDeals, rango: Rango): Promise<string[]> {
  const historial = await historialParaCerrados(db, filtro);

  // Recorrido en orden: una entrada abierta borra el cierre; la primera cerrada despues lo fija.
  const cierre = new Map<string, Date | null>();
  for (const h of historial) {
    if (!esEtapaDeCierre(h.a)) cierre.set(h.dealId, null);
    else if (!cierre.get(h.dealId)) cierre.set(h.dealId, h.fecha);
  }
  return [...cierre]
    .filter(([, fecha]) => {
      if (!fecha) return false;
      const dia = diaDeCalendario(fecha);
      return dia >= rango.desde && dia <= rango.hasta;
    })
    .map(([dealId]) => dealId);
}

async function historialParaCerrados(db: Db, filtro: FiltroDeDeals) {
  return unaVezPorSolicitud(db, claveDe("historialParaCerrados", claveDeFiltroDeDeals(filtro)), () => db
    .select({ dealId: dealEtapaHistorial.dealId, a: dealEtapaHistorial.a, fecha: dealEtapaHistorial.fecha })
    .from(dealEtapaHistorial)
    .innerJoin(deals, and(eq(deals.id, dealEtapaHistorial.dealId), delFiltroDeDeals(filtro, db), vigente(deals)))
    .orderBy(asc(dealEtapaHistorial.fecha), asc(dealEtapaHistorial.id)));
}

function esEtapaDeCierre(etapa: string): boolean {
  return (ETAPAS_DE_CIERRE as readonly string[]).includes(etapa);
}

/**
 * La UNICA consulta de venta (392, ADR 0115 N1): una fila por deal vendido, con el día de su venta. Con
 * rango devuelve solo las ventas de ese periodo; sin rango sirve como relación de ventas para que la consulta
 * de líneas aplique su propia fecha. Todo recorrido de ventas (Hub, series, escalera, ficha, Students, hechos)
 * sale de aquí.
 */
export function ventasConDiaEn(db: Db, rango?: Rango) {
  const primerPago = primerPagoPorDeal(db);
  const dia = diaDeVenta(primerPago);
  return db
    .select({ dealId: dealEtapaHistorial.dealId, dia: dia.as("dia") })
    .from(dealEtapaHistorial)
    .innerJoin(deals, and(eq(deals.id, dealEtapaHistorial.dealId), eq(deals.cortesia, false), etapaVendida(), vigente(deals)))
    .leftJoin(primerPago, eq(primerPago.dealId, dealEtapaHistorial.dealId))
    // `primerPago` ya trae `vigente(abonos)` adentro: se nombra para el guardian (ADR 0026), como `ventas` en los lectores.
    .where(and(esMovimientoDeVenta(db), incluyendoAnulados(primerPago)))
    .groupBy(dealEtapaHistorial.dealId)
    .having(rango ? between(dia, rango.desde, rango.hasta) : undefined);
}

/**
 * `ventasConDiaEn` ejecutada, una vez por solicitud y rango. No lleva programa: quien la lee filtra el suyo
 * después, así que dos programas comparten la lectura sin cruzar cifras.
 */
export function leerVentasConDiaEn(db: Db, rango: Rango): Promise<{ dealId: string; dia: string }[]> {
  return unaVezPorSolicitud(db, claveDe("ventasConDiaEn", rango.desde, rango.hasta), () => ventasConDiaEn(db, rango));
}

/**
 * Los deals vendidos en el rango, sin el dia: la proyeccion de `ventasConDiaEn` para un `inArray`. No es una
 * segunda definicion de venta; la vigencia ya se decidio dentro del derivado (`incluyendoAnulados`).
 */
export function idsDeVentasEn(db: Db, rango: Rango) {
  const ventas = ventasConDiaEn(db, rango).as("ventas_del_rango");
  return db.select({ dealId: ventas.dealId }).from(ventas).where(incluyendoAnulados(ventas));
}

export function llamadaOcurrio() {
  return ocurrioSql();
}

/** Una cita que cuenta: canceladas y reagendadas se informan aparte y nunca inflan Citas. */
export function citaNiCanceladaNiReagendada() {
  return and(ne(calls.resultado, "cancelada"), noReagendadaSql());
}


/**
 * El filtro de COHORTE del Hub (377): un hecho pertenece a cada ciclo de su deal (`dealEnCiclo`, ADR 0147), sea
 * un abono, una llamada o el deal mismo; con varias cohortes basta con estar en una. Sin cohorte (`null`/ausente, "Todas") no filtra. Es la UNICA
 * respuesta a "¿este hecho es de la cohorte C?": cifra, resumen y lista la importan de aquí. Un hecho sin
 * deal (una llamada suelta) no es de ninguna cohorte, así que con una cohorte elegida no cuenta.
 */
function dealsDeLaCohorte(db: Db, programId: string, cohorteId: NonNullable<FiltroDeCohorte>) {
  return db
    .select({ id: deals.id })
    .from(deals)
    .where(and(eq(deals.programId, programId), dealEnCiclo(db, cohorteId), vigente(deals)));
}

/**
 * Deals con una línea vigente del SKU pedido; todos los filtros casan en esa MISMA línea. Con la cohorte, la línea es
 * de un SKU de ese ciclo: «Virtual + C4» es una venta de Virtual C4, así que un deal con Virtual C3 y Presencial C4 no
 * sale (cada filtro por separado lo dejaba pasar). Un SKU es nombre +
 * cohorte (`skus_programa_slug_cohorte_idx`, 514): la URL no cambia, solo cómo se resuelve.
 */
export function dealsConSku(
  db: Db,
  programId: string,
  { nombreDeSku, skuId, cohorteId }: { nombreDeSku?: string | null; skuId?: string | null; cohorteId?: FiltroDeCohorte },
) {
  return dealsConLinea(db, programId, { nombresDeSku: [nombreDeSku], skuIds: [skuId], cohorteIds: cohortesDelFiltro(cohorteId) });
}

/** El filtro de SKU de un deal; con la cohorte del alcance, la línea es de ese ciclo (`dealsConSku`). */
function porSkuDeDeal(alcance: FiltroDeDeals, db: Db) {
  return alcance.nombreDeSku || alcance.skuId
    ? inArray(deals.id, dealsConSku(db, alcance.programId, alcance))
    : undefined;
}

/** El filtro de cohorte de un deal: pertenece al ciclo (`dealEnCiclo`, ADR 0147). */
export function porCohorteDeDeal(db: Db, cohorteId: FiltroDeCohorte | undefined) {
  return cohorteId ? dealEnCiclo(db, cohorteId) : undefined;
}

/** El canal de un deal que ningún envío abrió (alta manual), como lo nombra `dimensionesDeOrigen`. */
export const CANAL_SIN_ENVIO = "sin_envio_origen";

/** La columna del deal (`deals.id`, o la FK de un hecho) es de un deal del canal pedido; sin canal no filtra. */
function porCanal(dealId: PgColumn, { programId, canal }: Pick<FiltroDeDeals, "programId" | "canal">, db: Db) {
  return canal === undefined ? undefined : inArray(dealId, dealsDelCanal(db, programId, canal));
}

/**
 * El canal de una llamada es el de su deal. La que no tiene deal tampoco tiene envío: cae en «Sin envío de origen», como
 * en el hecho `cita`, y así los canales suman todas las citas.
 */
function porCanalDeLlamada(filtro: Pick<FiltroDeDeals, "programId" | "canal">, db: Db) {
  const delDeal = porCanal(calls.dealId, filtro, db);
  return filtro.canal === CANAL_SIN_ENVIO ? or(isNull(calls.dealId), delDeal) : delDeal;
}

/** El canal en una clave de memoria: «Sin UTM» (`null`) no es lo mismo que no filtrar. */
export function claveDeCanal(canal: string | null | undefined): string {
  return canal === undefined ? "todos" : JSON.stringify([canal]);
}

/**
 * Qué deals mira una pantalla del Hub, sin fecha ni closer: programa, cohorte, SKU y canal (ADR 0155). Toda lectura de deals del
 * Hub recibe ESTE filtro entero; pasar solo la cohorte dejaba la cifra de todos los SKUs junto a otras de uno solo.
 */
export type FiltroDeDeals = Pick<AlcanceDePrograma, "programId" | "cohorteId" | "nombreDeSku" | "skuId" | "canal">;

/** El predicado de `FiltroDeDeals` sobre `deals`. */
export function delFiltroDeDeals(filtro: FiltroDeDeals, db: Db) {
  return and(
    eq(deals.programId, filtro.programId),
    porCohorteDeDeal(db, filtro.cohorteId),
    porSkuDeDeal(filtro, db),
    porCanal(deals.id, filtro, db),
  );
}

/** La parte de la clave de memoria que pone `FiltroDeDeals`; el tipo obliga a sumar aquí todo campo nuevo. */
export function claveDeFiltroDeDeals(filtro: FiltroDeDeals): string {
  const campos: Record<keyof Required<FiltroDeDeals>, unknown> = {
    programId: filtro.programId,
    cohorteId: filtro.cohorteId ?? null,
    nombreDeSku: filtro.nombreDeSku ?? null,
    skuId: filtro.skuId ?? null,
    canal: claveDeCanal(filtro.canal),
  };
  return claveDe(campos);
}

/**
 * Los ABONOS del universo de la caja. Una definición del universo por métrica; la vigencia queda visible en cada lector.
 * Ninguna cifra de caja lee este filtro sola: la caja resta devoluciones y se lee de `movimientosDeCaja`. Lo usan
 * directamente quienes cuentan abonos, no caja (el hecho `abono`, los deals con abono de la serie de Dinero).
 */
export function filtroCaja(alcance: Alcance, db: Db) {
  const { programId, rango, claveCloser, cohorteId, nombreDeSku, skuId } = alcance;
  return and(
    eq(abonos.programId, programId),
    between(abonos.fecha, rango.desde, rango.hasta),
    porClaveConFk(abonos.registradoPorUserId, abonos.closerId, claveCloser, db),
    cohorteId || nombreDeSku || skuId ? inArray(abonos.lineaId, lineasDelFiltro(db, programId, { cohorteId, nombreDeSku, skuId })) : undefined,
    porCanal(abonos.dealId, alcance, db),
  );
}

/**
 * Las DEVOLUCIONES del universo de la caja (ticket 242): los mismos ejes que el abono. Programa y fecha (la de la
 * devolución, D-2), cohorte y SKU por SU línea (`lineasDelFiltro`), canal por su deal, y el closer es QUIEN REGISTRÓ la
 * devolución, simétrico a «quien registró el abono» (`criterioDeCloser` de la caja). Una devolución siempre tiene quien
 * la registró, así que una clave histórica (texto sin cuenta) no casa ninguna.
 */
function filtroDevoluciones(alcance: Alcance, db: Db) {
  const { programId, rango, claveCloser, cohorteId, nombreDeSku, skuId } = alcance;
  const clave = parsearClaveCloser(claveCloser);
  return and(
    eq(devoluciones.programId, programId),
    between(devoluciones.fecha, rango.desde, rango.hasta),
    clave == null ? undefined : clave.tipo === "usuario" ? eq(devoluciones.registradoPorUserId, clave.userId) : sql`false`,
    cohorteId || nombreDeSku || skuId ? inArray(devoluciones.lineaId, lineasDelFiltro(db, programId, { cohorteId, nombreDeSku, skuId })) : undefined,
    porCanal(devoluciones.dealId, alcance, db),
  );
}

/** Alias SQL de `movimientosDeCaja`. */
const MOVIMIENTOS_DE_CAJA = "movimientos_de_caja";

export type TipoDeMovimientoDeCaja = "abono" | "devolucion";

/**
 * La CAJA de un periodo, fila por fila (ticket 242, D-2): los abonos vigentes con fecha en el periodo MÁS las
 * devoluciones vigentes con fecha en el periodo, estas con monto NEGATIVO. Una devolución resta en SU fecha: la caja
 * del mes del pago no cambia. Es la única definición de caja: la cifra (`cajaRecaudada`), su reparto por closer y por
 * origen, la serie diaria y la lista detrás de la cifra leen esta subconsulta, así que la suma de la lista cuadra con
 * la cifra. La comisión se paga sobre estos mismos movimientos (ADR 0165). Ventas no la lee: una devolución total ya saca
 * la venta por Cierre Perdido.
 *
 * Una sola ida a la base: es una subconsulta (`union all`) que cada lector agrupa. Sus columnas llevan el prefijo `caja_`
 * porque drizzle las nombra sin la tabla: `id` o `fecha` chocarían con las de `deals` o `users` en un join. Nunca suma monedas distintas:
 * todo lector agrupa por `moneda`. `nota` es la nota del abono o el motivo de la devolución.
 */
export function movimientosDeCaja(alcance: Alcance, db: Db) {
  const deAbonos = db.select({
    tipo: sql<TipoDeMovimientoDeCaja>`'abono'::text`.as("caja_tipo"),
    id: sql<string>`${abonos.id}`.as("caja_id"),
    dealId: sql<string>`${abonos.dealId}`.as("caja_deal_id"),
    lineaId: sql<string>`${abonos.lineaId}`.as("caja_linea_id"),
    fecha: sql<string>`${abonos.fecha}`.as("caja_fecha"),
    moneda: sql<string>`${abonos.moneda}`.as("caja_moneda"),
    monto: sql<string>`${abonos.monto}`.as("caja_monto"),
    registradoPorUserId: sql<string | null>`${abonos.registradoPorUserId}`.as("caja_registrado_por"),
    closerTexto: sql<string | null>`${abonos.closerId}`.as("caja_closer_texto"),
    nota: sql<string | null>`${abonos.nota}`.as("caja_nota"),
  }).from(abonos).where(and(filtroCaja(alcance, db), vigente(abonos)));
  const deDevoluciones = db.select({
    tipo: sql<TipoDeMovimientoDeCaja>`'devolucion'::text`.as("caja_tipo"),
    id: sql<string>`${devoluciones.id}`.as("caja_id"),
    dealId: sql<string>`${devoluciones.dealId}`.as("caja_deal_id"),
    lineaId: sql<string>`${devoluciones.lineaId}`.as("caja_linea_id"),
    fecha: sql<string>`${devoluciones.fecha}`.as("caja_fecha"),
    moneda: sql<string>`${devoluciones.moneda}`.as("caja_moneda"),
    monto: sql<string>`-${devoluciones.monto}`.as("caja_monto"),
    registradoPorUserId: sql<string | null>`${devoluciones.registradoPorUserId}`.as("caja_registrado_por"),
    closerTexto: sql<string | null>`null::text`.as("caja_closer_texto"),
    nota: sql<string | null>`${devoluciones.motivo}`.as("caja_nota"),
  }).from(devoluciones).where(and(filtroDevoluciones(alcance, db), vigente(devoluciones)));
  return deAbonos.unionAll(deDevoluciones).as(MOVIMIENTOS_DE_CAJA);
}

export type MovimientosDeCaja = ReturnType<typeof movimientosDeCaja>;

/** La suma de la caja (abonos menos devoluciones) de las filas agrupadas, en `float8`; agrupar siempre por moneda. */
export function sumaDeCaja(caja: MovimientosDeCaja) {
  return sql<number>`coalesce(sum(${caja.monto}), 0)::float8`;
}

/**
 * Quien registró cada movimiento de caja, unido a `users`: la FK manda; un abono histórico sin FK casa la cuenta cuyo
 * `closer_id` normaliza igual a su texto. La identidad del comparativo, igual que `porClaveConFk` al filtrar.
 */
export function usuarioDelMovimiento(caja: MovimientosDeCaja) {
  return or(
    eq(users.id, caja.registradoPorUserId),
    and(isNull(caja.registradoPorUserId), eq(claveDeCloserSql(users.closerId), claveDeCloserSql(sql`${caja.closerTexto}`))),
  );
}

/**
 * Etiqueta visible de quien registró el movimiento (exige el join de `usuarioDelMovimiento`). La FK manda; solo un abono
 * histórico sin FK cae al texto copiado, hasta el corte del ticket 159.
 */
export function closerDelMovimiento(caja: MovimientosDeCaja) {
  return sql<string | null>`case
    when ${caja.registradoPorUserId} is not null
      then ${etiquetaDeCloserSql()}
    else ${caja.closerTexto}
  end`;
}

/**
 * Las líneas del ciclo o del SKU pedidos (512): con esos filtros, el dinero se cuenta por línea y no por deal.
 * Un deal con Virtual C3 y Virtual C4 aporta a C4 solo su línea C4: sus abonos y su valor. La línea anulada
 * se incluye a propósito, porque la vigencia del dinero la decide el abono (`vigente(abonos)` en cada lector).
 */
function lineasDelFiltro(
  db: Db,
  programId: string,
  { cohorteId, nombreDeSku, skuId }: { cohorteId?: FiltroDeCohorte; nombreDeSku?: string | null; skuId?: string | null },
) {
  return lineasConFiltro(db, programId, { cohorteIds: cohortesDelFiltro(cohorteId), nombresDeSku: [nombreDeSku], skuIds: [skuId] });
}

export function filtroLlamadas(alcance: Alcance, db: Db) {
  const { programId, rango, claveCloser, cohorteId, nombreDeSku, skuId, soloDealsDe } = alcance;
  return and(
    eq(calls.programId, programId),
    between(fechaAnclaCall(), rango.desde, rango.hasta),
    porClaveDeLlamada(claveCloser),
    cohorteId ? inArray(calls.dealId, dealsDeLaCohorte(db, programId, cohorteId)) : undefined,
    nombreDeSku || skuId ? inArray(calls.dealId, dealsConSku(db, programId, { nombreDeSku, skuId, cohorteId })) : undefined,
    soloDealsDe
      ? "area" in soloDealsDe
        ? inArray(calls.dealId, dealsDelArea(db, programId, soloDealsDe.area))
        : soloDealsDe.ids.length === 0
          ? sql`false`
          : inArray(calls.dealId, soloDealsDe.ids)
      : undefined,
    porCanalDeLlamada(alcance, db),
    llamadaSinDealAnulado(db),
  );
}

/** Quien pertenece al alcance de una venta: programa, closer y cohorte del deal. Lo comparten la cifra y la serie. */
function deDealEnAlcance(alcance: Alcance, db: Db) {
  return and(delFiltroDeDeals(alcance, db), porClaveDeDeal(alcance.claveCloser));
}

/**
 * Los deals del programa cuyo envío de origen cae en el ÁREA dada (419): la misma regla de área que agrupa las
 * ventas en `hechos/venta.ts` (`dimensionesDeOrigen` sobre `deals.submission_origen_id`), así que la lista de
 * ventas filtrada por área cuenta lo mismo que la cifra de ventas de esa área. Un deal sin envío es
 * `sin_envio_origen`. Subconsulta cerrada, sin correlación (AGENTS.md).
 */
export function dealsDelArea(db: Db, programId: string, area: string) {
  const { area: areaDelDeal } = dimensionesDeOrigen(submissions.id, submissions.utmSource, submissions.utmMedium, deals.programId);
  return db
    .select({ id: deals.id })
    .from(deals)
    .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
    .where(and(eq(deals.programId, programId), eq(areaDelDeal, area), vigente(deals)));
}

/**
 * Los deals del programa cuyo envío de origen es del canal dado, con la regla de `dealsDelArea`. `null` es «Sin UTM» (hubo
 * envío, sin fuente) y `CANAL_SIN_ENVIO` es el deal sin envío: dos grupos distintos.
 */
export function dealsDelCanal(db: Db, programId: string, canal: string | null) {
  const { canal: canalDelDeal } = dimensionesDeOrigen(submissions.id, submissions.utmSource, submissions.utmMedium, deals.programId);
  return db
    .select({ id: deals.id })
    .from(deals)
    .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
    .where(and(eq(deals.programId, programId), canal === null ? isNull(canalDelDeal) : eq(canalDelDeal, canal), vigente(deals)));
}

export function filtroCierres(alcance: Alcance, db: Db) {
  return and(deDealEnAlcance(alcance, db), inArray(deals.id, idsDeVentasEn(db, alcance.rango)));
}

function cortesiasEn(db: Db, rango: Rango) {
  return db
    .select({ dealId: dealEtapaHistorial.dealId })
    .from(dealEtapaHistorial)
    .innerJoin(deals, and(eq(deals.id, dealEtapaHistorial.dealId), eq(deals.cortesia, true), vigente(deals)))
    .where(esMovimientoDeVenta(db))
    .groupBy(dealEtapaHistorial.dealId)
    .having(vendidoEnElRango(rango));
}

export function filtroCortesias(alcance: Alcance, db: Db) {
  return and(
    eq(deals.programId, alcance.programId),
    inArray(deals.id, cortesiasEn(db, alcance.rango)),
    porClaveDeDeal(alcance.claveCloser),
    porCohorteDeDeal(db, alcance.cohorteId),
    porSkuDeDeal(alcance, db),
    porCanal(deals.id, alcance, db),
  );
}

/**
 * UN ancla de fecha del lead (ADR 0115 N1, ticket 389): el dia de Bogota de su primera aplicacion.
 * Sin respaldo a proposito: la ingesta la escribe al nacer el lead (N6) y la base lo exige para un
 * lead de formulario; leer con `coalesce` escondia los que nacieron sin ella.
 */
export function fechaAnclaLead() {
  return diaEnBogota(leads.fechaPrimeraAplicacion);
}

/**
 * "¿Cuando entro a la base?" para la lista Leads: el instante de la primera aplicacion si vino del
 * formulario (la misma que `fechaAnclaLead`), y el alta si fue creado a mano (no aplico a nada). Es
 * una respuesta por TIPO de entrada, no un parche sobre un dato faltante.
 */
export function fechaDeEntradaDelLead() {
  return sql<Date>`case when ${leads.entrada} = 'formulario' then ${leads.fechaPrimeraAplicacion} else ${leads.createdAt} end`;
}

export function filtroLeads(alcance: Alcance, db: Db) {
  const { programId, rango, claveCloser, cohorteId, nombreDeSku, skuId } = alcance;
  return and(
    eq(leads.programId, programId),
    eq(leads.entrada, "formulario"),
    between(fechaAnclaLead(), rango.desde, rango.hasta),
    // No hay atribución por closer de esta métrica: jamás devolver el programa entero.
    claveCloser ? sql`false` : undefined,
    // Un lead es de la cohorte si tiene un deal vigente en ella.
    cohorteId && db
      ? inArray(leads.id, db.select({ id: deals.leadId }).from(deals).where(and(
          eq(deals.programId, programId), dealEnCiclo(db, cohorteId), vigente(deals))))
      : undefined,
    nombreDeSku || skuId
      ? inArray(leads.id, db.select({ id: deals.leadId }).from(deals).where(and(
          eq(deals.programId, programId), porSkuDeDeal(alcance, db), vigente(deals))))
      : undefined,
    alcance.canal !== undefined
      ? inArray(leads.id, db.select({ id: deals.leadId }).from(deals).where(and(
          eq(deals.programId, programId), porCanal(deals.id, alcance, db), vigente(deals))))
      : undefined,
  );
}

/**
 * El dia (Bogota) en que nacio un deal (ticket 138, GC-07): el de su envio de origen, que es
 * cuando la persona lleno el formulario; sin envio (historico o alta manual), su alta en el CRM.
 * Exige un `left join` de `submissions` por `deals.submissionOrigenId`.
 */
export function fechaAnclaDealCreado() {
  return diaDeCreacionDelDeal();
}

/**
 * El dia (Bogota) en que se AGENDO una llamada (ticket 138): cuando entro su fila, por el
 * webhook de Calendly o a mano. No es `fechaAgenda`, que es el dia de la cita: una agenda hecha
 * hoy para el martes es una agenda de hoy. Es la misma fecha que usa la tabla de Pauta.
 */
export function fechaAnclaAgendaCreada() {
  return diaEnBogota(calls.createdAt);
}

/** El día (Bogotá) en que se completó un envío de formulario. */
export function fechaAnclaEnvio() {
  return diaDeEnvio();
}

/**
 * Generar deals y agendas es del programa, no de un closer: un deal nace sin dueño. Como los
 * leads, con closer no se devuelve nada, jamas el programa entero. Exige el join de arriba.
 */
export function filtroDealsCreados(alcance: Alcance, db: Db) {
  const { programId, rango, claveCloser, cohorteId } = alcance;
  return and(
    eq(deals.programId, programId),
    between(fechaAnclaDealCreado(), rango.desde, rango.hasta),
    claveCloser ? sql`false` : undefined,
    porCohorteDeDeal(db, cohorteId),
    porSkuDeDeal(alcance, db),
    porCanal(deals.id, alcance, db),
  );
}

export function filtroAgendasCreadas(alcance: Alcance, db: Db) {
  const { programId, rango, claveCloser, cohorteId, nombreDeSku, skuId } = alcance;
  return and(
    eq(calls.programId, programId),
    between(fechaAnclaAgendaCreada(), rango.desde, rango.hasta),
    claveCloser ? sql`false` : undefined,
    cohorteId ? inArray(calls.dealId, dealsDeLaCohorte(db, programId, cohorteId)) : undefined,
    nombreDeSku || skuId ? inArray(calls.dealId, dealsConSku(db, programId, { nombreDeSku, skuId, cohorteId })) : undefined,
    porCanalDeLlamada(alcance, db),
    llamadaSinDealAnulado(db),
  );
}

/**
 * Los deals creados del rango que ya agendaron (A-167): con al menos una llamada vigente
 * agendada a más tardar el último día del rango. Así el último punto de la curva de Deals contra
 * agendas cuadra con esta lista también en un periodo pasado. Exige el join de `filtroDealsCreados`.
 */
export function filtroDealsQueAgendaron(alcance: Alcance, db: Db) {
  return and(
    filtroDealsCreados(alcance, db),
    inArray(
      deals.id,
      db
        .select({ id: calls.dealId })
        .from(calls)
        .where(and(
          eq(calls.programId, alcance.programId),
          lte(fechaAnclaAgendaCreada(), alcance.rango.hasta),
          vigente(calls),
        )),
    ),
  );
}

/**
 * Si la persona terminó el formulario hasta el cierre del rango (381, D1). La clasificación es
 * por lead y programa, no por el primer envío que abrió el deal: un parcial seguido de un envío
 * completo es completo. Sin `submission_origen_id` el deal es manual y no pertenece a ninguna
 * mitad. El subquery no está correlacionado: así Drizzle no pierde la calificación de columnas.
 */
export type OrigenDeDeal = "completo" | "parcial";

function leadsConFormularioCompleto(alcance: Alcance) {
  return sql`(
    select "submissions"."lead_id"
    from "submissions"
    inner join "sources" on "sources"."id" = "submissions"."source_id"
    where "sources"."program_id" = ${alcance.programId}
      and "submissions"."lead_id" is not null
      and "submissions"."es_parcial" = false
      and ${diaDeEnvio()} <= ${alcance.rango.hasta}
  )`;
}

export function filtroDealsDesde(origen: OrigenDeDeal, alcance: Alcance, db: Db) {
  const completos = inArray(deals.leadId, leadsConFormularioCompleto(alcance));
  return and(
    filtroDealsCreados(alcance, db),
    isNotNull(deals.submissionOrigenId),
    origen === "completo" ? completos : notInArray(deals.leadId, leadsConFormularioCompleto(alcance)),
  );
}

/** Los deals de una mitad que ya agendaron: el mismo universo que `filtroDealsDesde`, no el total (N2). */
export function filtroDealsDesdeQueAgendaron(origen: OrigenDeDeal, alcance: Alcance, db: Db) {
  const completos = inArray(deals.leadId, leadsConFormularioCompleto(alcance));
  return and(
    filtroDealsQueAgendaron(alcance, db),
    isNotNull(deals.submissionOrigenId),
    origen === "completo" ? completos : notInArray(deals.leadId, leadsConFormularioCompleto(alcance)),
  );
}

/** El movimiento que da fecha a la venta, sin correlación ni duplicar sus etapas. */
export function primerosMovimientosDeVenta(db: Db) {
  return db
    .selectDistinctOn([dealEtapaHistorial.dealId], { id: dealEtapaHistorial.id })
    .from(dealEtapaHistorial)
    .where(esMovimientoDeVenta(db))
    .orderBy(dealEtapaHistorial.dealId, dealEtapaHistorial.fecha, dealEtapaHistorial.id);
}

/**
 * Una agenda FUTURA (ticket 189): la cita del rango cuya hora todavía no llega y que sigue
 * agendada. Es agenda, no resultado: no entra al no-show ni a ninguna tasa. La cancelada y la
 * reagendada no son una cita que viene (la reagendada la representa su cita nueva).
 */
export function filtroAgendasFuturas(alcance: Alcance, db: Db, ahora: Date) {
  return and(
    filtroLlamadas(alcance, db),
    eq(calls.resultado, "agendada"),
    or(gt(calls.fechaAgenda, ahora), and(isNull(calls.fechaAgenda), gt(calls.fechaLlamada, ahora))),
  );
}

/** Las citas cuyo resultado explícito fue no show, dentro del universo común de llamadas. */
export function filtroNoShows(alcance: Alcance, db: Db) {
  return and(filtroLlamadas(alcance, db), noAsistioSql());
}

export const ETAPAS_CERRADAS: readonly EtapaDeal[] = ["ganado_completo", "cierre_perdido"];

/**
 * Qué hacer con los negocios ya cerrados (ganados o perdidos) al contar citas sin resultado. Se DECLARA en cada
 * llamada (ticket 353, C-06): antes cuatro predicados contaban 251 contra 255 sin decir por qué.
 *  - `excluir`: lo que hay que ponerse al día (Inbox, bandera del Hub, "Sin resultado"): una cita vieja de un deal ya
 *    cerrado no se persigue.
 *  - `incluir`: la cobertura del show por cita (`citaDebidaSinMarcar`): una venta con la llamada sin marcar es justo
 *    lo que hay que ver.
 */
export type NegociosCerrados = "excluir" | "incluir";

/**
 * LA cita pasada sin resultado (353): sigue `agendada` aunque su hora (`coalesce(fecha_agenda, fecha_llamada)`)
 * ya pasó. El reloj entra como parámetro. Si excluye cerrados, el llamador debe haber unido `deals`. Que siga o no
 * el periodo lo decide el llamador con `filtroLlamadas`; el Inbox no lo usa y la bandera del Hub sí.
 */
export function citaVencidaSinResultado(ahora: Date, negociosCerrados: NegociosCerrados) {
  return and(
    eq(calls.resultado, "agendada"),
    llamadaYaDebiaOcurrir(ahora),
    negociosCerrados === "excluir" ? notInArray(deals.etapa, [...ETAPAS_CERRADAS]) : undefined,
  );
}


/**
 * La cita ya debía haber empezado al instante de corte compartido por cifra y lista. Es el
 * `coalesce(fecha_agenda, fecha_llamada) <= ahora` escrito con operadores de drizzle sobre las
 * columnas: un `Date` dentro de `sql` llega crudo al driver y depende de su conversión implícita.
 */
function llamadaYaDebiaOcurrir(ahora: Date) {
  return or(lte(calls.fechaAgenda, ahora), and(isNull(calls.fechaAgenda), lte(calls.fechaLlamada, ahora)));
}

/**
 * La cita que cuenta en el denominador del show: ya debía ocurrir o ya ocurrió, y no está cancelada ni reagendada.
 * Las canceladas y reagendadas se informan aparte y nunca entran a una tasa; la cifra de Hoy y su lista importan esta
 * MISMA función. Antes la cifra las contaba y la lista de Citas del día no.
 */
export function citaDebida(ahora: Date) {
  return and(citaNiCanceladaNiReagendada(), or(llamadaYaDebiaOcurrir(ahora), llamadaOcurrio()));
}

/**
 * Una cita debida a la que el closer todavía no le marcó resultado (sigue "agendada" aunque su hora ya pasó).
 * Es la parte del denominador que NO se puede juzgar: no es un no show, es un dato que falta. No excluye los
 * negocios cerrados: una venta con la llamada sin marcar es justo lo que hay que ver.
 */
export function citaDebidaSinMarcar(ahora: Date) {
  return and(citaDebida(ahora), citaVencidaSinResultado(ahora, "incluir"));
}

/** El complemento: la cita todavía no llega al corte. Operadores de drizzle, nunca un `Date` dentro de `sql`. */
export function citaPorVenir(ahora: Date) {
  return or(gt(calls.fechaAgenda, ahora), and(isNull(calls.fechaAgenda), gt(calls.fechaLlamada, ahora)));
}
