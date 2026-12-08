import { sumaDeAbonos } from "@/lib/queries/saldo";
import {
  agendadaSql,
  canceladaSql,
  noAsistioSql,
  reagendadaSql,
  showSql,
} from "@/lib/deals/resultados-de-llamada";
import {
  closerDeAbono,
  fechaAnclaCall,
  filtroCaja,
  filtroCierres,
  filtroCortesias,
  filtroLeads,
  filtroLlamadas,
  citaNiCanceladaNiReagendada,
  citaPorVenir,
  citaVencidaSinResultado,
  idsDeVentasEn,
  llamadaOcurrio,
  ventasConDiaEn,
} from "@/lib/queries/metricas-filtros";
export { fechaAnclaCall, ventasConDiaEn } from "@/lib/queries/metricas-filtros";
import { and, between, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db as dbDeLaApp } from "@/lib/db";
import {
  abonos,
  calls,
  cohorts,
  dealLineas,
  deals,
  leads,
  programs,
  skus,
  users,
} from "@/lib/db/schema";
import { inicioClasesDelCicloSql, metaLeadsDiaDelProgramaSql } from "@/lib/cohortes/del-sku";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { diaHabilDe, diasHabilesEntre, esperadoLineal, metaDeHoy, metaLineal } from "@/lib/dias-habiles";
import { ventasDeLaCohorte, type VentaDeLaCohorte } from "@/lib/queries/ventas-de-la-cohorte";
import { claveCloserSql, claveDeCloserSql, claveHistorica, etiquetaDeCloserSql, parsearClaveCloser } from "@/lib/closers/identidad";
import { cohorteActiva, type Cohorte } from "@/lib/queries/cohortes";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { cicloDelDeal } from "@/lib/queries/deal-en-ciclo";
import { dineroDeVentas, type DineroDeVentas } from "@/lib/queries/dinero-de-ventas";
import type { SaldoDeLinea } from "@/lib/queries/saldo";
import { esLineaVendida } from "@/lib/deals/lineas";
import { grupoDeCitas, tasasDelAlcance, type TasasDelGrupo } from "@/lib/queries/tasas-del-grupo";
import { razonVacia, type RazonConCobertura } from "@/lib/cobertura";
import { citaMarcadaConfirmadaSql } from "@/lib/deals/confirmacion-de-cita";

/**
 * Consultas del dashboard (ticket 004). Todo lo que pide el reporte diario de Retia
 * dado un programa y un rango de fechas, listo para pintar (la UI es el ticket 005).
 *
 * La base entra por inyeccion (por defecto la de la app) para poder correr los tests
 * sobre PGlite sin Neon, igual que `lib/queries/programas.ts`.
 *
 * Reglas de dominio que gobiernan este archivo:
 *  - Caja recaudada = suma de `abonos.monto` por `abonos.fecha` (ADR 0013). NUNCA se
 *    deriva de las ventas ni al reves. Se agrupa por moneda: nunca se mezclan dos
 *    monedas en un solo numero (restriccion dura de AGENTS.md).
 *  - Toda consulta filtra por `programId`: nunca se suman programas distintos.
 *  - Las filas `origen = 'sheets'` y `origen = 'app'` se suman sin logica especial:
 *    no se filtra jamas por la columna `origen`.
 *
 * Anclaje de fechas: el rango es un par de dias de calendario en America/Bogota,
 * inclusive en ambos extremos, como strings 'YYYY-MM-DD'. Las columnas `date`
 * (`abonos.fecha`) se comparan directo con `between`.
 *
 * Notas de tipos en SQL:
 *  - Los conteos se castean a int (`count(*)::int`), como `lib/queries/fuentes.ts`.
 *  - Los montos se suman en `numeric` en Postgres (aritmetica decimal exacta) y se
 *    castean al borde (`::float8`) para salir como `number`, listos para
 *    `lib/format.ts`.
 */

export interface Rango {
  desde: string;
  hasta: string;
}

/** Una sola definicion de los conteos de llamadas que consumen el total y el comparativo. */
export function conteosDeLlamadas(ahora: Date) {
  return {
    agendas: sql<number>`count(*) filter (where ${citaNiCanceladaNiReagendada()})::int`,
    confirmadas: sql<number>`count(*) filter (where ${citaNiCanceladaNiReagendada()} and ${citaMarcadaConfirmadaSql()})::int`,
    canceladas: sql<number>`count(*) filter (where ${canceladaSql()})::int`,
    porVenir: sql<number>`count(*) filter (where ${citaNiCanceladaNiReagendada()} and ${agendadaSql()} and ${citaPorVenir(ahora)})::int`,
    sinResultado: sql<number>`count(*) filter (where ${citaNiCanceladaNiReagendada()} and ${citaVencidaSinResultado(ahora, "excluir")})::int`,
    show: sql<number>`count(*) filter (where ${showSql()})::int`,
    noShow: sql<number>`count(*) filter (where ${noAsistioSql()})::int`,
    otro: sql<number>`count(*) filter (where ${citaNiCanceladaNiReagendada()} and not (
      (${agendadaSql()} and ${citaPorVenir(ahora)})
      or coalesce(${citaVencidaSinResultado(ahora, "excluir")}, false)
      or (${showSql()} or ${noAsistioSql()})
    ))::int`,
    reagendadas: sql<number>`count(*) filter (where ${reagendadaSql()})::int`,
    llamadasConShow: sql<number>`count(*) filter (where ${llamadaOcurrio()})::int`,
  };
}

/**
 * A que pregunta responde una consulta del dashboard: un programa, y opcionalmente
 * un closer. Es UN concepto (el alcance de la pregunta), por eso va como objeto y
 * no como lista de argumentos posicionales.
 *
 * `claveCloser` ausente o `null` = todo el programa. Cuando trae un valor, la
 * consulta responde por ese closer solo (ticket 005). El closer se identifica por
 * `users.id` (ticket 167, Decision 7): la clave es un `users.id` uuid cuando el
 * closer tiene cuenta, o `historico:<texto normalizado>` para las filas viejas sin
 * FK (una llamada o un abono historico, un closer sin cuenta). El texto copiado
 * `closer_id` ya no filtra por si solo: solo casa las filas historicas sin FK
 * (ADR 0030, ticket 159). La forma de la clave vive en `lib/closers/identidad.ts`.
 *
 * Lo que el filtro NO hace es partir las metas: la meta de cupos y la de leads/dia
 * son de la cohorte (ADR 0022) y no existe reparto por closer en la base.
 */
export interface AlcanceDePrograma {
  programId: string;
  claveCloser?: string | null;
  nombreDeSku?: string | null;
  skuId?: string | null;
  /**
   * Recorte de pauta: solo hechos de deals del área (misma regla que `dealsDelArea`) o de esos ids
   * (un corte de Meta, `idsDeDealsDelCorte`).
   */
  soloDealsDe?: { area: string } | { ids: readonly string[] };
  /**
   * La cohorte del filtro del Hub (377): solo los hechos de los deals de esa cohorte. Ausente o `null`
   * = "Todas". Se filtra en SQL con la pertenencia por SKU (`dealEnCiclo`, ADR 0147), nunca en memoria.
   */
  cohorteId?: string | null;
  /**
   * Con `cohorteId`, solo los deals que ocupan un cupo de ese ciclo (`dealEnCiclo` con `soloCupo`): la lista de Llevamos
   * de «¿Vamos a llegar?» (525 fase 4b). Solo lo leen las ventas (`filtroCierres`, `ventasDelAlcance`); toda clave
   * memorizada de esas lecturas lo incluye.
   */
  soloCupo?: boolean;
}

export interface Alcance extends AlcanceDePrograma {
  rango: Rango;
}

/** Forma canónica del recorte de pauta para las claves de lecturas memorizadas. */
export function claveDeSoloDeals(soloDealsDe: AlcanceDePrograma["soloDealsDe"]): string | null {
  if (!soloDealsDe) return null;
  return "area" in soloDealsDe
    ? `area:${soloDealsDe.area}`
    : `ids:${JSON.stringify([...soloDealsDe.ids].sort())}`;
}

export interface CajaPorMoneda {
  moneda: string;
  total: number;
}

/**
 * La moneda en que el CRM recauda (los abonos solo entran en USD, decisión del 16-sep; `abonos.moneda`).
 * «Entró a caja» sin abonos es 0 en esta moneda, no «—» ni «sin datos» (ADR 0115 N5: una suma sin filas es 0).
 */
export const MONEDA_DE_CAJA = "USD";

/**
 * D-3: el ÚNICO sitio que decide el vacío de la caja. Sin filas, una de la moneda del programa con 0; con filas, las mismas.
 * Cada pantalla y el MCP leen esto; ninguna inventa su propio «—», «[]» o texto (lo vigila la regla de lint en `eslint.config.mjs`).
 */
export function cajaConMonedaDelPrograma(filas: readonly CajaPorMoneda[]): CajaPorMoneda[] {
  return filas.length === 0 ? [{ moneda: MONEDA_DE_CAJA, total: 0 }] : [...filas];
}

/**
 * `agendas`, `llamadasConShow` y `cierres` son CANTIDADES del periodo, cada una por su fecha. Las tres
 * tasas salen del grupo de citas del rango (ADR 0079, `tasas-del-grupo.ts`): nunca dividen dos
 * cantidades de grupos distintos.
 */
export interface EmbudoDelRango {
  agendas: number;
  /** De esas mismas citas (`agendas`), las que el closer marcó como confirmadas (421). */
  confirmadas: number;
  canceladas: number;
  estadosDeCitas: {
    porVenir: number;
    sinResultado: number;
    show: number;
    noShow: number;
    otro: number;
  };
  reagendadas: number;
  llamadasConShow: number;
  razonShow: RazonConCobertura;
  razonShowSinConfirmar: RazonConCobertura;
  cierres: number;
  razonCierre: RazonConCobertura;
  agendaAVenta: number | null;
  pendientesDeResultado: number;
  /** El grupo detrás de las tasas: deals con cita ocurrida, con show y con show vendidos hoy. */
  grupo: TasasDelGrupo;
  /** El rango termina hace menos de 30 días: las tasas todavía pueden subir. */
  madurando: boolean;
}

export interface VistaDeCohorte {  cohorteId: string;
  codigo: string;
  meta: number;
  /** Ventas de la cohorte completa hasta el día de la vista. La meta se mide contra este número. */
  vendidos: number;
  /**
   * Ventas de la cohorte hechas por el closer del alcance: su contribucion. `null`
   * cuando el alcance no trae closer. NO existe meta individual (ADR 0022).
   */
  vendidosDelCloser: number | null;
  faltan: number;
  /** null cuando la cohorte no tiene fechaInicioVentas declarada (ADR 0022): se dice, no se inventa. */
  ventana: {
    inicio: string;
    cierre: string;
    dia: number;
    total: number;
    habilesRestantes: number;
    metaDinamica: number;
    metaLineal: number;
    esperado: number;
    cumplimiento: number | null;
  } | null;
}

export interface LeadsDelRango {
  /**
   * `null` cuando el dashboard viene filtrado por closer. **No es "cero leads":
   * es "esta pregunta no tiene respuesta todavia"**, y por eso no es un numero.
   *
   * Un lead se atribuia a un closer por `leads.responsableCloserId`, que se fue con
   * el ADR 0035. Su reemplazo es `deals.owner_user_id` (ADR 0037), que existe desde
   * el ticket 037 pero no tiene una sola fila hasta que el sync de la etapa 3 cree
   * deals. Devolver el conteo del programa entero bajo el nombre de un closer seria
   * justo la familia de bug de la que este repo ya sangro tres veces: una cifra
   * creible, equivocada, que no lanza ningun error. La pantalla muestra un guion.
   *
   */
  leads: number | null;
  diasHabiles: number;
  metaLeadsDia: number | null;
  metaDelRango: number | null;
  cumplimiento: number | null;
}

/** Tasa que nunca divide por cero: `null` cuando el denominador es 0. */
export function tasa(numerador: number, denominador: number): number | null {
  return denominador === 0 ? null : numerador / denominador;
}

/**
 * Cuenta los deals cuya VENTA (`ventasConDiaEn`: su primera entrada a Ganado Pago Parcial o Ganado Pagado Completo)
 * cae en el rango. Cada venta cuenta en un solo periodo.
 *
 * La fecha de venta es la del movimiento de etapa, no la del abono ni la de la
 * llamada. El dueño sale de `deals.ownerUserId`, que es la identidad actual de la
 * oportunidad y no el texto histórico de una llamada.
 */
async function ventasDelRango(
  alcance: Alcance,
  db: Db,
): Promise<number> {
  const { programId, rango, claveCloser, cohorteId, nombreDeSku, skuId, soloCupo } = alcance;
  return unaVezPorSolicitud(db, claveDe("ventasDelRango", programId, rango.desde, rango.hasta,
    claveCloser ?? null, cohorteId ?? null, nombreDeSku ?? null, skuId ?? null, soloCupo ?? false), () => leerVentasDelRango(alcance, db));
}

async function leerVentasDelRango(
  alcance: Alcance,
  db: Db,
): Promise<number> {
  const condiciones = filtroCierres(alcance, db);
  const [fila] = await db
    .select({ ventas: sql<number>`count(distinct ${deals.id})::int` })
    .from(deals)
    .leftJoin(users, eq(users.id, deals.ownerUserId))
    .where(and(condiciones, vigente(deals)));
  return fila?.ventas ?? 0;
}

export async function contarCortesias(
  alcance: Alcance,
  db: Db = dbDeLaApp,
): Promise<number> {
  const { programId, rango, claveCloser, cohorteId, nombreDeSku, skuId } = alcance;
  return unaVezPorSolicitud(db, claveDe("contarCortesias", programId, rango.desde, rango.hasta,
    claveCloser ?? null, cohorteId ?? null, nombreDeSku ?? null, skuId ?? null), () => leerCortesias(alcance, db));
}

async function leerCortesias(
  alcance: Alcance,
  db: Db,
): Promise<number> {
  const [fila] = await db
    .select({ cortesias: sql<number>`count(distinct ${deals.id})::int` })
    .from(deals)
    .leftJoin(users, eq(users.id, deals.ownerUserId))
    .where(and(filtroCortesias(alcance, db), vigente(deals)));
  return fila?.cortesias ?? 0;
}

function ventasPorCloser(
  alcance: Omit<Alcance, "claveCloser">,
  db: Db,
): Promise<{ clave: string; closerId: string | null; cierres: number }[]> {
  const { programId, rango, cohorteId, nombreDeSku, skuId, soloCupo } = alcance;
  return unaVezPorSolicitud(db, claveDe("ventasPorCloser", programId, rango.desde, rango.hasta, cohorteId ?? null, nombreDeSku ?? null, skuId ?? null, soloCupo ?? false), () => db
    .select({
      clave: claveCloserSql(users.id, users.closerId),
      closerId: sql<string | null>`min(${etiquetaDeCloserSql()})`,
      cierres: sql<number>`count(distinct ${deals.id})::int`,
    })
    .from(deals)
    .leftJoin(users, eq(users.id, deals.ownerUserId))
    .where(
      and(
        filtroCierres(alcance, db),
        vigente(deals),
      ),
    )
    .groupBy(claveCloserSql(users.id, users.closerId)));
}

export interface VentaDelRangoConValor {
  dealId: string;
  claveCloser: string;
  /** La clave que usaría el filtro histórico del mismo dueño; null si su cuenta no tiene texto de closer. */
  claveCloserHistorica: string | null;
  cohortId: string | null;
  valorVendidoUsd: string | null;
}

/** Las ventas del rango con los valores necesarios para dinero derivado. */
export async function ventasDelRangoConValor(
  alcance: Alcance,
  db: Db = dbDeLaApp,
): Promise<VentaDelRangoConValor[]> {
  return unaVezPorSolicitud(db, claveDe("ventasDelRangoConValor", alcance.programId, alcance.rango.desde,
    alcance.rango.hasta, alcance.claveCloser ?? null, alcance.cohorteId ?? null,
    alcance.nombreDeSku ?? null, alcance.skuId ?? null, alcance.soloCupo ?? false), () => db
    .select({
      dealId: deals.id,
      claveCloser: claveCloserSql(users.id, users.closerId),
      claveCloserHistorica: sql<string | null>`case
        when ${users.id} is null or ${users.closerId} is not null
          then ${claveCloserSql(sql`null::uuid`, users.closerId)}
        else null
      end`,
      cohortId: deals.cohortId,
      valorVendidoUsd: deals.valorVendidoUsd,
    })
    .from(deals)
    .leftJoin(users, eq(users.id, deals.ownerUserId))
    .where(and(filtroCierres(alcance, db), vigente(deals))));
}

export interface LineaVendidaDelRango extends SaldoDeLinea {
  dia: string;
  etapa: (typeof deals.$inferSelect)["etapa"];
  /** Inicio de clases del ciclo del SKU de la línea: ordena "Ventas por cohorte". */
  cicloFechaInicioClases: string | null;
  closer: string | null;
  claveCloser: string;
  claveCloserHistorica: string | null;
}

export interface DesgloseDeSkuVendido {
  nombre: string;
  cantidad: number;
}

/**
 * Líneas vendidas cuyo propio día cae en el rango: primer abono vigente de la línea y, si no tiene,
 * día de la venta del deal. La lateral trae fecha y saldo de cada línea en la misma lectura SQL.
 */
export async function lineasVendidasDelRango(
  alcance: Alcance,
  db: Db = dbDeLaApp,
): Promise<LineaVendidaDelRango[]> {
  const lineas = await lineasVendidasSinCloserDelRango(alcance, db);
  const clave = parsearClaveCloser(alcance.claveCloser);
  if (clave === null) return lineas;
  if (clave.tipo === "usuario") return lineas.filter((linea) => linea.claveCloser === clave.userId);
  const historica = clave.clave === "" ? "historico:" : claveHistorica(clave.clave);
  return lineas.filter((linea) => linea.claveCloserHistorica === historica);
}

async function lineasVendidasSinCloserDelRango(
  alcance: Omit<Alcance, "claveCloser">,
  db: Db,
): Promise<LineaVendidaDelRango[]> {
  return unaVezPorSolicitud(db, claveDe("lineasVendidasDelRango", alcance.programId, alcance.rango.desde,
    alcance.rango.hasta, alcance.cohorteId ?? null, alcance.nombreDeSku ?? null, alcance.skuId ?? null), async () => {
    const ventas = ventasConDiaEn(db).as("ventas_de_las_lineas");
    const abonosDelDeal = db.select({
      dealId: abonos.dealId,
      cuantos: sql<number>`count(*)::int`.as("abonos_vigentes_del_deal"),
    }).from(abonos).where(vigente(abonos)).groupBy(abonos.dealId).as("abonos_del_deal");
    const abonosDeLinea = db.select({
      dia: sql<string | null>`min(${abonos.fecha})`.as("dia_de_la_linea"),
      abonado: sql<string>`coalesce(sum(${abonos.monto}) filter (where ${abonos.moneda} = 'USD'), 0)`.as("abonado_usd"),
      cuantos: sql<number>`count(*)::int`.as("abonos_vigentes_de_la_linea"),
      monedaDistinta: sql<boolean>`coalesce(bool_or(${abonos.moneda} <> 'USD'), false)`.as("moneda_distinta"),
    }).from(abonos).where(and(eq(abonos.lineaId, dealLineas.id), vigente(abonos))).as("abonos_de_la_linea");
    const dia = sql<string>`coalesce(${abonosDeLinea.dia}, ${ventas.dia})`;
    const filas = await db.select({
      lineaId: dealLineas.id, dealId: dealLineas.dealId, skuId: skus.id, skuSlug: skus.slug,
      skuNombre: skus.nombre, skuCodigo: skus.codigo, cicloId: cohorts.id, cicloCodigo: cohorts.codigo,
      // El inicio de clases del ciclo sale de sus SKUs (ADR 0151).
      cicloFechaInicioClases: inicioClasesDelCicloSql(cohorts.id),
      precioListaUsd: dealLineas.precioListaUsd, precio: dealLineas.valorVendidoUsd,
      comisionPorcentaje: dealLineas.comisionPorcentaje, etapa: deals.etapa, cortesia: deals.cortesia,
      cuentaComoCupo: skus.cuentaComoCupo, dia,
      abonado: abonosDeLinea.abonado, abonosVigentes: abonosDeLinea.cuantos,
      abonosVigentesDelDeal: abonosDelDeal.cuantos, monedaDistinta: abonosDeLinea.monedaDistinta,
      closer: etiquetaDeCloserSql(),
      claveCloser: claveCloserSql(users.id, users.closerId),
      claveCloserHistorica: sql<string | null>`case
        when ${users.id} is null or ${users.closerId} is not null
          then ${claveCloserSql(sql`null::uuid`, users.closerId)}
        else null
      end`,
    }).from(dealLineas)
      .innerJoin(deals, and(eq(deals.id, dealLineas.dealId), vigente(deals)))
      .innerJoin(ventas, and(eq(ventas.dealId, deals.id), incluyendoAnulados(ventas)))
      .leftJoin(users, eq(users.id, deals.ownerUserId))
      .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
      .innerJoin(cohorts, and(eq(cohorts.id, skus.cohortId), eq(cohorts.programId, skus.programId)))
      .leftJoin(abonosDelDeal, and(eq(abonosDelDeal.dealId, deals.id), incluyendoAnulados(abonosDelDeal)))
      .leftJoinLateral(abonosDeLinea, sql`true`)
      .where(and(
        eq(dealLineas.programId, alcance.programId), vigente(dealLineas),
        between(dia, alcance.rango.desde, alcance.rango.hasta),
        // 512: la cohorte acota la línea por su propio ciclo, no por la cohorte del deal.
        alcance.cohorteId ? eq(cohorts.id, alcance.cohorteId) : undefined,
        alcance.nombreDeSku ? eq(skus.slug, alcance.nombreDeSku) : undefined,
        alcance.skuId ? eq(skus.id, alcance.skuId) : undefined,
      ));
    return filas.flatMap((fila): LineaVendidaDelRango[] => {
      const abonosVigentes = Number(fila.abonosVigentes ?? 0);
      const vendida = esLineaVendida({
        etapa: fila.etapa, cortesia: fila.cortesia, cuentaComoCupo: fila.cuentaComoCupo,
        abonosVigentes, abonosVigentesDelDeal: Number(fila.abonosVigentesDelDeal ?? 0),
      });
      if (!vendida) return [];
      const abonado = fila.monedaDistinta ? 0 : Number(fila.abonado ?? 0);
      const precio = Number(fila.precio);
      return [{
        lineaId: fila.lineaId, dealId: fila.dealId, skuId: fila.skuId, skuSlug: fila.skuSlug,
        skuNombre: fila.skuNombre, skuCodigo: fila.skuCodigo, cicloId: fila.cicloId,
        cicloCodigo: fila.cicloCodigo, precioListaUsd: Number(fila.precioListaUsd), precio,
        comisionPorcentaje: fila.comisionPorcentaje, moneda: "USD", abonado, abonosVigentes,
        saldo: fila.monedaDistinta ? null : Math.round((precio - abonado) * 100) / 100,
        sinSaldoPorque: fila.monedaDistinta ? "moneda_distinta" : null, vendida, dia: fila.dia,
        etapa: fila.etapa, cicloFechaInicioClases: fila.cicloFechaInicioClases,
        closer: fila.closer, claveCloser: fila.claveCloser,
        claveCloserHistorica: fila.claveCloserHistorica,
      }];
    });
  });
}

export function desgloseDeSkusVendidos(
  lineas: readonly Pick<LineaVendidaDelRango, "skuNombre">[],
): DesgloseDeSkuVendido[] {
  const porSku = new Map<string, number>();
  for (const linea of lineas) porSku.set(linea.skuNombre, (porSku.get(linea.skuNombre) ?? 0) + 1);
  return [...porSku].map(([nombre, cantidad]) => ({ nombre, cantidad }))
    .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre));
}

export interface DineroYSkusDelRango {
  dinero: DineroDeVentas;
  desgloseSkus: DesgloseDeSkuVendido[];
}

export async function dineroYSkusDelRango(
  alcance: Alcance,
  db: Db = dbDeLaApp,
): Promise<DineroYSkusDelRango> {
  const lineas = await lineasVendidasDelRango(alcance, db);
  return {
    dinero: await dineroDeVentas(
      db, lineas.map((linea) => linea.dealId), lineas, { elConjuntoSonLasLineas: true },
    ),
    desgloseSkus: desgloseDeSkusVendidos(lineas),
  };
}

/**
 * Vendido, Recaudado y Por cobrar del rango (369): las tres sobre el MISMO conjunto de líneas vendidas,
 * elegido por el día de cada línea y por la cohorte y el closer de su deal. Lo recaudado es a hoy.
 */
export async function dineroDelRango(alcance: Alcance, db: Db = dbDeLaApp): Promise<DineroDeVentas> {
  return (await dineroYSkusDelRango(alcance, db)).dinero;
}

export interface VentasDeCohorte {
  cohorteId: string | null;
  codigo: string | null;
  ventas: number;
  contratadoUsd: number;
  /** Las tres cifras de las líneas de esa cohorte cuyo día propio cae en el rango. */
  dinero: DineroDeVentas;
}

/**
 * Ventas y líneas del rango por cohorte, incluidas las que aún no iniciaron clases. Cada fila es la cifra del Hub
 * filtrado por esa cohorte (525 fase 1): la venta cuenta en cada ciclo al que pertenece su deal (`cicloDelDeal`, la
 * misma regla de `dealEnCiclo`) y el dinero suma solo las líneas del SKU de ese ciclo. Un deal C3+C4 sale en las dos
 * filas, así que las filas pueden sumar más ventas que el total; el dinero no se repite (cada línea es de un ciclo).
 */
export function ventasPorCohorte(alcance: Alcance, db: Db = dbDeLaApp): Promise<VentasDeCohorte[]> {
  return unaVezPorSolicitud(db, claveDe("ventasPorCohorte", alcance.programId, alcance.rango.desde, alcance.rango.hasta,
    alcance.claveCloser ?? null, alcance.cohorteId ?? null, alcance.nombreDeSku ?? null, alcance.skuId ?? null, alcance.soloCupo ?? false), () => leerVentasPorCohorte(alcance, db));
}

async function leerVentasPorCohorte(alcance: Alcance, db: Db): Promise<VentasDeCohorte[]> {
  const ciclo = alias(cohorts, "ciclo_de_la_venta");
  const [ventas, lineas] = await Promise.all([
    db.select({
      dealId: deals.id,
      cohorteId: ciclo.id,
      codigo: ciclo.codigo,
      // El inicio de clases del ciclo sale de sus SKUs (ADR 0151).
      fechaInicioClases: inicioClasesDelCicloSql(ciclo.id),
    })
      .from(deals)
      .leftJoin(users, eq(users.id, deals.ownerUserId))
      // Con una cohorte elegida solo su fila: la venta sigue contando, pero sus otros ciclos no se abren aquí.
      .leftJoin(ciclo, and(
        eq(ciclo.programId, deals.programId),
        cicloDelDeal(db, ciclo.id),
        alcance.cohorteId ? eq(ciclo.id, alcance.cohorteId) : undefined,
      ))
      .where(and(filtroCierres(alcance, db), vigente(deals))),
    lineasVendidasDelRango(alcance, db),
  ]);

  interface GrupoDeCohorte {
    cohorteId: string | null;
    codigo: string | null;
    fechaInicioClases: string | null;
    ventas: typeof ventas;
    lineas: LineaVendidaDelRango[];
  }
  const grupos = new Map<string, GrupoDeCohorte>();
  for (const venta of ventas) {
    const clave = venta.cohorteId ?? "\u0000sin-cohorte";
    const grupo = grupos.get(clave) ?? {
      cohorteId: venta.cohorteId, codigo: venta.codigo,
      fechaInicioClases: venta.fechaInicioClases, ventas: [], lineas: [],
    };
    grupo.ventas.push(venta);
    grupos.set(clave, grupo);
  }
  // Un hecho por línea toma el ciclo del SKU de SU línea, no la cohorte del deal.
  for (const linea of lineas) {
    const clave = linea.cicloId;
    const grupo = grupos.get(clave) ?? {
      cohorteId: linea.cicloId, codigo: linea.cicloCodigo,
      fechaInicioClases: linea.cicloFechaInicioClases, ventas: [], lineas: [],
    };
    grupo.lineas.push(linea);
    grupos.set(clave, grupo);
  }

  const ordenados = [...grupos.values()].sort((a, b) => {
    if (a.fechaInicioClases === null) return b.fechaInicioClases === null ? 0 : 1;
    if (b.fechaInicioClases === null) return -1;
    return a.fechaInicioClases.localeCompare(b.fechaInicioClases);
  });
  return Promise.all(ordenados.map(async (grupo) => {
    const dinero = await dineroDeVentas(
      db, grupo.lineas.map((linea) => linea.dealId), grupo.lineas, { elConjuntoSonLasLineas: true },
    );
    return {
      cohorteId: grupo.cohorteId,
      codigo: grupo.codigo,
      ventas: grupo.ventas.length,
      contratadoUsd: dinero.vendido,
      dinero,
    };
  }));
}

/**
 * Citas pasadas pendientes (la bandera del Hub). Mismo criterio que el Inbox (353): excluye negocios cerrados; a
 * diferencia del Inbox, SÍ sigue el periodo (`filtroLlamadas`). Con un rango que cubra todo, dan la misma cifra.
 */
export async function sinResultadoDelRango(
  alcance: Alcance,
  ahora: Date,
  db: Db = dbDeLaApp,
): Promise<number> {
  const [fila] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(calls)
    .innerJoin(deals, and(eq(deals.id, calls.dealId), eq(deals.programId, calls.programId), vigente(deals)))
    .where(and(
      filtroLlamadas(alcance, db),
      citaVencidaSinResultado(ahora, "excluir"),
      vigente(calls),
      vigente(deals),
    ));
  return fila?.total ?? 0;
}

/**
 * Caja recaudada del rango, agrupada por moneda (ADR 0013). Suma `abonos.monto`
 * por `abonos.fecha` entre `desde` y `hasta`, inclusive. Nunca convierte moneda:
 * devuelve una fila por moneda presente en el rango, y sin abonos una sola de la moneda del
 * programa con 0 (D-3, `cajaConMonedaDelPrograma`).
 */
export async function cajaRecaudada(
  alcance: Alcance,
  db: Db = dbDeLaApp,
): Promise<CajaPorMoneda[]> {
  const { programId, rango, claveCloser, cohorteId, nombreDeSku, skuId } = alcance;
  return unaVezPorSolicitud(db, claveDe("cajaRecaudada", programId, rango.desde, rango.hasta,
    claveCloser ?? null, cohorteId ?? null, nombreDeSku ?? null, skuId ?? null), () => db
    .select({
      moneda: abonos.moneda,
      total: sql<number>`${sumaDeAbonos()}::float8`,
    })
    .from(abonos)
    .where(and(filtroCaja(alcance, db), vigente(abonos)))
    .groupBy(abonos.moneda)
    .then(cajaConMonedaDelPrograma));
}

export interface CajaPorOrigen {
  moneda: string;
  total: number;
  deVentasDelPeriodo: number;
  completanVentasAnteriores: number;
}

/** La caja del periodo partida por el origen de cada abono, con el mismo universo de `cajaRecaudada`. */
export async function cajaPorOrigen(
  alcance: Alcance,
  db: Db = dbDeLaApp,
): Promise<CajaPorOrigen[]> {
  const { programId, rango, claveCloser, cohorteId, nombreDeSku, skuId } = alcance;
  const origen = sql<"de_ventas_del_periodo" | "completan_ventas_anteriores">`case
    when ${inArray(abonos.dealId, idsDeVentasEn(db, rango))} then 'de_ventas_del_periodo'
    else 'completan_ventas_anteriores'
  end`;
  return unaVezPorSolicitud(db, claveDe("cajaPorOrigen", programId, rango.desde, rango.hasta,
    claveCloser ?? null, cohorteId ?? null, nombreDeSku ?? null, skuId ?? null), () => db
    .select({
      moneda: abonos.moneda,
      origen,
      total: sql<number>`${sumaDeAbonos()}::float8`,
    })
    .from(abonos)
    .where(and(filtroCaja(alcance, db), vigente(abonos)))
    // Por posición: el CASE repetido llevaría parámetros con otra numeración y Postgres no lo reconocería como el mismo.
    .groupBy(sql`1`, sql`2`)
    .then((filas) => {
      const redondear = (valor: number) => Math.round(valor * 100) / 100;
      const porMoneda = new Map<string, Omit<CajaPorOrigen, "total">>();
      for (const fila of filas) {
        const actual = porMoneda.get(fila.moneda) ?? {
          moneda: fila.moneda,
          deVentasDelPeriodo: 0,
          completanVentasAnteriores: 0,
        };
        const total = redondear(fila.total);
        if (fila.origen === "de_ventas_del_periodo") actual.deVentasDelPeriodo = total;
        else actual.completanVentasAnteriores = total;
        porMoneda.set(fila.moneda, actual);
      }
      if (porMoneda.size === 0) {
        return [{
          moneda: MONEDA_DE_CAJA,
          total: 0,
          deVentasDelPeriodo: 0,
          completanVentasAnteriores: 0,
        }];
      }
      return [...porMoneda.values()]
        .map((fila) => ({
          ...fila,
          total: redondear(fila.deVentasDelPeriodo + fila.completanVentasAnteriores),
        }))
        .sort((a, b) => a.moneda.localeCompare(b.moneda));
    }));
}

/**
 * Embudo de llamadas del rango: `agendas`, `llamadasConShow` y `cierres` salen de
 * `calls` ancladas en `coalesce(fechaAgenda, fechaLlamada)`.
 *
 * Una venta es un deal cuya primera entrada a Ganado Pago Parcial o Ganado Pagado
 * Completo cae en el rango. Contar deals a secas inflaría la cifra sin lanzar error.
 *
 * Las tasas NO salen de esas cantidades: salen del grupo de citas (ADR 0079). Con closer,
 * son las de su parte del grupo, la misma que muestra su fila del comparativo.
 */
export function embudoDelRango(
  alcance: Alcance,
  db: Db = dbDeLaApp,
  ahora: Date = new Date(),
): Promise<EmbudoDelRango> {
  const { programId, rango, claveCloser, cohorteId, nombreDeSku, skuId, soloCupo } = alcance;
  return unaVezPorSolicitud(db, claveDe("embudoDelRango", programId, rango.desde, rango.hasta,
    claveCloser ?? null, cohorteId ?? null, nombreDeSku ?? null, skuId ?? null, soloCupo ?? false,
    claveDeSoloDeals(alcance.soloDealsDe), ahora), () => leerEmbudoDelRango(alcance, db, ahora));
}

async function leerEmbudoDelRango(
  alcance: Alcance,
  db: Db,
  ahora: Date,
): Promise<EmbudoDelRango> {
  const { claveCloser } = alcance;
  const [llamadas] = await db
    .select({
      ...conteosDeLlamadas(ahora),
    })
    .from(calls)
    .leftJoin(deals, and(eq(deals.id, calls.dealId), eq(deals.programId, calls.programId), vigente(deals)))
    .where(
      and(
        filtroLlamadas(alcance, db),
        vigente(calls),
      ),
    );

  const agendas = llamadas?.agendas ?? 0;
  const confirmadas = llamadas?.confirmadas ?? 0;
  const canceladas = llamadas?.canceladas ?? 0;
  const reagendadas = llamadas?.reagendadas ?? 0;
  const llamadasConShow = llamadas?.llamadasConShow ?? 0;
  const [cierres, grupo] = await Promise.all([
    ventasDelRango(alcance, db),
    grupoDeCitas(db, { ...alcance, ahora }),
  ]);
  const tasas = tasasDelAlcance(grupo, claveCloser);

  return {
    agendas,
    confirmadas,
    canceladas,
    estadosDeCitas: {
      porVenir: llamadas?.porVenir ?? 0,
      sinResultado: llamadas?.sinResultado ?? 0,
      show: llamadas?.show ?? 0,
      noShow: llamadas?.noShow ?? 0,
      otro: llamadas?.otro ?? 0,
    },
    reagendadas,
    llamadasConShow,
    razonShow: tasas.razonShow,
    razonShowSinConfirmar: tasas.razonShowSinConfirmar,
    cierres,
    razonCierre: tasas.razonCierre,
    agendaAVenta: tasas.agendaAVenta,
    pendientesDeResultado: tasas.pendientes,
    grupo: tasas,
    madurando: grupo.madurando,
  };
}

/** Una opcion del selector de closer: el `users.id` (valor) y su etiqueta visible. */
export interface OpcionDeCloser {
  id: string;
  label: string;
}

/**
 * Los closers CON CUENTA que tuvieron actividad en el rango (ticket 167, Decision 5):
 * dueno de un deal del programa, o quien registro una llamada o un abono por su FK.
 * Son las opciones del selector del dashboard, cuyo valor es el `users.id`. Los
 * closers solo historicos (texto sin cuenta) NO se ofrecen aqui: el comparativo los
 * sigue mostrando como filas, pero el filtro por URL es por id.
 */
export function closersConCuenta(
  alcance: Omit<Alcance, "claveCloser">,
  db: Db = dbDeLaApp,
): Promise<OpcionDeCloser[]> {
  return unaVezPorSolicitud(db, claveDe("closersConCuenta", alcance.programId, alcance.rango.desde, alcance.rango.hasta),
    () => leerClosersConCuenta(alcance, db));
}

async function leerClosersConCuenta(
  { programId, rango }: Omit<Alcance, "claveCloser">,
  db: Db,
): Promise<OpcionDeCloser[]> {
  const owners = db
    .select({ userId: deals.ownerUserId })
    .from(deals)
    .where(and(eq(deals.programId, programId), vigente(deals)));
  const deCalls = db
    .select({ userId: calls.closerUserId })
    .from(calls)
    .where(and(eq(calls.programId, programId), between(fechaAnclaCall(), rango.desde, rango.hasta), vigente(calls)));
  const deAbonos = db
    .select({ userId: abonos.registradoPorUserId })
    .from(abonos)
    .where(and(eq(abonos.programId, programId), between(abonos.fecha, rango.desde, rango.hasta), vigente(abonos)));

  const filas = await db
    .select({
      id: users.id,
      label: sql<string>`${etiquetaDeCloserSql()}`,
    })
    .from(users)
    .where(or(inArray(users.id, owners), inArray(users.id, deCalls), inArray(users.id, deAbonos)));

  return filas.sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * El mismo embudo del rango pero desglosado por closer, mas la caja de cada uno.
 *
 * Las tres fuentes devuelven la misma clave de identidad: `users.id` para cuentas y
 * `historico:<texto>` para filas viejas. Un closer que solo tiene abonos igual aparece.
 *
 * Es el comparativo entre closers, y por eso su alcance NO admite `closerId`: filtrarlo
 * lo dejaría en una fila y rompería el comparativo (ADR 0023). El tipo lo impide.
 */
export function embudoPorCloser(
  alcance: Omit<Alcance, "claveCloser">,
  db: Db = dbDeLaApp,
  ahora: Date = new Date(),
): Promise<(EmbudoDelRango & { clave: string; closerId: string | null; caja: CajaPorMoneda[] })[]> {
  const { programId, rango, cohorteId, nombreDeSku, skuId, soloCupo } = alcance;
  return unaVezPorSolicitud(db, claveDe("embudoPorCloser", programId, rango.desde, rango.hasta,
    cohorteId ?? null, nombreDeSku ?? null, skuId ?? null, soloCupo ?? false, ahora), () => leerEmbudoPorCloser(alcance, db, ahora));
}

/** La caja del rango por closer y moneda: no depende del instante, así que el Hub la lee una vez por solicitud. */
function cajaPorCloser(
  alcance: Omit<Alcance, "claveCloser">,
  db: Db,
): Promise<{ clave: string; closerId: string | null; moneda: string; total: number }[]> {
  const { programId, rango, cohorteId, nombreDeSku, skuId } = alcance;
  return unaVezPorSolicitud(db, claveDe("cajaPorCloser", programId, rango.desde, rango.hasta, cohorteId ?? null, nombreDeSku ?? null, skuId ?? null), () =>
    db
      .select({
        clave: claveCloserSql(users.id, abonos.closerId),
        closerId: sql<string | null>`min(${closerDeAbono()})`,
        moneda: abonos.moneda,
        total: sql<number>`${sumaDeAbonos()}::float8`,
      })
      .from(abonos)
      .leftJoin(
        users,
        or(
          eq(users.id, abonos.registradoPorUserId),
          and(
            isNull(abonos.registradoPorUserId),
            eq(claveDeCloserSql(users.closerId), claveDeCloserSql(abonos.closerId)),
          ),
        ),
      )
      .where(
        and(
          filtroCaja(alcance, db),
          vigente(abonos),
        ),
      )
      .groupBy(claveCloserSql(users.id, abonos.closerId), abonos.moneda));
}

async function leerEmbudoPorCloser(
  alcance: Omit<Alcance, "claveCloser">,
  db: Db,
  ahora: Date,
): Promise<(EmbudoDelRango & { clave: string; closerId: string | null; caja: CajaPorMoneda[] })[]> {
  const [llamadasPorCloser, abonosPorCloser, cierresPorCloser, grupo] = await Promise.all([
    db
      .select({
        clave: claveCloserSql(users.id),
        closerId: sql<string | null>`min(${etiquetaDeCloserSql()})`,
        ...conteosDeLlamadas(ahora),
      })
      .from(calls)
      .leftJoin(deals, and(eq(deals.id, calls.dealId), eq(deals.programId, calls.programId), vigente(deals)))
      .leftJoin(users, eq(users.id, calls.closerUserId))
      .where(
        and(
          filtroLlamadas(alcance, db),
          vigente(calls),
        ),
      )
      .groupBy(claveCloserSql(users.id)),
    cajaPorCloser(alcance, db),
    ventasPorCloser(alcance, db),
    grupoDeCitas(db, { ...alcance, ahora }),
  ]);

  const porClave = new Map<
    string,
    EmbudoDelRango & { clave: string; closerId: string | null; caja: CajaPorMoneda[] }
  >();

  const asegurar = (clave: string, closerId: string | null) => {
    let fila = porClave.get(clave);
    if (!fila) {
      fila = {
        clave,
        closerId,
        agendas: 0,
        confirmadas: 0,
        canceladas: 0,
        estadosDeCitas: { porVenir: 0, sinResultado: 0, show: 0, noShow: 0, otro: 0 },
        reagendadas: 0,
        llamadasConShow: 0,
        razonShow: razonVacia("Sin citas en el periodo"),
        razonShowSinConfirmar: razonVacia("Sin citas sin confirmar en el periodo"),
        cierres: 0,
        razonCierre: razonVacia("Sin shows en el periodo"),
        agendaAVenta: null,
        pendientesDeResultado: 0,
        grupo: tasasDelAlcance(grupo, clave),
        madurando: grupo.madurando,
        caja: [],
      };
      porClave.set(clave, fila);
    }
    return fila;
  };

  for (const l of llamadasPorCloser) {
    const fila = asegurar(l.clave, l.closerId);
    fila.agendas = l.agendas;
    fila.confirmadas = l.confirmadas;
    fila.canceladas = l.canceladas;
    fila.reagendadas = l.reagendadas;
    fila.llamadasConShow = l.llamadasConShow;
  }
  for (const c of cierresPorCloser) {
    asegurar(c.clave, c.closerId).cierres = c.cierres;
  }
  for (const a of abonosPorCloser) {
    asegurar(a.clave, a.closerId).caja.push({ moneda: a.moneda, total: a.total });
  }

  // Un closer con grupo y sin otra actividad del periodo igual tiene fila: su tasa existe.
  for (const [clave, tasas] of grupo.porCloser) asegurar(clave, tasas.closer);
  for (const fila of porClave.values()) fila.caja = cajaConMonedaDelPrograma(fila.caja);

  // Las tasas salen del grupo de citas (ADR 0079): cada deal cuenta en un solo closer.
  for (const fila of porClave.values()) {
    fila.grupo = tasasDelAlcance(grupo, fila.clave);
    fila.razonShow = fila.grupo.razonShow;
    fila.razonShowSinConfirmar = fila.grupo.razonShowSinConfirmar;
    fila.razonCierre = fila.grupo.razonCierre;
    fila.agendaAVenta = fila.grupo.agendaAVenta;
    fila.pendientesDeResultado = fila.grupo.pendientes;
  }

  return [...porClave.values()];
}

/**
 * Vista de la cohorte activa de un programa a fecha `hoy` ('YYYY-MM-DD', Bogota), o
 * `null` si el programa no tiene cohorte activa.
 *
 * `vendidos` es el conteo de deals VENDIDOS de TODA la cohorte hasta `hoy`, no del rango. Los dias
 * habiles de la ventana salen SIEMPRE de `fechaInicioVentas` y `fechaCierreVentas`
 * (ADR 0022), inclusive en ambos extremos, nunca de un calculo. Si la cohorte no
 * tiene `fechaInicioVentas` (cohortes cerradas viejas), `ventana` es `null`: no se
 * inventa ningun dia habil.
 */
export async function vistaDeCohorteActiva(
  { programId, claveCloser }: AlcanceDePrograma,
  hoy: string,
  db: Db = dbDeLaApp,
): Promise<VistaDeCohorte | null> {
  const cohorte = await cohorteActiva(programId, db, hoy);
  if (!cohorte) return null;

  // `vendidos` es SIEMPRE el de la cohorte completa: toda la matematica de meta
  // (dinamica, lineal, esperado, cumplimiento) se mide contra la cohorte, nunca
  // contra un closer. Lo del closer va aparte, como contribucion.
  // Una sola definicion de venta y de cohorte (352): `ventasDeLaCohorte`, sin limite inferior (DA-2).
  const ventasDeLaCohorteHoy = await ventasDeLaCohorte(db, cohorte.id, hoy);
  const ventasDelCloser = claveCloser == null ? null : await ventasDeLaCohorte(db, cohorte.id, hoy, claveCloser);
  return armarVistaDeCohorte(cohorte, hoy, ventasDeLaCohorteHoy, ventasDelCloser);
}

/**
 * El armado puro de `vistaDeCohorteActiva` sobre la cohorte y sus ventas ya leidas: la vista de varios programas
 * (438) lo llama con sus lecturas por conjunto. `ventasDelCloser` es `null` cuando el alcance no trae closer.
 */
export function armarVistaDeCohorte(
  cohorte: Cohorte,
  hoy: string,
  ventasDeLaCohorteHoy: VentaDeLaCohorte[],
  ventasDelCloser: VentaDeLaCohorte[] | null,
): VistaDeCohorte {
  const meta = cohorte.metaCupos;
  const vendidos = ventasDeLaCohorteHoy.length;
  const vendidosDelCloser = ventasDelCloser === null ? null : ventasDelCloser.length;
  const vendidosAntesDeHoy = ventasDeLaCohorteHoy.filter((venta) => venta.dia < hoy).length;
  const faltan = Math.max(meta - vendidos, 0);

  const base: VistaDeCohorte = {
    cohorteId: cohorte.id,
    codigo: cohorte.codigo,
    meta,
    vendidos,
    vendidosDelCloser,
    faltan,
    ventana: null,
  };

  if (!cohorte.fechaInicioVentas || !cohorte.fechaCierreVentas) return base;

  const inicio = cohorte.fechaInicioVentas;
  const cierre = cohorte.fechaCierreVentas;
  const { dia, total } = diaHabilDe(hoy, inicio, cierre);
  // Si hoy ya paso el cierre, `diasHabilesEntre(hoy, cierre)` da 0 por definicion.
  const habilesRestantes = diasHabilesEntre(hoy, cierre);
  // Meta de APERTURA del dia (DA-5): no descuenta lo vendido hoy, asi el cumplimiento del dia tiene tope.
  const metaDin = metaDeHoy({ meta, vendidosAntesDeHoy, hoy, cierre });
  const metaLin = metaLineal({ meta, diasHabilesTotales: total });
  const esperado = esperadoLineal({ meta, inicio, cierre, hasta: hoy });

  return {
    ...base,
    ventana: {
      inicio,
      cierre,
      dia,
      total,
      habilesRestantes,
      metaDinamica: metaDin,
      metaLineal: metaLin,
      esperado,
      cumplimiento: esperado === 0 ? null : vendidos / esperado,
    },
  };
}

/**
 * Leads del rango contra la meta de leads por dia habil del programa.
 *
 * `leads` cuenta SOLO personas con `entrada = 'formulario'` (decision de Mani,
 * ADR 0021): las creadas a mano en el CRM (`entrada = 'crm'`) no son leads del
 * formulario y no cuentan contra `metaLeadsDia`. Se anclan por
 * `leads.fechaPrimeraAplicacion`, que es `timestamp with time zone`: se convierte a
 * fecha de calendario en Bogota antes de comparar, como el embudo de llamadas.
 *
 * `metaLeadsDia` es la del programa (ADR 0151 punto 5), para todo periodo: ya no depende
 * de que haya una cohorte activa. `metaDelRango = metaLeadsDia * diasHabiles`, y
 * `cumplimiento` nunca divide por cero (null si la meta es 0).
 */
export async function leadsDelRango(
  alcance: Alcance,
  db: Db = dbDeLaApp,
): Promise<LeadsDelRango> {
  const { programId, rango, claveCloser, cohorteId, nombreDeSku, skuId } = alcance;
  return unaVezPorSolicitud(db, claveDe("leadsDelRango", programId, rango.desde, rango.hasta,
    claveCloser ?? null, cohorteId ?? null, nombreDeSku ?? null, skuId ?? null), () => leerLeadsDelRango(alcance, db));
}

async function leerLeadsDelRango(
  alcance: Alcance,
  db: Db,
): Promise<LeadsDelRango> {
  const { programId, rango, claveCloser } = alcance;
  // La meta de leads por dia es la del programa (ADR 0151 punto 5): una sola, para todo periodo. Viaja en la misma
  // lectura que el conteo (una subconsulta escalar), asi que no suma consultas.
  const meta = metaLeadsDiaDelProgramaSql(programId);
  // Filtrado por closer no hay a que preguntarle: la atribucion vivia en
  // `responsableCloserId` y se fue con el ADR 0035. Ver la nota de `LeadsDelRango`.
  const [fila] = claveCloser
    ? await db.select({ n: sql<number | null>`null::int`, meta }).from(programs).where(eq(programs.id, programId))
    : await db
        .select({ n: sql<number>`count(*)::int`, meta })
        .from(leads)
        .where(
          filtroLeads(alcance, db),
        );
  const conteoLeads = claveCloser ? null : (fila?.n ?? 0);

  const diasHabiles = diasHabilesEntre(rango.desde, rango.hasta);

  const metaLeadsDia = fila?.meta ?? null;
  const metaDelRango = metaLeadsDia === null ? null : metaLeadsDia * diasHabiles;
  const cumplimiento =
    conteoLeads === null || metaDelRango === null || metaDelRango === 0
      ? null
      : conteoLeads / metaDelRango;

  return { leads: conteoLeads, diasHabiles, metaLeadsDia, metaDelRango, cumplimiento };
}
