import { and, asc, between, eq, lte, sql, type SQLWrapper } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import { abonos, dealLineas, deals, leads, skus, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { diaDeCalendario } from "@/lib/dias-habiles";
import { diaEnBogota } from "@/lib/queries/hechos/fechas";
import { porClaveDeDeal, ventasConDiaEn } from "@/lib/queries/metricas-filtros";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { dealEnCiclo, type FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";
import { skusConCupoDelCiclo } from "@/lib/cohortes/del-sku";

/** Sin límite inferior a propósito: lo vendido antes de `fecha_inicio_ventas` cuenta (DA-2). */
const DESDE_SIEMPRE = "2000-01-01";

/** Una venta (un deal) con el día (Bogotá) en que se vendió. */
export interface VentaConDia {
  dealId: string;
  dia: string;
}

/** Un cupo vendido: la línea que lo ocupa, su deal, el ciclo de su SKU y el día de la línea (`diaDeLaLinea`). */
export interface CupoVendido extends VentaConDia {
  lineaId: string;
  cicloId: string;
}

/**
 * El día de una línea vendida (ADR 0159): su propio abono vigente más antiguo. Sin abono propio, el último entre el día
 * de la venta del deal y el día en que se asignó la línea: un puesto agregado en diciembre a una venta de octubre no
 * reescribe octubre. La consulta que la usa tiene `deal_lineas` unida.
 */
export function diaDeLaLinea(primerAbonoDeLaLinea: SQLWrapper, diaDeLaVenta: SQLWrapper) {
  return sql<string>`coalesce(${primerAbonoDeLaLinea}, greatest(${diaDeLaVenta}, ${diaEnBogota(dealLineas.asignadaEn)}))`;
}

/**
 * La ÚNICA relación de cupos vendidos (ADR 0159): una fila por línea vigente de un SKU que cuenta como cupo, en un deal
 * que es venta (`ventasConDiaEn`). Cinco puestos en un deal son cinco filas. Toda línea de cupo de una venta es vendida
 * según `esLineaVendida`, por eso no se miran los abonos del deal. El ciclo es el del SKU, así que cada cupo es de una
 * sola cohorte y el total del mes es la suma de sus cohortes.
 */
function cuposVendidosEn(db: Db) {
  const ventas = ventasConDiaEn(db).as("ventas_de_los_cupos");
  const abonosDeLaLinea = db.select({ lineaId: abonos.lineaId, primero: sql<string>`min(${abonos.fecha})`.as("primer_abono") })
    .from(abonos).where(vigente(abonos)).groupBy(abonos.lineaId).as("abonos_de_la_linea");
  return db.select({
    lineaId: dealLineas.id,
    dealId: dealLineas.dealId,
    programId: dealLineas.programId,
    skuId: dealLineas.skuId,
    cicloId: skus.cohortId,
    dia: diaDeLaLinea(abonosDeLaLinea.primero, ventas.dia).as("dia"),
  })
    .from(dealLineas)
    .innerJoin(deals, and(eq(deals.id, dealLineas.dealId), eq(deals.programId, dealLineas.programId), vigente(deals)))
    .innerJoin(ventas, and(eq(ventas.dealId, deals.id), incluyendoAnulados(ventas)))
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId), eq(skus.cuentaComoCupo, true)))
    .leftJoin(abonosDeLaLinea, and(eq(abonosDeLaLinea.lineaId, dealLineas.id), incluyendoAnulados(abonosDeLaLinea)))
    .where(vigente(dealLineas));
}

/**
 * Los cupos vendidos en el rango, una vez por solicitud. No filtra programa: quien la lee elige el suyo por `programId`,
 * así que varios programas comparten una lectura sin cruzar cifras.
 */
export function leerCuposVendidos(db: Db, rango: { desde: string; hasta: string }): Promise<(CupoVendido & { programId: string })[]> {
  return unaVezPorSolicitud(db, claveDe("leerCuposVendidos", rango.desde, rango.hasta), async () => {
    const cupos = cuposVendidosEn(db).as("cupos_vendidos");
    const filas = await db.select({
      lineaId: cupos.lineaId, dealId: cupos.dealId, cicloId: cupos.cicloId, programId: cupos.programId, dia: cupos.dia,
    }).from(cupos).where(and(between(cupos.dia, rango.desde, rango.hasta), incluyendoAnulados(cupos)));
    return filas.map((fila) => ({ ...fila, dia: diaDeCalendario(fila.dia) }));
  });
}

/**
 * Un pedido con los argumentos de su versión de uno: los cupos de una cohorte (`cuposDeLaCohorte`) o las ventas del
 * filtro del Hub (`ventasDelFiltro`). Cada uno se recuerda con la clave de esa versión.
 */
export type PedidoDeVentasOCupos =
  | { de: "cupos"; cohorteId: string; hasta: string; claveCloser?: string | null }
  | { de: "ventas"; programId: string; cohorteId: FiltroDeCohorte; hasta: string };

function claveDePedido(pedido: PedidoDeVentasOCupos): string {
  return pedido.de === "cupos"
    ? claveDe("cuposDeLaCohorte", pedido.cohorteId, pedido.hasta, pedido.claveCloser)
    : claveDe("ventasDelFiltro", pedido.programId, pedido.cohorteId, pedido.hasta);
}

/**
 * La consulta de cada pedido, con su índice como columna literal para repartir la unión. Las dos formas llevan el mismo
 * alias, la misma unión a `deals` y las mismas columnas: los tipos de `unionAll` lo exigen.
 */
function consultaDePedido(db: Db, pedido: PedidoDeVentasOCupos, indice: number) {
  const columnas = (fila: { lineaId: SQLWrapper; dealId: SQLWrapper; dia: SQLWrapper }) => ({
    lineaId: sql<string | null>`${fila.lineaId}`,
    dealId: sql<string>`${fila.dealId}`,
    dia: sql<string>`${fila.dia}`,
    pedido: sql<number>`${sql.raw(String(indice))}`,
  });
  // `vigente(deals)` va DENTRO de cada cadena: el guardián de vigencia lee cadena por cadena.
  if (pedido.de === "ventas") {
    const vendidas = ventasConDiaEn(db, { desde: DESDE_SIEMPRE, hasta: pedido.hasta }).as("filas_del_pedido");
    return db.select(columnas({ lineaId: sql`null::uuid`, dealId: vendidas.dealId, dia: vendidas.dia })).from(vendidas)
      .innerJoin(deals, and(eq(deals.id, vendidas.dealId), vigente(deals)))
      .where(and(
        eq(deals.programId, pedido.programId),
        pedido.cohorteId ? dealEnCiclo(db, pedido.cohorteId) : undefined,
        incluyendoAnulados(vendidas),
      ));
  }
  const cupos = cuposVendidosEn(db).as("filas_del_pedido");
  const { cohorteId, hasta, claveCloser } = pedido;
  const delCiclo = and(eq(cupos.cicloId, cohorteId), lte(cupos.dia, hasta));
  return claveCloser == null
    ? db.select(columnas(cupos)).from(cupos)
        .innerJoin(deals, and(eq(deals.id, cupos.dealId), vigente(deals)))
        .where(and(delCiclo, incluyendoAnulados(cupos)))
    : db.select(columnas(cupos)).from(cupos)
        .innerJoin(deals, and(eq(deals.id, cupos.dealId), vigente(deals)))
        .innerJoin(users, eq(users.id, deals.ownerUserId))
        .where(and(delCiclo, porClaveDeDeal(claveCloser), incluyendoAnulados(cupos)));
}

/**
 * Varios pedidos en UNA sentencia: `UNION ALL` de la consulta de uno de cada pedido, con su índice como columna literal.
 * Devuelve las filas de cada pedido, en orden; `lineaId` es nulo en un pedido de ventas (una fila por deal).
 */
export function ventasYCuposDePedidos(
  db: Db, pedidos: readonly PedidoDeVentasOCupos[],
): Promise<(VentaConDia & { lineaId: string | null })[][]> {
  return unaVezPorElemento(db, pedidos, claveDePedido, async (faltantes) => {
    const consultas = faltantes.map((pedido, indice) => consultaDePedido(db, pedido, indice));
    const [primera, segunda, ...resto] = consultas;
    const filas = consultas.length === 1 ? await primera : await unionAll(primera, segunda, ...resto);
    const porPedido = faltantes.map((): (VentaConDia & { lineaId: string | null })[] => []);
    for (const { pedido, lineaId, dealId, dia } of filas) porPedido[pedido].push({ lineaId, dealId, dia: diaDeCalendario(dia) });
    return porPedido;
  });
}

/**
 * Los cupos vendidos de una cohorte hasta `hasta` ('YYYY-MM-DD', Bogotá), con el día de cada uno. Es la ÚNICA respuesta
 * a "¿cuántos cupos lleva la cohorte?" (ADR 0115 N1, ADR 0159): la usan Llevamos, la meta de hoy, la Proyección y las
 * alertas. Sin límite inferior (DA-2): lo vendido antes del inicio de ventas cuenta.
 *
 * Con `claveCloser` devuelve solo la contribución de ese closer; la meta sigue siendo de la cohorte (ADR 0023). Un
 * closer con clave histórica se resuelve por el texto de `users.closerId` (ADR 0030).
 */
export async function cuposDeLaCohorte(
  db: Db,
  cohorteId: string,
  hasta: string,
  claveCloser?: string | null,
): Promise<CupoVendido[]> {
  const [filas] = await ventasYCuposDePedidos(db, [{ de: "cupos", cohorteId, hasta, claveCloser }]);
  return filas.flatMap(({ lineaId, ...fila }) => lineaId === null ? [] : [{ ...fila, lineaId, cicloId: cohorteId }]);
}

/**
 * Las ventas de UNA cohorte o, con `cohorteId = null` ("Todas"), de todo el programa hasta `hasta`, con
 * su día (377): una por deal, sin límite inferior (DA-2). El programa es frontera: nunca mezcla el de otra cohorte con
 * otro programa. Alimenta la línea de texto bajo el filtro Cohorte del Hub (primera y última venta reales) y el arranque
 * de "Desde el inicio".
 */
export async function ventasDelFiltro(
  db: Db,
  programId: string,
  cohorteId: FiltroDeCohorte,
  hasta: string,
): Promise<VentaConDia[]> {
  const [ventas] = await ventasYCuposDePedidos(db, [{ de: "ventas", programId, cohorteId, hasta }]);
  return ventas;
}

/** Un SKU con cupo del ciclo y sus cupos vendidos por día: con eso salen Llevamos, «antes de hoy» y la ventana del ritmo. */
export interface SkuConSusCupos {
  id: string;
  nombre: string;
  /** Nombre en la URL del filtro de SKU de las listas (`sku_nombre`); con la cohorte, identifica al SKU. */
  slug: string;
  /** `skus.meta_cupos`; nula en un SKU legado sin meta (suma 0 a la del ciclo, igual que `metaCuposDelCicloSql`). */
  metaCupos: number | null;
  fechaInicioVentas: string | null;
  fechaCierreVentas: string | null;
  /** Una fila por día con cupos vendidos: las filas las acota el calendario, no el número de cupos. */
  cuposPorDia: { dia: string; cantidad: number }[];
}

/**
 * Los SKUs con cupo del ciclo (`skusConCupoDelCiclo`, la condición de `metaCuposDelCicloSql`) con sus cupos vendidos por
 * día hasta `hasta` (ADR 0151 punto 4). Son los de `cuposDeLaCohorte` partidos por SKU, así que suman el total de la
 * cohorte. Agrega en SQL por (SKU, día); las reglas (la ventana del ritmo, «antes de hoy») siguen en código.
 */
export async function cuposPorSku(db: Db, cicloId: string, hasta: string): Promise<SkuConSusCupos[]> {
  const cupos = cuposVendidosEn(db).as("cupos_vendidos");
  const porDia = db.select({ skuId: cupos.skuId, dia: cupos.dia, cantidad: sql<number>`count(*)::int`.as("cantidad") })
    .from(cupos)
    .where(and(eq(cupos.cicloId, cicloId), lte(cupos.dia, hasta), incluyendoAnulados(cupos)))
    .groupBy(cupos.skuId, cupos.dia)
    .as("cupos_por_dia");
  const filas = await db.select({
    id: skus.id,
    nombre: skus.nombre,
    slug: skus.slug,
    metaCupos: skus.metaCupos,
    fechaInicioVentas: skus.fechaInicioVentas,
    fechaCierreVentas: skus.fechaCierreVentas,
    dia: porDia.dia,
    cantidad: porDia.cantidad,
  })
    .from(skus)
    .leftJoin(porDia, eq(porDia.skuId, skus.id))
    .where(and(skusConCupoDelCiclo(cicloId), incluyendoAnulados(porDia)))
    .orderBy(asc(skus.fechaCierreVentas), asc(skus.nombre), asc(skus.id), asc(porDia.dia));
  const porSku = new Map<string, SkuConSusCupos>();
  for (const { dia, cantidad, ...sku } of filas) {
    const actual = porSku.get(sku.id) ?? { ...sku, cuposPorDia: [] };
    if (dia !== null && cantidad !== null) actual.cuposPorDia.push({ dia: diaDeCalendario(dia), cantidad });
    porSku.set(sku.id, actual);
  }
  return [...porSku.values()];
}

/** Uno de los primeros cupos de un SKU, con lo que pinta su fila en la lista (persona, SKU y día). */
export interface PrimerCupoDelSku {
  skuId: string;
  nombre: string | null;
  dia: string;
}

/**
 * Los primeros `n` cupos de cada SKU del ciclo, en el orden de la lista `skus_vendidos` (día y luego id de la línea), de
 * TODOS los suyos: `row_number()` por SKU, sin el tope de página de la lista de la cohorte. Solo la pide quien abre listas.
 */
export async function primerosCuposPorSku(db: Db, cicloId: string, hasta: string, n: number): Promise<PrimerCupoDelSku[]> {
  const cupos = cuposVendidosEn(db).as("cupos_vendidos");
  const numerados = db.select({
    skuId: cupos.skuId,
    dealId: cupos.dealId,
    dia: cupos.dia,
    orden: sql<number>`row_number() over (partition by ${cupos.skuId} order by ${cupos.dia}, ${cupos.lineaId})`.as("orden"),
  })
    .from(cupos)
    .where(and(eq(cupos.cicloId, cicloId), lte(cupos.dia, hasta), incluyendoAnulados(cupos)))
    .as("cupos_numerados");
  const filas = await db.select({ skuId: numerados.skuId, dia: numerados.dia, nombre: leads.nombre })
    .from(numerados)
    .innerJoin(deals, and(eq(deals.id, numerados.dealId), vigente(deals)))
    .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
    .where(and(lte(numerados.orden, n), incluyendoAnulados(numerados)))
    .orderBy(asc(numerados.skuId), asc(numerados.orden));
  return filas.map((fila) => ({ ...fila, dia: diaDeCalendario(fila.dia) }));
}
