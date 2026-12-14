import { and, eq } from "drizzle-orm";
import { db as dbDeLaApp } from "@/lib/db";
import { deals, leads, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import type { Rango } from "@/lib/queries/dashboard";
import { lineaDelFiltro, type FiltroDeLineaVendida } from "@/lib/queries/filtros-de-sku";
import { claveDeFiltroDeDeals, filtroCierres, type FiltroDeDeals } from "@/lib/queries/metricas-filtros";
import { saldosDeLineas, type SaldoDeLinea } from "@/lib/queries/saldo";
import { vigente } from "@/lib/queries/vigente";

/** Comisión de una línea: valor vendido por el porcentaje congelado, redondeada a centavos. */
export function comisionDeDeal(
  valorVendidoUsd: string | number | null,
  comisionPorcentaje: string | number | null,
): number | null {
  if (valorVendidoUsd === null || comisionPorcentaje === null) return null;
  return Math.round((Number(valorVendidoUsd) * Number(comisionPorcentaje) / 100 + Number.EPSILON) * 100) / 100;
}

/**
 * Suma por deal la comisión de sus líneas vendidas; una línea sin % vuelve nulo el deal. Con cohorte o SKU suma solo las
 * líneas de ese filtro (ADR 0155), como todo el dinero del Hub (512): un deal C3+C4 no le paga a C4 la comisión de C3.
 */
export async function comisionesDeDeals(
  db: Db, dealIds: readonly string[], filtro: FiltroDeLineaVendida = {},
): Promise<Map<string, number | null>> {
  if (dealIds.length === 0) return new Map();
  return comisionesDesdeLineas(dealIds, await saldosDeLineas(db, dealIds), filtro);
}

/** `comisionesDeDeals` sobre las líneas ya leídas con `saldosDeLineas`, para no leerlas dos veces. */
export function comisionesDesdeLineas(
  dealIds: readonly string[], saldos: ReadonlyMap<string, SaldoDeLinea>, filtro: FiltroDeLineaVendida = {},
): Map<string, number | null> {
  const lineas = [...saldos.values()].filter((linea) => linea.vendida && lineaDelFiltro(linea, filtro));
  return new Map([...new Set(dealIds)].map((dealId) => {
    const vendidas = lineas.filter((linea) => linea.dealId === dealId);
    if (vendidas.some((linea) => linea.comisionPorcentaje === null)) return [dealId, null];
    const total = vendidas.reduce((suma, linea) =>
      suma + (comisionDeDeal(linea.precio, linea.comisionPorcentaje) ?? 0), 0);
    return [dealId, Math.round((total + Number.EPSILON) * 100) / 100];
  }));
}

export interface ComisionDeCloser {
  userId: string | null;
  closerId: string | null;
  comisionUsd: number;
  ventasSinComision: number;
}

/** Una línea vendida con su comisión, tal como entra a la suma del closer (527). */
interface LineaDeComision {
  lineaId: string;
  skuNombre: string;
  skuCodigo: string;
  cicloCodigo: string;
  valorVendidoUsd: number;
  /** El % congelado en la línea; `null` vuelve sin comisión a todo el deal. */
  comisionPorcentaje: number | null;
  comisionUsd: number | null;
  /** Abonos vigentes registrados a ESTA línea. */
  abonosPropios: number;
  /**
   * Vendida sin un solo abono propio mientras OTRA línea del deal sí tiene abono vigente: cuelga de ese pago
   * (`esLineaVendida`). Sigue pagando comisión (la regla no cambia); gerencia la revisa porque así se cuela un SKU
   * olvidado o que nunca se vendió. Un deal vendido sin ningún abono (su línea de cupo vende por etapa, ADR 0137) no
   * marca nada: esa línea no cuelga de nadie.
   */
  sinAbonoPropio: boolean;
}

/** Un deal de la columna `cierres` con sus líneas vendidas; sin líneas vendidas suma 0. */
export interface DealDeComision {
  dealId: string;
  persona: string | null;
  /** Suma de sus líneas, o `null` si alguna línea vendida no tiene %: cuenta en `ventasSinComision` y no suma. */
  comisionUsd: number | null;
  lineas: LineaDeComision[];
}

export interface LineasDeComisionDeCloser {
  userId: string | null;
  closerId: string | null;
  deals: DealDeComision[];
}

/**
 * La comisión de cada closer línea por línea (527): los mismos deals de la columna `cierres` y las mismas líneas
 * vendidas que `comisionesPorCloser`, que se arma sumando esto. Una sola lectura para las dos: no pueden discrepar.
 * Con cohorte o SKU, cada deal trae solo sus líneas de ese filtro (ADR 0155).
 */
export async function lineasDeComisionPorCloser(
  alcance: FiltroDeDeals & { rango: Rango },
  db: Db = dbDeLaApp,
): Promise<LineasDeComisionDeCloser[]> {
  return unaVezPorSolicitud(db, claveDe("lineasDeComisionPorCloser", claveDeFiltroDeDeals(alcance), alcance.rango.desde, alcance.rango.hasta), async () => {
    const filas = await db.select({
      dealId: deals.id, persona: leads.nombre, userId: users.id, closerId: users.closerId,
      nombre: users.nombre, email: users.email,
    }).from(deals)
      .leftJoin(users, eq(users.id, deals.ownerUserId))
      .leftJoin(leads, eq(leads.id, deals.leadId))
      .where(and(filtroCierres(alcance, db), vigente(deals)));
    const todas = filas.length === 0 ? [] : [...(await saldosDeLineas(db, filas.map((fila) => fila.dealId))).values()];
    const vendidas = todas.filter((linea) => linea.vendida && lineaDelFiltro(linea, alcance));
    // Abonos vigentes del deal sobre TODAS sus líneas, no solo las vendidas. En la práctica es lo mismo (con un abono,
    // `esLineaVendida` vuelve vendidas todas las líneas), pero así la marca no depende de esa regla.
    const abonosDelDeal = new Map<string, number>();
    for (const linea of todas) abonosDelDeal.set(linea.dealId, (abonosDelDeal.get(linea.dealId) ?? 0) + linea.abonosVigentes);
    const porCloser = new Map<string, LineasDeComisionDeCloser>();
    for (const fila of filas) {
      const clave = fila.userId ?? "\u0000sin-dueno";
      const acumulado = porCloser.get(clave) ?? {
        userId: fila.userId ?? null,
        closerId: fila.closerId ?? fila.nombre ?? fila.email ?? null,
        deals: [],
      };
      const lineas = vendidas.filter((linea) => linea.dealId === fila.dealId).map((linea): LineaDeComision => ({
        lineaId: linea.lineaId,
        skuNombre: linea.skuNombre,
        skuCodigo: linea.skuCodigo,
        cicloCodigo: linea.cicloCodigo,
        valorVendidoUsd: linea.precio,
        comisionPorcentaje: linea.comisionPorcentaje === null ? null : Number(linea.comisionPorcentaje),
        comisionUsd: comisionDeDeal(linea.precio, linea.comisionPorcentaje),
        abonosPropios: linea.abonosVigentes,
        sinAbonoPropio: linea.abonosVigentes === 0 && (abonosDelDeal.get(linea.dealId) ?? 0) > 0,
      }));
      // Misma cuenta que `comisionesDeDeals`: una línea sin % vuelve nulo el deal; si no, suma y redondea.
      const comisionUsd = lineas.some((linea) => linea.comisionPorcentaje === null)
        ? null
        : Math.round((lineas.reduce((suma, linea) => suma + (linea.comisionUsd ?? 0), 0) + Number.EPSILON) * 100) / 100;
      acumulado.deals.push({ dealId: fila.dealId, persona: fila.persona ?? null, comisionUsd, lineas });
      porCloser.set(clave, acumulado);
    }
    return [...porCloser.values()];
  });
}

/** Suma exactamente los deals que forman la columna `cierres` del comparativo, desde sus líneas (527). */
export async function comisionesPorCloser(
  alcance: FiltroDeDeals & { rango: Rango },
  db: Db = dbDeLaApp,
): Promise<ComisionDeCloser[]> {
  return unaVezPorSolicitud(db, claveDe("comisionesPorCloser", claveDeFiltroDeDeals(alcance), alcance.rango.desde, alcance.rango.hasta), async () => {
    return (await lineasDeComisionPorCloser(alcance, db)).map(comisionDeCloser);
  });
}

/** La suma de un closer desde sus deals: un deal sin % cuenta en `ventasSinComision` y no suma. Única copia de la regla. */
export function comisionDeCloser({ userId, closerId, deals: suyos }: LineasDeComisionDeCloser): ComisionDeCloser {
  const acumulado: ComisionDeCloser = { userId, closerId, comisionUsd: 0, ventasSinComision: 0 };
  for (const deal of suyos) {
    if (deal.comisionUsd === null) acumulado.ventasSinComision += 1;
    else acumulado.comisionUsd = Math.round((acumulado.comisionUsd + deal.comisionUsd + Number.EPSILON) * 100) / 100;
  }
  return acumulado;
}
