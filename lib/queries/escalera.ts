import { and, eq, inArray, or, sql } from "drizzle-orm";
import { columnasUtmDelEnvio, type utmsDeLaProyeccion } from "@/lib/atribucion/utm-del-envio";
import { abonos, calls, deals, programs, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { etiquetaDeCloser, normalizarCloserId, parsearClaveCloser } from "@/lib/closers/identidad";
import { CLAVE_SIN_DUENO } from "@/lib/queries/embudo-con-filas";
import { diasHabilesEntre, diaDeCalendario, esDiaHabil } from "@/lib/dias-habiles";
import { RESULTADOS_FALLIDOS } from "@/lib/deals/mover-etapa";
import { resultadosQueOcurrieronComoLiterales } from "@/lib/deals/resultados-de-llamada";
import type { Rango } from "@/lib/queries/dashboard";
import {
  citaVencidaSinResultado, claveDeFiltroDeDeals, delFiltroDeDeals, fechaAnclaCall, ventasConDiaEn, type FiltroDeDeals,
} from "@/lib/queries/metricas-filtros";
import { diaDeCreacionDelDeal } from "@/lib/queries/hechos/fechas";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { ESCALONES, GRUPOS_DE_CIERRE, type Escalon, type GrupoDeCierre } from "@/lib/escalones";

export {
  ESCALONES,
  GRUPOS_DE_CIERRE,
  NOMBRE_DE_ESCALON,
  type Escalon,
  type GrupoDeCierre,
} from "@/lib/escalones";
import { ciclosPorDeal, cohortesDelFiltro, type FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";

/**
 * La escalera de conversión (ADR 0109, ticket 319): en qué escalón paga, o se queda, cada deal.
 *
 * UNA sola función decide el escalón de un deal (`escalonDeDeal`, pura) y UNA lo carga
 * (`cargarEscalera`). Toda vista (Hub, media, insights) importa de aquí; ninguna recalcula un
 * escalón. El escalón se calcula al leer y nunca se guarda: un deal que paga sube de escalón solo.
 *
 * El universo de un periodo (ADR 0109 punto 1, precisado en `docs/metricas.md`):
 *  - los deals VENDIDOS en el periodo (`ventasConDiaEn`, la misma definición de venta del Hub, ADR
 *    0024) caen en los escalones 1 a 4 (`ESCALONES_QUE_PAGARON`), así que su suma es exactamente las
 *    ventas del periodo;
 *  - los deals CREADOS en el periodo que todavía no se han vendido caen en los escalones 5 a 7.
 * Un deal creado en el periodo y vendido después sale de 5-7 y entra a 1-4 en el periodo de su venta.
 * Las cortesías no son ventas ni intentos de venta: quedan fuera.
 *
 * ponytail: se decide en memoria sobre los deals y las llamadas del programa (a ~3.000 leads por
 * programa es gratis y la regla se lee; AGENTS.md). Si un programa pasara de ~50.000 deals, mover el
 * `first abono` y la primera cita atendida a SQL con un `DISTINCT ON`.
 */

export function esGrupoDeCierre(valor: string | undefined): valor is GrupoDeCierre {
  return valor !== undefined && valor in GRUPOS_DE_CIERRE;
}

function grupoSinPartir(escalon: Exclude<Escalon, "atendio_no_compro">): GrupoDeCierre {
  return (Object.entries(GRUPOS_DE_CIERRE) as [GrupoDeCierre, readonly Escalon[]][])
    .find(([, escalones]) => escalones.includes(escalon))![0];
}

/**
 * Agrupación de lectura de gerencia; no cambia el escalón que decide la fórmula. «Atendió y no compró» se parte por la
 * etapa del deal: Perdido si está en `cierre_perdido`, Sigue abierto en cualquier otra. Los demás escalones no miran la etapa.
 */
export function grupoDeCierre(escalon: Escalon, etapa: string): GrupoDeCierre {
  if (escalon === "atendio_no_compro") return etapa === "cierre_perdido" ? "perdido" : "sigue_abierto";
  return grupoSinPartir(escalon);
}

/** El grupo de una VENTA: no depende de la etapa porque una venta nunca es «Atendió y no compró». */
export function grupoDeVenta(escalon: Escalon): GrupoDeCierre {
  if (escalon === "atendio_no_compro") throw new Error("grupoDeVenta: una venta no puede estar en «Atendió y no compró»");
  return grupoSinPartir(escalon);
}

/** Si el deal cae en el grupo: la pertenencia que usan la lista, la cifra y la ficha. */
export function esDelGrupoDeCierre(deal: Pick<DealEnLaEscalera, "escalon" | "etapa">, grupo: GrupoDeCierre): boolean {
  return grupoDeCierre(deal.escalon, deal.etapa) === grupo;
}

/** Los escalones de una venta: su suma es las ventas del periodo. Los tres primeros son los medibles. */
export const ESCALONES_QUE_PAGARON: readonly Escalon[] = ["pago_en_llamada", "pago_rapido", "pago_despues", "pago_sin_llamada"];

/**
 * Los grupos de cierre en que cae una VENTA (los que solo reúnen escalones que pagaron): los valores de la dimensión
 * `grupo_de_cierre` del hecho venta. «Perdido», «Sigue abierto» y «No llegaron a la llamada» son de deals sin vender y no entran.
 */
export const GRUPOS_DE_VENTA = (Object.keys(GRUPOS_DE_CIERRE) as GrupoDeCierre[])
  .filter((grupo) => GRUPOS_DE_CIERRE[grupo].every((escalon) => ESCALONES_QUE_PAGARON.includes(escalon)));

export function esEscalon(valor: string | undefined): valor is Escalon {
  return (ESCALONES as readonly string[]).includes(valor ?? "");
}

/** Lo que el CRM sabe de un deal para ubicarlo; todos los días son de calendario de Bogotá. */
export interface HechosDeEscalera {
  /** Es una venta del periodo (el universo de los escalones 1 a 4). */
  vendido: boolean;
  /** Día del primer abono vigente de ticket, si hay. */
  primerAbono: string | null;
  /** Días de las citas atendidas (resultado que prueba que ocurrió), vigentes. */
  citasAtendidas: readonly string[];
  /**
   * Hay alguna cita VENCIDA sin atender: su hora ya pasó y su resultado es de llamada fallida (no show
   * o cancelada). Una cita pendiente (futura, agendada sin resultado o reagendada) no es una cita que
   * haya sucedido y no cuenta (ADR 0109, enmienda del 28-oct).
   */
  citaVencidaSinAtender: boolean;
  /**
   * Alguna cita sigue `agendada` con la hora ya pasada (353, C-05): un dato que falta, no un no show. NO mueve al deal
   * de escalón (sigue en "Dejó datos y sin cita ocurrida" si no hay otra cita); la escalera lo cuenta aparte con
   * `citaSinResultado`. Incluye negocios cerrados: la escalera ya separó las ventas.
   */
  citaPasadaSinResultado: boolean;
}

export interface UbicacionEnLaEscalera {
  escalon: Escalon;
  /** Días hábiles de la cita al primer abono (0 = el mismo día); solo si pagó y hay cita atendida. */
  diasCitaAPago: number | null;
  /**
   * El deal NO vendido tiene una cita pasada sin resultado (353, C-05). Es una marca APARTE del escalón: el deal sigue
   * donde la fórmula lo puso y la pantalla cuenta "cita pasada sin resultado" con su lista, para que 245 de 999 deals
   * no se lean como "dejó datos" cuando en realidad el closer no marcó la llamada.
   */
  citaSinResultado: boolean;
}

/**
 * Los días hábiles que pasan DESPUÉS de `cita` hasta `pago`, inclusive este último (sábado y
 * domingo no cuentan; los festivos sí). El mismo día es 0.
 */
export function diasHabilesDespuesDe(cita: string, pago: string): number {
  return Math.max(0, diasHabilesEntre(cita, pago) - (esDiaHabil(cita) ? 1 : 0));
}

/**
 * El escalón de UN deal (ADR 0109 punto 2), en orden de precedencia. `corte` nulo: no hay un corte
 * de "rápido" y los escalones 2 y 3 se juntan en "pagó después".
 */
export function escalonDeDeal(hechos: HechosDeEscalera, corte: number | null): UbicacionEnLaEscalera {
  return { ...ubicarEnEscalon(hechos, corte), citaSinResultado: !hechos.vendido && hechos.citaPasadaSinResultado };
}

function ubicarEnEscalon(hechos: HechosDeEscalera, corte: number | null): Omit<UbicacionEnLaEscalera, "citaSinResultado"> {
  if (hechos.vendido) {
    const pago = hechos.primerAbono;
    // La primera cita atendida que no es posterior al primer abono (Mani, 17-dic; ADR 0162): pagar el día de una segunda
    // llamada es cerrar días después de la primera, no en la llamada.
    const cita = pago === null
      ? null
      : [...hechos.citasAtendidas].filter((dia) => dia <= pago).sort().at(0) ?? null;
    // Sin una llamada atendida anterior al pago no hay contra qué medir (ADR 0109, enmienda del 28-oct): ventas migradas de
    // las hojas, cerradas solo por setteo (por ejemplo, por WhatsApp) o cuya llamada no se anotó.
    if (pago === null || cita === null) return { escalon: "pago_sin_llamada", diasCitaAPago: null };
    const dias = diasHabilesDespuesDe(cita, pago);
    if (cita === pago) return { escalon: "pago_en_llamada", diasCitaAPago: 0 };
    if (corte !== null && dias <= corte) return { escalon: "pago_rapido", diasCitaAPago: dias };
    return { escalon: "pago_despues", diasCitaAPago: dias };
  }
  if (hechos.citasAtendidas.length > 0) return { escalon: "atendio_no_compro", diasCitaAPago: null };
  if (hechos.citaVencidaSinAtender) return { escalon: "agendo_no_se_presento", diasCitaAPago: null };
  // Sin ninguna cita que haya sucedido (ni siquiera las pendientes cuentan): la escalera mide lo ocurrido.
  return { escalon: "dejo_datos", diasCitaAPago: null };
}

const SIN_CALIDAD = "Sin calidad";

/** Los UTM crudos del envio que abrio el deal (`utmsDelEnvio` los interpreta); nulo si el deal no tiene envio de origen. */
export type EnvioDeOrigen = Parameters<typeof utmsDeLaProyeccion>[0];

export interface DealEnLaEscalera extends UbicacionEnLaEscalera {
  dealId: string;
  /** El día de la venta (escalones 1 a 4) o el de creación del deal (5 a 7), de Bogotá. */
  fecha: string;
  etapa: string;
  closer: string | null;
  claveCloser: string;
  /** Para el filtro de closer: la cuenta del dueño y su texto histórico (`users.closer_id`). */
  ownerUserId: string | null;
  ownerCloserId: string | null;
  /**
   * Los ciclos del deal por sus SKUs (`ciclosPorDeal`, la regla de `dealEnCiclo`): el filtro y la apertura por cohorte
   * en memoria preguntan aquí, no por la cohorte derivada, para que la lista diga lo mismo que la cifra filtrada en SQL.
   */
  ciclosIds: readonly string[];
  /** La calidad del envío que abrió el deal, tal como llegó; `SIN_CALIDAD` si no la trae. */
  calidad: string;
  /** El origen del deal: lo que Pauta reparte por canal y campana. */
  envio: EnvioDeOrigen | null;
}

export interface EscaleraCargada {
  /** Días hábiles del corte de "pagó rápido"; nulo = el programa no lo definió. */
  corteDias: number | null;
  deals: DealEnLaEscalera[];
}

const RANGO_TOTAL: Rango = { desde: "1900-01-01", hasta: "2999-12-31" };

/** El corte de "pagó rápido" de varios programas en una lectura (438); cada uno con la clave de su lectura de uno. */
function cortesPagoRapido(db: Db, programIds: readonly string[]) {
  return unaVezPorElemento(db, programIds, (programId) => claveDe("cortePagoRapidoDelPrograma", programId), async (porLeer) => {
    const filas = await db.select({ id: programs.id, corte: programs.cortePagoRapidoDias }).from(programs)
      .where(inArray(programs.id, porLeer));
    return porLeer.map((programId) => filas.filter((fila) => fila.id === programId).map(({ corte }) => ({ corte })));
  });
}

/**
 * Las ventas de TODO el programa con su dia (392): `ventasConDiaEn` sin limite de fechas, porque la escalera y el
 * ROAS miden la vida entera del deal y no un periodo. No es otra definicion de venta.
 */
export async function ventasDelPrograma(db: Db, programId: string, dealIds?: readonly string[]) {
  if (!dealIds) return (await ventasDeProgramas(db, [programId]))[0];
  return unaVezPorSolicitud(db, claveDe("ventasDelPrograma", programId, dealIds), () => {
    const ventas = ventasConDiaEn(db, RANGO_TOTAL).as("ventas_de_la_escalera");
    return db.select({ dealId: ventas.dealId, dia: ventas.dia }).from(ventas)
      .innerJoin(deals, and(eq(deals.id, ventas.dealId), vigente(deals)))
      .where(and(
        eq(deals.programId, programId),
        inArray(deals.id, [...dealIds]),
        incluyendoAnulados(ventas),
      ));
  });
}

/**
 * Las ventas de VARIOS programas con una lectura (438): la consulta de `ventasDelPrograma` con el programa en el
 * select, repartida en memoria por programa. Cada uno queda con la clave de `ventasDelPrograma` sin ids.
 */
export function ventasDeProgramas(db: Db, programIds: readonly string[]): Promise<Array<Array<{ dealId: string; dia: string }>>> {
  return unaVezPorElemento(db, programIds, (programId) => claveDe("ventasDelPrograma", programId, undefined), async (porLeer) => {
    const ventas = ventasConDiaEn(db, RANGO_TOTAL).as("ventas_de_la_escalera");
    const filas = await db.select({ programId: deals.programId, dealId: ventas.dealId, dia: ventas.dia }).from(ventas)
      .innerJoin(deals, and(eq(deals.id, ventas.dealId), vigente(deals)))
      .where(and(inArray(deals.programId, porLeer), incluyendoAnulados(ventas)));
    return porLeer.map((programId) => filas.filter((fila) => fila.programId === programId).map(({ dealId, dia }) => ({ dealId, dia })));
  });
}

/** De estos deals, cuáles son venta. El filtro va sobre `ventasConDiaEn`, que así agrupa solo los pedidos y no todo el programa. */
export async function dealsVendidos(db: Db, dealIds: readonly string[]): Promise<Set<string>> {
  if (dealIds.length === 0) return new Set();
  const ventas = ventasConDiaEn(db, RANGO_TOTAL).as("ventas_de_estos_deals");
  const filas = await db.select({ dealId: ventas.dealId }).from(ventas).where(and(inArray(ventas.dealId, [...dealIds]), incluyendoAnulados(ventas)));
  return new Set(filas.map((fila) => fila.dealId));
}

type LoteDeEscalera = { programId: string; dealIds: readonly string[]; vendidos: ReadonlySet<string> };

/**
 * El primer abono de ticket de cada deal de varios lotes en una lectura (438): no depende del instante, así que cada
 * lote queda en la memoria con la clave de su lectura de uno. Agrupar por programa y deal da el mismo mínimo que por
 * deal dentro de un programa.
 */
function primerosAbonosDeLotes(db: Db, lotes: readonly LoteDeEscalera[]) {
  return unaVezPorElemento(db, lotes, (lote) => claveDe("primerosAbonosDeTicket", lote.programId, lote.dealIds), async (porLeer) => {
    const filas = await db
      .select({ programId: abonos.programId, dealId: abonos.dealId, primero: sql<string>`min(${abonos.fecha})` }).from(abonos)
      .where(and(or(...porLeer.map((lote) => and(eq(abonos.programId, lote.programId), inArray(abonos.dealId, [...lote.dealIds])))),
        vigente(abonos)))
      .groupBy(abonos.programId, abonos.dealId);
    return porLeer.map((lote) => {
      const ids = new Set(lote.dealIds);
      return filas.filter((fila) => fila.programId === lote.programId && ids.has(fila.dealId))
        .map(({ dealId, primero }) => ({ dealId, primero }));
    });
  });
}

/** Las citas vigentes de varios lotes en una lectura, con su programa para repartirlas (438). */
function citasDeLotes(db: Db, lotes: readonly LoteDeEscalera[], ahora: Date) {
  // Una vez por solicitud (528): la escalera del Hub y la del ROAS ubican los mismos vendidos con el mismo `ahora`.
  return unaVezPorSolicitud(db, claveDe("citasDeLotesDeEscalera", lotes.map((lote) => claveDe(lote.programId, lote.dealIds)), ahora), () => db.select({
    programId: calls.programId,
    dealId: calls.dealId,
    dia: fechaAnclaCall(),
    instante: sql<Date>`coalesce(${calls.fechaAgenda}, ${calls.fechaLlamada})`,
    fallida: sql<boolean>`${calls.resultado} in (${sql.raw(RESULTADOS_FALLIDOS.map((r) => `'${r}'`).join(", "))})`,
    sinResultado: sql<boolean>`coalesce(${citaVencidaSinResultado(ahora, "incluir")}, false)`,
    atendida: sql<boolean>`${calls.resultado} in (${sql.raw(resultadosQueOcurrieronComoLiterales())})`,
  }).from(calls).where(and(or(...lotes.map((lote) => and(eq(calls.programId, lote.programId), inArray(calls.dealId, [...lote.dealIds])))),
    vigente(calls))));
}

/**
 * Carga los hechos mínimos de un lote ya clasificado como vendido/no vendido. Es la única puerta
 * para que la ficha y las métricas reutilicen el mismo primer abono, citas y corte de la escalera.
 */
async function cargarHechosDeEscalera(
  db: Db,
  args: LoteDeEscalera,
  ahora: Date = new Date(),
): Promise<{ corteDias: number | null; porDeal: Map<string, HechosDeEscalera> }> {
  return (await cargarHechosDeLotes(db, [args], ahora))[0];
}

/**
 * Los hechos de VARIOS lotes, cada uno de su programa, con tres lecturas en total (438): corte, primer abono y citas.
 * Cada lote toma de las filas solo las de su programa y sus deals, así que sale igual que leído solo.
 */
async function cargarHechosDeLotes(
  db: Db,
  lotes: readonly LoteDeEscalera[],
  ahora: Date,
): Promise<Array<{ corteDias: number | null; porDeal: Map<string, HechosDeEscalera> }>> {
  // Un lote sin deals solo necesita el corte: no se lee nada más por él.
  const conDeals = lotes.filter((lote) => lote.dealIds.length > 0);
  const [cortes, abonosDeLotes, filasCitas] = await Promise.all([
    cortesPagoRapido(db, lotes.map((lote) => lote.programId)),
    primerosAbonosDeLotes(db, conDeals),
    conDeals.length === 0 ? [] : citasDeLotes(db, conDeals, ahora),
  ]);
  const abonosDelLote = new Map(conDeals.map((lote, i) => [lote, abonosDeLotes[i]]));
  return lotes.map((lote, i) => {
    const [programa] = cortes[i];
    const corteDias = programa?.corte ?? null;
    const porDeal = new Map<string, HechosDeEscalera>();
    if (lote.dealIds.length === 0) return { corteDias, porDeal };
    const ids = new Set(lote.dealIds);
    const primerAbono = new Map(abonosDelLote.get(lote)!.map((fila) => [fila.dealId, diaDeCalendario(fila.primero)]));
    const citasPorDeal = new Map<string, { atendidas: string[]; vencida: boolean; sinResultado: boolean }>();
    for (const cita of filasCitas) {
      if (cita.dealId === null || cita.programId !== lote.programId || !ids.has(cita.dealId)) continue;
      const acumulado = citasPorDeal.get(cita.dealId) ?? { atendidas: [], vencida: false, sinResultado: false };
      if (cita.sinResultado) acumulado.sinResultado = true;
      if (cita.atendida) acumulado.atendidas.push(diaDeCalendario(cita.dia));
      else if (cita.fallida && new Date(cita.instante).getTime() <= ahora.getTime()) acumulado.vencida = true;
      citasPorDeal.set(cita.dealId, acumulado);
    }
    for (const dealId of lote.dealIds) {
      const citas = citasPorDeal.get(dealId);
      porDeal.set(dealId, {
        vendido: lote.vendidos.has(dealId),
        primerAbono: primerAbono.get(dealId) ?? null,
        citasAtendidas: citas?.atendidas ?? [],
        citaVencidaSinAtender: citas?.vencida ?? false,
        citaPasadaSinResultado: citas?.sinResultado ?? false,
      });
    }
    return { corteDias, porDeal };
  });
}

/** Carga los hechos y el corte con los que la escalera clasifica un solo deal. */
export async function cargarHechosDeEscaleraDeDeal(
  db: Db,
  args: { programId: string; dealId: string },
  ahora: Date = new Date(),
): Promise<{ hechos: HechosDeEscalera; corteDias: number | null }> {
  const ventas = await ventasDelPrograma(db, args.programId, [args.dealId]);
  const cargados = await cargarHechosDeEscalera(db, {
    programId: args.programId,
    dealIds: [args.dealId],
    vendidos: new Set(ventas.map((venta) => venta.dealId)),
  }, ahora);
  return { hechos: cargados.porDeal.get(args.dealId)!, corteDias: cargados.corteDias };
}

/** Aplica `escalonDeDeal` a los hechos compartidos de un lote. */
async function ubicacionesDeEscalera(
  db: Db,
  args: LoteDeEscalera,
  ahora: Date = new Date(),
): Promise<{ corteDias: number | null; porDeal: Map<string, UbicacionEnLaEscalera> }> {
  return (await ubicacionesDeEscaleraDeLotes(db, [args], ahora))[0];
}

/**
 * `ubicacionesDeEscalera` de VARIOS lotes (uno por programa, por ejemplo) con tres lecturas en total (438). El escalón
 * de un deal depende solo de sus abonos, sus citas y el corte de su programa, no de los demás deals del lote.
 */
export async function ubicacionesDeEscaleraDeLotes(
  db: Db,
  lotes: readonly LoteDeEscalera[],
  ahora: Date = new Date(),
): Promise<Array<{ corteDias: number | null; porDeal: Map<string, UbicacionEnLaEscalera> }>> {
  return (await cargarHechosDeLotes(db, lotes, ahora)).map((cargados) => ({
    corteDias: cargados.corteDias,
    porDeal: new Map([...cargados.porDeal].map(([dealId, hechos]) => [
      dealId,
      escalonDeDeal(hechos, cargados.corteDias),
    ])),
  }));
}

/** Carga la escalera de un programa en un periodo: el escalón de cada deal de su universo. */
export function cargarEscalera(
  db: Db,
  alcance: FiltroDeDeals & { rango: Rango },
  ahora: Date = new Date(),
): Promise<EscaleraCargada> {
  return unaVezPorSolicitud(db, claveDe("cargarEscalera", claveDeFiltroDeDeals(alcance), alcance.rango.desde,
    alcance.rango.hasta, ahora), () => leerEscalera(db, alcance, ahora));
}

/**
 * Los deals candidatos de la escalera de un programa (con su cohorte y SKU). No dependen del rango ni del
 * instante: el rango se aplica en memoria. Separados para compartirse dentro de una solicitud
 * entre llamadas con distinto `ahora` o periodo (447, molde `cajaPorCloser`).
 */
function dealsDeLaEscalera(db: Db, filtro: FiltroDeDeals) {
  return unaVezPorSolicitud(db, claveDe("dealsDeLaEscalera", claveDeFiltroDeDeals(filtro)), () => {
    const delDeal = ciclosPorDeal(db, filtro.programId);
    return db.select({
      id: deals.id,
      etapa: deals.etapa,
      ciclosIds: delDeal.ciclos,
      ownerUserId: deals.ownerUserId,
      ownerCloserId: users.closerId,
      ownerNombre: users.nombre,
      ownerEmail: users.email,
      calidad: submissions.leadQuality,
      envioId: submissions.id,
      envio: columnasUtmDelEnvio,
      creado: diaDeCreacionDelDeal(),
    }).from(deals)
      .innerJoin(delDeal, and(eq(delDeal.dealId, deals.id), incluyendoAnulados(delDeal)))
      .leftJoin(users, eq(users.id, deals.ownerUserId))
      .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
      .where(and(delFiltroDeDeals(filtro, db), eq(deals.cortesia, false), vigente(deals)));
  });
}

async function leerEscalera(
  db: Db,
  alcance: FiltroDeDeals & { rango: Rango },
  ahora: Date,
): Promise<EscaleraCargada> {
  const { programId, rango } = alcance;
  const [dias, filasDeals] = await Promise.all([
    // La venta de un deal y su día vienen de la UNICA definición de venta; se pide de siempre y
    // se reparte en memoria: un deal vendido ayer no es "sin vender" aunque se creara este mes.
    // `ventasConDiaEn` no filtra por programa: se une a `deals` (vigente, INLINE) y se acota aquí.
    ventasDelPrograma(db, programId),
    dealsDeLaEscalera(db, alcance),
  ]);

  const diaDeVenta = new Map(dias.map((fila) => [fila.dealId, diaDeCalendario(fila.dia)]));
  const enRango = (dia: string) => dia >= rango.desde && dia <= rango.hasta;
  const incluidos = filasDeals.filter((deal) => {
    const venta = diaDeVenta.get(deal.id);
    const creado = diaDeCalendario(deal.creado);
    return (venta !== undefined && enRango(venta)) || (venta === undefined && enRango(creado));
  });
  const vendidosEnPeriodo = new Set(incluidos.filter((deal) => diaDeVenta.has(deal.id)).map((deal) => deal.id));
  const ubicaciones = await ubicacionesDeEscalera(db, {
    programId, dealIds: incluidos.map((deal) => deal.id), vendidos: vendidosEnPeriodo,
  }, ahora);
  const resultado: DealEnLaEscalera[] = [];
  for (const deal of incluidos) {
    const venta = diaDeVenta.get(deal.id);
    const creado = diaDeCalendario(deal.creado);
    // Vendidos en el periodo (1 a 4) o creados en el periodo sin vender nunca (5 a 7).
    const vendidoEnElPeriodo = venta !== undefined && enRango(venta);
    const ubicacion = ubicaciones.porDeal.get(deal.id)!;
    resultado.push({
      ...ubicacion,
      dealId: deal.id,
      fecha: vendidoEnElPeriodo ? venta : creado,
      etapa: deal.etapa,
      closer: deal.ownerUserId === null
        ? null
        : etiquetaDeCloser({ closerId: deal.ownerCloserId, nombre: deal.ownerNombre, email: deal.ownerEmail }),
      claveCloser: deal.ownerUserId ?? CLAVE_SIN_DUENO,
      ownerUserId: deal.ownerUserId,
      ownerCloserId: deal.ownerCloserId,
      ciclosIds: deal.ciclosIds,
      calidad: deal.calidad && deal.calidad.trim() !== "" ? deal.calidad : SIN_CALIDAD,
      envio: deal.envioId === null ? null : deal.envio,
    });
  }
  // Más antiguos primero, como toda lista.
  resultado.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.dealId.localeCompare(b.dealId));
  return { corteDias: ubicaciones.corteDias, deals: resultado };
}

/** Las dimensiones por las que se abre la escalera (lista blanca, contrato C-2). */
export type DimensionDeEscalera = "closer" | "calidad" | "cohorte";

export interface FiltrosDeEscalera {
  escalon?: Escalon;
  /** Varios escalones a la vez (Pauta: "ventas" son los cuatro que pagaron). Si viene, manda sobre `escalon`. */
  escalones?: readonly Escalon[];
  /** Solo ventas: pago completo (`ganado_completo`) o parcial (`ganado_parcial`). */
  pago?: "completo" | "parcial";
  claveCloser?: string | null;
  calidad?: string;
  cohorteId?: FiltroDeCohorte;
  /** Solo los deals con cita pasada sin resultado (la lista de la marca aparte, 353). */
  citaSinResultado?: boolean;
  /** Un grupo de cierre: la regla de `grupoDeCierre` sobre escalón y etapa. */
  grupo?: GrupoDeCierre;
}

/**
 * El filtro de closer, con la MISMA regla que `porClaveDeDeal` (la de la lista `cierres`): una cuenta casa
 * por `owner_user_id`; la clave histórica vacía, los deals sin dueño; y una clave histórica con texto, los
 * deals cuyo dueño tiene ese `users.closer_id` (normalizado, ADR 0030). Una clave inválida no filtra.
 */
function delCloser(deal: DealEnLaEscalera, claveCloser: string | null | undefined): boolean {
  const clave = parsearClaveCloser(claveCloser);
  if (clave === null) return true;
  if (clave.tipo === "usuario") return deal.ownerUserId === clave.userId;
  if (clave.clave === "") return deal.ownerUserId === null;
  return deal.ownerUserId !== null && normalizarCloserId(deal.ownerCloserId) === normalizarCloserId(clave.clave);
}

/** Los deals que cumplen los filtros: la cifra, el desglose y la lista salen de aquí. */
export function filtrarEscalera(cargada: EscaleraCargada, filtros: FiltrosDeEscalera): DealEnLaEscalera[] {
  return cargada.deals.filter((deal) =>
    delCloser(deal, filtros.claveCloser)
    && (!filtros.calidad || deal.calidad === filtros.calidad)
    && (!filtros.cohorteId || cohortesDelFiltro(filtros.cohorteId).some((id) => deal.ciclosIds.includes(id)))
    && (!filtros.citaSinResultado || deal.citaSinResultado)
    && (!filtros.escalon || deal.escalon === filtros.escalon)
    && (!filtros.escalones || filtros.escalones.includes(deal.escalon))
    && (!filtros.grupo || esDelGrupoDeCierre(deal, filtros.grupo))
    && (!filtros.pago || deal.etapa === (filtros.pago === "completo" ? "ganado_completo" : "ganado_parcial")));
}

export interface LineaDeEscalon {
  escalon: Escalon;
  deals: number;
  /** Sobre todos los deals del universo filtrado; nulo si no hay ninguno (base cero). */
  porcentaje: number | null;
  /** Mediana de días hábiles de la cita al primer abono; solo en los escalones 2 y 3. */
  diasMedianos: number | null;
}

export interface ResumenDeEscalera {
  total: number;
  lineas: LineaDeEscalon[];
  /** El programa no definió el corte: "pagó rápido" no existe y sus pagos están en "pagó después". */
  sinCorte: boolean;
  /** Deals del conjunto con una cita pasada sin resultado: aparte de los escalones, con su lista (353). */
  citaSinResultado: number;
}

export function medianaDe(valores: readonly number[]): number | null {
  if (valores.length === 0) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 === 1 ? ordenados[medio]! : (ordenados[medio - 1]! + ordenados[medio]!) / 2;
}

/** La distribución por escalón de un conjunto de deals, con su porcentaje y los días medianos. */
export function resumirEscalera(delConjunto: readonly DealEnLaEscalera[], corteDias: number | null): ResumenDeEscalera {
  const total = delConjunto.length;
  return {
    total,
    sinCorte: corteDias === null,
    citaSinResultado: delConjunto.filter((deal) => deal.citaSinResultado).length,
    lineas: ESCALONES.map((escalon) => {
      const delEscalon = delConjunto.filter((deal) => deal.escalon === escalon);
      const dias = delEscalon.flatMap((deal) => (deal.diasCitaAPago === null ? [] : [deal.diasCitaAPago]));
      return {
        escalon,
        deals: delEscalon.length,
        porcentaje: total === 0 ? null : (delEscalon.length / total) * 100,
        diasMedianos: escalon === "pago_rapido" || escalon === "pago_despues" ? medianaDe(dias) : null,
      };
    }),
  };
}

export interface GrupoDeEscalera {
  /** La clave de la dimensión: `users.id`/`historico:` del closer, la calidad o el id de la cohorte. */
  clave: string;
  etiqueta: string;
  resumen: ResumenDeEscalera;
}

/** La escalera abierta por una dimensión de la lista blanca (closer, calidad o cohorte). */
export function agruparEscalera(
  cargada: EscaleraCargada,
  dimension: DimensionDeEscalera,
  filtros: FiltrosDeEscalera = {},
): GrupoDeEscalera[] {
  const delConjunto = filtrarEscalera(cargada, { ...filtros, escalon: undefined });
  const grupos = new Map<string, { etiqueta: string; deals: DealEnLaEscalera[] }>();
  for (const deal of delConjunto) {
    // Por cohorte, un deal C3+C4 abre en las dos (el mismo deal que cuenta el filtro de cada una).
    const claves: (readonly [string, string])[] = dimension === "closer"
      ? [[deal.claveCloser, deal.closer ?? "Sin closer"]]
      : dimension === "calidad"
        ? [[deal.calidad, deal.calidad]]
        : deal.ciclosIds.length === 0 ? [["", "Sin cohorte"]] : deal.ciclosIds.map((ciclo) => [ciclo, ciclo] as const);
    for (const [clave, etiqueta] of claves) {
      const grupo = grupos.get(clave) ?? { etiqueta, deals: [] };
      grupo.deals.push(deal);
      grupos.set(clave, grupo);
    }
  }
  return [...grupos]
    .map(([clave, { etiqueta, deals: delGrupo }]) => ({ clave, etiqueta, resumen: resumirEscalera(delGrupo, cargada.corteDias) }))
    .sort((a, b) => b.resumen.total - a.resumen.total || a.etiqueta.localeCompare(b.etiqueta));
}
