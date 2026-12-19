import { and, eq, inArray, sql } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import { abonos, cohorts, dealLineas, deals, devoluciones, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { esLineaVendida } from "@/lib/deals/linea-vendida";
import { redondearUsd } from "@/lib/dinero";
import { cohortesDelFiltro, type FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";
import { lineaDelFiltro, type FiltroDeLineaVendida, type FiltrosDeSku } from "@/lib/queries/filtros-de-sku";
/**
 * Lo abonado y el saldo de un deal: UNA sola definicion (ADR 0024).
 *
 * Si dos lugares tienen que dar la misma cifra, la cifra vive aqui y los dos la
 * importan. Estuvo copiada en la reja del sobrepago y en la pantalla del closer, y
 * una pantalla y una reja discrepando sobre el mismo numero no se descubre hasta que
 * el dinero no cuadra. Salio con `sales` en la migracion 0020 y vuelve aqui sobre el
 * deal: hoy lo lee el motor de etapas (ticket 045); el 060 le suma la reja del abono.
 *
 * - **Precio:** suma del valor vendido de las líneas vendidas vigentes.
 * - **Devuelto:** suma de las devoluciones VIGENTES de esas líneas (ticket 242): plata que entró y salió.
 * - **Abonado:** lo que queda de la plata recibida, NETO: abonos vigentes menos devuelto (ADR 0137 punto 14, 242 D-3).
 *   Quien necesite lo cobrado bruto lo pide aparte; aquí "abonado" ya descuenta las devoluciones.
 * - **Saldo:** precio menos abonado neto. Negativo es un sobrepago, no una deuda
 *   (`saldoLegible` en `lib/format.ts` decide como se escribe). Una devolución parcial lo sube.
 * - **Abonos vigentes:** el CONTEO de abonos, que una devolución no cambia: una devolución parcial no deja de vender
 *   la línea (242 D-5), así que `esLineaVendida` sigue mirando los abonos.
 *
 * ⚠️ **Nunca convertir moneda en silencio.** Si algun abono o devolución vigente esta en otra
 * moneda que el valor vendido (USD), el saldo no se puede calcular y sale `null` con la razon;
 * sumar USD con COP daria una cifra creible y falsa.
 */
export interface SaldoDeDeal {
  /** `null` si el deal no tiene valor vendido: no hay precio contra el cual medir. */
  precio: number | null;
  moneda: string | null;
  /** Neto: abonos vigentes menos devoluciones vigentes. */
  abonado: number;
  devuelto: number;
  abonosVigentes: number;
  /** `null` si no hay precio o si hay abonos en otra moneda. */
  saldo: number | null;
  /** Por que el saldo es `null`, cuando lo es. */
  sinSaldoPorque: "sin_valor_vendido" | "moneda_distinta" | null;
}

export interface SaldoDeLinea {
  lineaId: string;
  dealId: string;
  skuId: string;
  skuSlug: string;
  skuNombre: string;
  skuCodigo: string;
  cicloId: string;
  cicloCodigo: string;
  precioListaUsd: number;
  precio: number;
  comisionPorcentaje: string | null;
  moneda: string | null;
  /** Neto: abonos vigentes menos devoluciones vigentes de la línea. */
  abonado: number;
  devuelto: number;
  abonosVigentes: number;
  saldo: number | null;
  sinSaldoPorque: "moneda_distinta" | null;
  vendida: boolean;
}

export interface DescuentoDeDeal {
  usd: number;
  /** Fracción del ticket: 0,125 representa 12,5 %. */
  porcentaje: number;
}

/** El valor vendido de cada deal elegido por id (`null` si no lo tiene): una sola lectura, sin convertir. */
export async function valoresVendidosDeDeals(db: Db, dealIds: readonly string[]): Promise<Map<string, number | null>> {
  if (dealIds.length === 0) return new Map();
  return unaVezPorSolicitud(db, claveDe("valoresVendidosDeDeals", dealIds), async () => {
    const filas = await db
      .select({ id: deals.id, valorVendidoUsd: deals.valorVendidoUsd })
      .from(deals)
      .where(and(inArray(deals.id, [...dealIds]), vigente(deals)));
    return new Map(filas.map((fila) => [fila.id, fila.valorVendidoUsd == null ? null : Number(fila.valorVendidoUsd)]));
  });
}

/** Descuento derivado del precio de lista y el valor vendido de una línea. */
export function descuentoDeDeal(
  precioListaUsd: number | string | null | undefined,
  valorVendidoUsd: number | string | null | undefined,
): DescuentoDeDeal | null {
  if (precioListaUsd == null || valorVendidoUsd == null) return null;
  const ticket = Number(precioListaUsd);
  const valor = Number(valorVendidoUsd);
  if (!Number.isFinite(ticket) || ticket <= 0 || !Number.isFinite(valor)) return null;
  const descuento = Math.round((ticket - valor) * 100) / 100;
  return { usd: descuento, porcentaje: descuento / ticket };
}

/** Descuento total por deal, sumando únicamente sus líneas vigentes; con cohorte o SKU, solo las de ese filtro (ADR 0155). */
export async function descuentosDeDeals(
  db: Db,
  dealIds: readonly string[],
  filtro: FiltroDeLineaVendida = {},
): Promise<Map<string, DescuentoDeDeal | null>> {
  if (dealIds.length === 0) return new Map();
  const lineas = (await db.select({
    dealId: dealLineas.dealId,
    precioListaUsd: dealLineas.precioListaUsd,
    valorVendidoUsd: dealLineas.valorVendidoUsd,
    skuId: skus.id,
    skuSlug: skus.slug,
    cicloId: skus.cohortId,
  }).from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(inArray(dealLineas.dealId, [...dealIds]), vigente(dealLineas))))
    .filter((linea) => lineaDelFiltro(linea, filtro));
  const totales = new Map<string, { lista: number; vendido: number }>();
  for (const linea of lineas) {
    const total = totales.get(linea.dealId) ?? { lista: 0, vendido: 0 };
    total.lista += Number(linea.precioListaUsd);
    total.vendido += Number(linea.valorVendidoUsd);
    totales.set(linea.dealId, total);
  }
  return new Map(dealIds.map((dealId) => {
    const total = totales.get(dealId);
    return [dealId, total ? descuentoDeDeal(total.lista, total.vendido) : null];
  }));
}

/**
 * Si cada deal es cortesía, una vez por deal y por solicitud. El saldo (por ciclo o entero) y el dinero de ventas la
 * piden para los mismos deals en el mismo render (medido el 8-dic: tres veces la misma consulta en Objetivos del Hub).
 * Incluye anulados, como el saldo; un id que no existe no aparece en la salida.
 */
export async function cortesiaDeDeals(db: Db, dealIds: readonly string[]): Promise<{ id: string; cortesia: boolean }[]> {
  const filas = await unaVezPorElemento(db, dealIds, (id) => claveDe("cortesiaDeDeal", id), async (faltantes) => {
    const leidas = await db.select({ id: deals.id, cortesia: deals.cortesia }).from(deals)
      .where(and(inArray(deals.id, faltantes), incluyendoAnulados(deals)));
    const porId = new Map(leidas.map((fila) => [fila.id, fila] as const));
    return faltantes.map((id) => porId.get(id) ?? null);
  });
  return filas.filter((fila): fila is { id: string; cortesia: boolean } => fila !== null);
}

/**
 * El saldo de varios deals de una vez, por id. Un deal que no existe no aparece.
 *
 * Con `cicloId` (un ciclo o varios) o un SKU (`nombreDeSku`, `skuId`), el saldo de cada deal cuenta SOLO las líneas que cumplen y los
 * abonos de esas líneas: la regla del dinero por línea de `lineasDelFiltro` (512). Un deal con Virtual C3 y Virtual C4 debe en C4 solo
 * lo de su línea C4 (la cartera filtrada por cohorte, 525 fase 2b). Sin filtro, el deal entero.
 */
export async function saldosDeDeals(
  db: Db,
  dealIds: readonly string[],
  opciones: { cicloId?: FiltroDeCohorte } & FiltrosDeSku = {},
): Promise<Map<string, SaldoDeDeal>> {
  if (dealIds.length === 0) return new Map();
  const ciclos = cohortesDelFiltro(opciones.cicloId);
  const { nombreDeSku, skuId } = opciones;
  return unaVezPorSolicitud(db, claveDe("saldosDeDeals", dealIds, opciones.cicloId ?? null, nombreDeSku ?? null, skuId ?? null), async () => {
    const [filasDeal, saldos] = await Promise.all([
      cortesiaDeDeals(db, dealIds),
      saldosDeLineas(db, dealIds),
    ]);
    return saldosDesdeLineas(filasDeal, saldos, ciclos, { nombreDeSku, skuId });
  });
}

/**
 * `saldosDeDeals` sobre lo ya leído (la cortesía de cada deal y `saldosDeLineas`): para quien también necesita las líneas para
 * otra cifra del mismo deal, como la comisión, sin leerlas dos veces.
 */
export function saldosDesdeLineas(
  filasDeal: readonly { id: string; cortesia: boolean }[],
  saldos: ReadonlyMap<string, SaldoDeLinea>,
  ciclos: readonly string[] = [],
  sku: FiltrosDeSku = {},
): Map<string, SaldoDeDeal> {
  const resultado = new Map<string, SaldoDeDeal>();
  for (const deal of filasDeal) {
    // La cortesía conserva el contrato histórico de valor cero aunque no tenga
    // una línea vendida: cero es un valor conocido, no ausencia de valor.
    if (deal.cortesia) {
      resultado.set(deal.id, {
        precio: 0, moneda: "USD", abonado: 0, devuelto: 0, abonosVigentes: 0,
        saldo: 0, sinSaldoPorque: null,
      });
      continue;
    }
    const vendidas = [...saldos.values()].filter((linea) =>
      linea.dealId === deal.id && linea.vendida && lineaDelFiltro(linea, { ...sku, cohorteId: ciclos.length > 0 ? ciclos : undefined }));
    const precio = vendidas.length === 0 ? null : vendidas.reduce((total, linea) => total + linea.precio, 0);
    const monedaDistinta = vendidas.some((linea) => linea.sinSaldoPorque === "moneda_distinta");
    const abonado = monedaDistinta ? 0 : vendidas.reduce((total, linea) => total + linea.abonado, 0);
    const devuelto = monedaDistinta ? 0 : vendidas.reduce((total, linea) => total + linea.devuelto, 0);
    const abonosVigentes = vendidas.reduce((total, linea) => total + linea.abonosVigentes, 0);
    const sinSaldoPorque = precio == null ? "sin_valor_vendido" : monedaDistinta ? "moneda_distinta" : null;
    resultado.set(deal.id, {
      precio, moneda: "USD", abonado, devuelto, abonosVigentes,
      saldo: sinSaldoPorque ? null : Math.round((precio! - abonado) * 100) / 100,
      sinSaldoPorque,
    });
  }
  return resultado;
}

/** Saldo de cada línea vigente de los deals elegidos, incluidas las propuestas. */
export async function saldosDeLineas(db: Db, dealIds: readonly string[]): Promise<Map<string, SaldoDeLinea>> {
  if (dealIds.length === 0) return new Map();
  return unaVezPorSolicitud(db, claveDe("saldosDeLineas", dealIds), async () => {
  const [lineas, movimientos] = await Promise.all([
    db.select({
      lineaId: dealLineas.id, dealId: dealLineas.dealId, skuId: skus.id, skuSlug: skus.slug,
      skuNombre: skus.nombre, skuCodigo: skus.codigo, cicloId: cohorts.id,
      cicloCodigo: cohorts.codigo, precioListaUsd: dealLineas.precioListaUsd,
      precio: dealLineas.valorVendidoUsd,
      comisionPorcentaje: dealLineas.comisionPorcentaje,
      etapa: deals.etapa, cortesia: deals.cortesia, cuentaComoCupo: skus.cuentaComoCupo,
    }).from(dealLineas)
      .innerJoin(deals, and(eq(deals.id, dealLineas.dealId), vigente(deals)))
      .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
      .innerJoin(cohorts, and(eq(cohorts.id, skus.cohortId), eq(cohorts.programId, skus.programId)))
      .where(and(inArray(dealLineas.dealId, [...dealIds]), vigente(dealLineas))),
    // Abonos y devoluciones en UNA ida a la base (`union all`), cada lado agrupado por línea y moneda: el saldo lo lee
    // casi toda pantalla y el costo de cada una se mide en consultas (`tests/consultas-por-pagina.test.ts`).
    unionAll(
      db.select({
        tipo: sql<"abono" | "devolucion">`'abono'`, lineaId: abonos.lineaId, moneda: abonos.moneda, total: sumaDeAbonos(),
        cuantos: sql<number>`count(*)::int`,
      }).from(abonos)
        .where(and(inArray(abonos.dealId, [...dealIds]), vigente(abonos)))
        .groupBy(abonos.lineaId, abonos.moneda),
      db.select({
        tipo: sql<"abono" | "devolucion">`'devolucion'`, lineaId: devoluciones.lineaId, moneda: devoluciones.moneda,
        total: sql<string>`sum(${devoluciones.monto})`, cuantos: sql<number>`count(*)::int`,
      }).from(devoluciones)
        .where(and(inArray(devoluciones.dealId, [...dealIds]), vigente(devoluciones)))
        .groupBy(devoluciones.lineaId, devoluciones.moneda),
    ),
  ]);
  const sumas = movimientos.filter((m) => m.tipo === "abono");
  const devueltas = movimientos.filter((m) => m.tipo === "devolucion");
  const resultado = new Map<string, SaldoDeLinea>();
  const abonosPorDeal = new Map<string, number>();
  for (const linea of lineas) {
    const cuantos = sumas
      .filter((s) => s.lineaId === linea.lineaId)
      .reduce((total, s) => total + Number(s.cuantos), 0);
    abonosPorDeal.set(linea.dealId, (abonosPorDeal.get(linea.dealId) ?? 0) + cuantos);
  }
  for (const linea of lineas) {
    const suyas = sumas.filter((s) => s.lineaId === linea.lineaId);
    const suyasDevueltas = devueltas.filter((d) => d.lineaId === linea.lineaId);
    const abonosVigentes = suyas.reduce((total, s) => total + Number(s.cuantos), 0);
    const precio = Number(linea.precio);
    resultado.set(linea.lineaId, {
      lineaId: linea.lineaId, dealId: linea.dealId, skuId: linea.skuId, skuSlug: linea.skuSlug,
      skuNombre: linea.skuNombre, skuCodigo: linea.skuCodigo, cicloId: linea.cicloId,
      cicloCodigo: linea.cicloCodigo, precioListaUsd: Number(linea.precioListaUsd),
      precio, comisionPorcentaje: linea.comisionPorcentaje,
      moneda: "USD", abonosVigentes,
      ...dineroDeLinea(precio, {
        abonadoUsd: suyas.reduce((total, s) => total + Number(s.total), 0),
        devueltoUsd: suyasDevueltas.reduce((total, d) => total + Number(d.total), 0),
        monedaDistinta: suyas.some((s) => s.moneda !== "USD") || suyasDevueltas.some((d) => d.moneda !== "USD"),
      }),
      vendida: esLineaVendida({
        etapa: linea.etapa,
        cortesia: linea.cortesia,
        cuentaComoCupo: linea.cuentaComoCupo,
        abonosVigentes,
        abonosVigentesDelDeal: abonosPorDeal.get(linea.dealId) ?? 0,
      }),
    });
  }
  return resultado;
  });
}

/**
 * El dinero de una línea a partir de sus sumas: la regla única del saldo neto (242). `abonadoUsd` y `devueltoUsd` son
 * las sumas BRUTAS en USD de sus abonos y devoluciones vigentes; con algún movimiento en otra moneda no hay cifra.
 * La usan `saldosDeLineas` y quien lee esas sumas en su propia consulta para no sumar una ida a la base
 * (`lineasVendidasDelRango`).
 */
export function dineroDeLinea(
  precio: number,
  sumas: { abonadoUsd: number; devueltoUsd: number; monedaDistinta: boolean },
): Pick<SaldoDeLinea, "abonado" | "devuelto" | "saldo" | "sinSaldoPorque"> {
  if (sumas.monedaDistinta) return { abonado: 0, devuelto: 0, saldo: null, sinSaldoPorque: "moneda_distinta" };
  const devuelto = redondearUsd(sumas.devueltoUsd);
  const abonado = redondearUsd(sumas.abonadoUsd - devuelto);
  return { abonado, devuelto, saldo: Math.round((precio - abonado) * 100) / 100, sinSaldoPorque: null };
}

/** Suma decimal de abonos: cada lector decide su alcance y agrupa siempre por moneda. */
export function sumaDeAbonos() {
  return sql<string>`sum(${abonos.monto})`;
}
