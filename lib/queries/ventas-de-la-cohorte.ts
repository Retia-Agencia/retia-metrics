import { and, asc, eq, sql } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import { dealLineas, deals, leads, skus, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento } from "@/lib/db/por-solicitud";
import { diaDeCalendario } from "@/lib/dias-habiles";
import { porClaveDeDeal, ventasConDiaEn } from "@/lib/queries/metricas-filtros";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { dealEnCiclo } from "@/lib/queries/deal-en-ciclo";
import { skusConCupoDelCiclo } from "@/lib/cohortes/del-sku";

/** Sin límite inferior a propósito: lo vendido antes de `fecha_inicio_ventas` cuenta (DA-2). */
const DESDE_SIEMPRE = "2000-01-01";

export interface VentaDeLaCohorte {
  dealId: string;
  /** El día (Bogotá) de su primera entrada a una etapa vendida. */
  dia: string;
}

/**
 * Un pedido de ventas con los argumentos de su versión de uno: la cohorte entera (`ventasDeLaCohorte`) o el
 * filtro del Hub (`ventasDelFiltro`). Cada uno se recuerda con la clave de esa versión.
 */
export type PedidoDeVentas =
  | { de: "cohorte"; cohorteId: string; hasta: string; claveCloser?: string | null }
  | { de: "filtro"; programId: string; cohorteId: string | null; hasta: string };

function claveDePedido(pedido: PedidoDeVentas): string {
  return pedido.de === "cohorte"
    ? claveDe("ventasDeLaCohorte", pedido.cohorteId, pedido.hasta, pedido.claveCloser)
    : claveDe("ventasDelFiltro", pedido.programId, pedido.cohorteId, pedido.hasta);
}

/**
 * La consulta de siempre de cada pedido, con su índice como columna literal para repartir la unión. El derivado
 * lleva el mismo alias en las dos formas: la unión exige columnas del mismo tipo, y el alias es solo un nombre de SQL.
 */
function consultaDeVentas(db: Db, pedido: PedidoDeVentas, indice: number) {
  const vendidas = ventasConDiaEn(db, { desde: DESDE_SIEMPRE, hasta: pedido.hasta }).as("ventas_hasta");
  const columnas = { dealId: vendidas.dealId, dia: vendidas.dia, pedido: sql<number>`${sql.raw(String(indice))}` };
  // `vendidas` ya trae `vigente(deals)` adentro (`ventasConDiaEn`): `incluyendoAnulados` lo dice como en hechos/venta.
  // `vigente(deals)` va DENTRO de cada cadena: el guardián de vigencia lee cadena por cadena.
  if (pedido.de === "filtro") {
    return db.select(columnas).from(vendidas)
      .innerJoin(deals, and(eq(deals.id, vendidas.dealId), vigente(deals)))
      .where(and(
        eq(deals.programId, pedido.programId),
        pedido.cohorteId ? dealEnCiclo(db, pedido.cohorteId) : undefined,
        incluyendoAnulados(vendidas),
      ));
  }
  const { cohorteId, claveCloser } = pedido;
  return claveCloser == null
    ? db.select(columnas).from(vendidas)
        .innerJoin(deals, and(eq(deals.id, vendidas.dealId), vigente(deals)))
        .where(and(dealEnCiclo(db, cohorteId, { soloCupo: true }), incluyendoAnulados(vendidas)))
    : db.select(columnas).from(vendidas)
        .innerJoin(deals, and(eq(deals.id, vendidas.dealId), vigente(deals)))
        .innerJoin(users, eq(users.id, deals.ownerUserId))
        .where(and(dealEnCiclo(db, cohorteId, { soloCupo: true }), porClaveDeDeal(claveCloser), incluyendoAnulados(vendidas)));
}

/**
 * Varios pedidos de ventas en UNA sentencia (438): `UNION ALL` de la consulta de uno de cada pedido, con su índice
 * como columna literal. Se eligió la unión y no columnas booleanas por pedido porque cada rama es, letra por letra,
 * la consulta de uno: un deal en dos cohortes (multi SKU, `dealEnCiclo`) sale en las dos ramas sin que el reparto
 * repita la pertenencia. Devuelve las ventas de cada pedido, en orden.
 */
export function ventasDePedidos(db: Db, pedidos: readonly PedidoDeVentas[]): Promise<VentaDeLaCohorte[][]> {
  return unaVezPorElemento(db, pedidos, claveDePedido, async (faltantes) => {
    const consultas = faltantes.map((pedido, indice) => consultaDeVentas(db, pedido, indice));
    const [primera, segunda, ...resto] = consultas;
    const filas = consultas.length === 1 ? await primera : await unionAll(primera, segunda, ...resto);
    const porPedido = faltantes.map((): VentaDeLaCohorte[] => []);
    for (const { pedido, dealId, dia } of filas) porPedido[pedido].push({ dealId, dia: diaDeCalendario(dia) });
    return porPedido;
  });
}

/**
 * Las ventas de una cohorte entera hasta `hasta` ('YYYY-MM-DD', Bogotá), con el día de cada una. Es la
 * UNICA respuesta a "¿cuántas ventas lleva la cohorte?" (352, ADR 0115 N1): la usan Cupos, la meta de
 * hoy, la Proyección y las alertas. Sin límite inferior (DA-2, Mani 3-nov): una venta anterior al inicio
 * de ventas cuenta. Es venta quien hoy está en Abonado o Completo (DA-1): `ventasConDiaEn`.
 *
 * Con `claveCloser` devuelve solo la contribución de ese closer; la meta sigue siendo de la cohorte
 * (ADR 0023). Un closer con clave histórica se resuelve por el texto de `users.closerId` (ADR 0030).
 */
export async function ventasDeLaCohorte(
  db: Db,
  cohorteId: string,
  hasta: string,
  claveCloser?: string | null,
): Promise<VentaDeLaCohorte[]> {
  const [ventas] = await ventasDePedidos(db, [{ de: "cohorte", cohorteId, hasta, claveCloser }]);
  return ventas;
}

/**
 * Las ventas de UNA cohorte o, con `cohorteId = null` ("Todas"), de todo el programa hasta `hasta`, con
 * su día (377). Es la misma definición de venta de arriba y el mismo corte sin límite inferior (DA-2); el
 * programa es frontera: nunca mezcla el de otra cohorte con otro programa. Alimenta la línea de texto
 * bajo el filtro Cohorte del Hub (primera y última venta reales) y el arranque de "Desde el inicio".
 */
export async function ventasDelFiltro(
  db: Db,
  programId: string,
  cohorteId: string | null,
  hasta: string,
): Promise<VentaDeLaCohorte[]> {
  const [ventas] = await ventasDePedidos(db, [{ de: "filtro", programId, cohorteId, hasta }]);
  return ventas;
}

/** Una venta que ocupa el cupo de un SKU, con lo que pinta su fila en la lista de ventas (persona y etapa). */
export interface VentaDelSku extends VentaDeLaCohorte {
  nombre: string | null;
  etapa: string;
}

/** Un SKU con cupo del ciclo y las ventas que ocupan SU cupo. */
export interface SkuConSusVentas {
  id: string;
  nombre: string;
  /** Nombre en la URL del filtro de SKU de las listas (`sku_nombre`); con la cohorte, identifica al SKU. */
  slug: string;
  /** `skus.meta_cupos`; nula en un SKU legado sin meta (suma 0 a la del ciclo, igual que `metaCuposDelCicloSql`). */
  metaCupos: number | null;
  fechaInicioVentas: string | null;
  fechaCierreVentas: string | null;
  /** En el orden de la lista de ventas (`listaDeMetrica`): día de venta y luego id del deal. */
  ventas: VentaDelSku[];
}

/**
 * Los SKUs que suman a la meta del ciclo (`skusConCupoDelCiclo`, la misma condición de `metaCuposDelCicloSql`) con
 * las ventas que ocupan el cupo de CADA uno hasta `hasta` (ADR 0151 punto 4). Es la regla de «ocupa un cupo» de
 * `ventasDeLaCohorte` (`dealEnCiclo` con `soloCupo`) partida por SKU: una venta (§1.4, `ventasConDiaEn`, sin límite
 * inferior, DA-2) ocupa un cupo del SKU de cada línea vigente suya. El deal legado sin ninguna línea, que el total
 * cuenta por su cohorte derivada, no tiene SKU: no cae en ninguno. Una sola consulta para todos los SKUs del ciclo; trae
 * TODAS sus ventas (sin el tope de página de la lista), así que la vista previa de cada SKU sale de aquí completa.
 */
export async function ventasPorSkuConCupo(db: Db, cicloId: string, hasta: string): Promise<SkuConSusVentas[]> {
  const vendidas = ventasConDiaEn(db, { desde: DESDE_SIEMPRE, hasta }).as("ventas_hasta");
  // `vendidas` ya trae `vigente(deals)` adentro (`ventasConDiaEn`); el deal y la línea se deciden aquí, cadena por cadena.
  const ventasPorLinea = db.selectDistinct({
    skuId: dealLineas.skuId, dealId: vendidas.dealId, dia: vendidas.dia, nombre: leads.nombre, etapa: deals.etapa,
  })
    .from(vendidas)
    .innerJoin(deals, and(eq(deals.id, vendidas.dealId), vigente(deals)))
    .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
    .innerJoin(dealLineas, and(eq(dealLineas.dealId, deals.id), eq(dealLineas.programId, deals.programId), vigente(dealLineas)))
    .where(incluyendoAnulados(vendidas))
    .as("ventas_por_linea");
  const filas = await db.select({
    id: skus.id,
    nombre: skus.nombre,
    slug: skus.slug,
    metaCupos: skus.metaCupos,
    fechaInicioVentas: skus.fechaInicioVentas,
    fechaCierreVentas: skus.fechaCierreVentas,
    dealId: ventasPorLinea.dealId,
    dia: ventasPorLinea.dia,
    nombrePersona: ventasPorLinea.nombre,
    etapa: ventasPorLinea.etapa,
  })
    .from(skus)
    .leftJoin(ventasPorLinea, eq(ventasPorLinea.skuId, skus.id))
    .where(and(skusConCupoDelCiclo(cicloId), incluyendoAnulados(ventasPorLinea)))
    // Dentro de cada SKU, el orden de la lista de ventas (`listaDeMetrica`: fecha y luego id).
    .orderBy(asc(skus.fechaCierreVentas), asc(skus.nombre), asc(skus.id), asc(ventasPorLinea.dia), asc(ventasPorLinea.dealId));
  const porSku = new Map<string, SkuConSusVentas>();
  for (const { dealId, dia, nombrePersona, etapa, ...sku } of filas) {
    const actual = porSku.get(sku.id) ?? { ...sku, ventas: [] };
    if (dealId !== null && dia !== null && etapa !== null) {
      actual.ventas.push({ dealId, dia: diaDeCalendario(dia), nombre: nombrePersona, etapa });
    }
    porSku.set(sku.id, actual);
  }
  return [...porSku.values()];
}
