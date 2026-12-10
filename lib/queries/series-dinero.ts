import { and, asc, eq, inArray, min } from "drizzle-orm";
import { db as dbDeLaApp } from "@/lib/db";
import { abonos, cohorts, deals } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { nombreDeMes } from "@/lib/series-pasos";
import { lineasVendidasDelRango, type Rango } from "@/lib/queries/dashboard";
import { filtroCaja, ventasDelAlcance } from "@/lib/queries/metricas-filtros";
import type { FiltrosDeSku } from "@/lib/queries/filtros-de-sku";
import { leerMetasDelMes } from "@/lib/queries/metas";
import { sumaDeAbonos } from "@/lib/queries/saldo";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { preciosDeReferenciaDeCiclos } from "@/lib/cohortes/precio-de-referencia";
import { metaCuposDelCicloSql } from "@/lib/cohortes/del-sku";
import { type FiltroDeCohorte, cohortesDelFiltro } from "@/lib/queries/deal-en-ciclo";

/** Lo que pasó cada día de una ventana: el insumo de toda gráfica de Dinero (ticket 370). */
export interface VentanaDeDinero {
  rango: Rango;
  /** Ventas (deals en Abonado o Completo) por el día de la venta. */
  cuposPorDia: Map<string, number>;
  /** Vendido (D-23): cada línea cuenta en su propio día. */
  usdPorDia: Map<string, number>;
  sinValorVendido: number;
  /**
   * Cupos con caja: cada deal con al menos un abono vigente en la ventana cuenta UNA vez, el día de su
   * primer abono de la ventana. Un cupo es un cupo: un segundo abono del mismo deal no suma otro.
   */
  cuposConAbonoPorDia: Map<string, number>;
  /** Lo que entró a caja por moneda y día de abono. Nunca se convierte. */
  cajaPorMoneda: Map<string, Map<string, number>>;
}

interface MetaDeSerie {
  etiqueta: string;
  cupos: number | null;
  /** Cupos × precio de la cohorte, la regla de `metas.ts`. */
  usd: number | null;
}

export interface SeriesDeDinero {
  programId: string;
  a: VentanaDeDinero;
  b: VentanaDeDinero | null;
  monedas: string[];
  meta: MetaDeSerie;
}

interface VentanaPedida {
  rango: Rango;
  cohorteId: FiltroDeCohorte;
}

/** Lo que A y B comparten: el programa, el closer y el SKU. La cohorte es de cada ventana. */
type BaseDeLaSerie = FiltrosDeSku & { programId: string; claveCloser: string | null };

const sumarEn = (mapa: Map<string, number>, clave: string, valor: number) =>
  mapa.set(clave, (mapa.get(clave) ?? 0) + valor);

async function leerVentana(
  db: Db,
  base: BaseDeLaSerie,
  { rango, cohorteId }: VentanaPedida,
): Promise<VentanaDeDinero> {
  const alcance = { ...base, rango, cohorteId };
  const ventasDelPeriodo = ventasDelAlcance(alcance, db).as("ventas_de_la_serie");
  const [ventas, lineas, caja, primerosAbonos] = await Promise.all([
    // El valor vendido del deal viaja en la misma lectura: es la alarma «sin valor vendido» de cada venta.
    db.select({ dealId: ventasDelPeriodo.dealId, dia: ventasDelPeriodo.dia, valorVendidoUsd: deals.valorVendidoUsd })
      .from(ventasDelPeriodo)
      .innerJoin(deals, and(eq(deals.id, ventasDelPeriodo.dealId), vigente(deals), incluyendoAnulados(ventasDelPeriodo))),
    lineasVendidasDelRango(alcance, db),
    db.select({ dia: abonos.fecha, moneda: abonos.moneda, total: sumaDeAbonos() })
      .from(abonos)
      .where(and(filtroCaja(alcance, db), vigente(abonos)))
      .groupBy(abonos.fecha, abonos.moneda),
    db.select({ dealId: abonos.dealId, dia: min(abonos.fecha) })
      .from(abonos)
      .where(and(filtroCaja(alcance, db), vigente(abonos)))
      .groupBy(abonos.dealId),
  ]);
  const cuposPorDia = new Map<string, number>();
  const usdPorDia = new Map<string, number>();
  let sinValorVendido = 0;
  for (const venta of ventas) {
    sumarEn(cuposPorDia, venta.dia, 1);
    if (venta.valorVendidoUsd === null) sinValorVendido += 1;
  }
  for (const linea of lineas) sumarEn(usdPorDia, linea.dia, linea.precio);
  const cuposConAbonoPorDia = new Map<string, number>();
  for (const fila of primerosAbonos) if (fila.dia) sumarEn(cuposConAbonoPorDia, fila.dia, 1);
  const cajaPorMoneda = new Map<string, Map<string, number>>();
  for (const fila of caja) {
    const dias = cajaPorMoneda.get(fila.moneda) ?? new Map<string, number>();
    sumarEn(dias, fila.dia, Number(fila.total));
    cajaPorMoneda.set(fila.moneda, dias);
  }
  return { rango, cuposPorDia, usdPorDia, sinValorVendido, cuposConAbonoPorDia, cajaPorMoneda };
}

/**
 * La meta que acompaña al título (ADR 0106): la de las cohortes elegidas (con varias, la suma), la del mes del
 * extremo final del periodo cuando no hay ninguna. Siempre del programa entero, nunca repartida entre closers.
 */
async function leerMeta(
  db: Db,
  { programId, cohorteId, hasta, hoy }: { programId: string; cohorteId: FiltroDeCohorte; hasta: string; hoy: string },
): Promise<MetaDeSerie> {
  if (cohorteId) {
    const elegidas = await db.select({ id: cohorts.id, codigo: cohorts.codigo, metaCupos: metaCuposDelCicloSql() })
      .from(cohorts)
      .where(and(inArray(cohorts.id, [...cohortesDelFiltro(cohorteId)]), eq(cohorts.programId, programId)))
      .orderBy(asc(cohorts.codigo));
    if (elegidas.length === 0) return { etiqueta: "Meta", cupos: null, usd: null };
    const precios = await preciosDeReferenciaDeCiclos(db, elegidas.map(({ id }) => id));
    // Sin el precio de una no hay meta en USD de la suma: un parcial se leería como la meta entera.
    const enUsd = elegidas.map(({ id, metaCupos }) => {
      const precio = precios.get(id) ?? null;
      return precio === null ? null : metaCupos * precio;
    });
    return {
      etiqueta: `Meta de ${elegidas.map(({ codigo }) => codigo).join(" + ")}`,
      cupos: elegidas.reduce((total, { metaCupos }) => total + metaCupos, 0),
      usd: enUsd.some((usd) => usd === null) ? null : enUsd.reduce<number>((total, usd) => total + (usd ?? 0), 0),
    };
  }
  const mes = (hasta < hoy ? hasta : hoy).slice(0, 7);
  const metas = await leerMetasDelMes(programId, mes, hoy, db);
  const etiqueta = `Meta de ${nombreDeMes(`${mes}-01`).toLowerCase()} · programa`;
  return metas.mesSinVentana
    ? { etiqueta, cupos: null, usd: null }
    : { etiqueta, cupos: metas.metaCupos, usd: metas.metaUsd };
}

/**
 * Lo que pasó cada día en el periodo elegido (A) y, si se pidió, en su comparación (B), cada uno con su
 * propia cohorte (C3 contra C2 al mismo día de venta). El eje X, el paso y la forma los decide quien pinta
 * con `lib/series-pasos.ts`: aquí no hay ningún número de meses.
 */
export async function leerSeriesDeDinero(
  entrada: BaseDeLaSerie & {
    a: VentanaPedida;
    b: VentanaPedida | null;
    hoy: string;
  },
  db: Db = dbDeLaApp,
): Promise<SeriesDeDinero> {
  const { programId, claveCloser, nombreDeSku, skuId } = entrada;
  const base = { programId, claveCloser, nombreDeSku, skuId };
  const [a, b, meta] = await Promise.all([
    leerVentana(db, base, entrada.a),
    entrada.b ? leerVentana(db, base, entrada.b) : Promise.resolve(null),
    leerMeta(db, { programId: entrada.programId, cohorteId: entrada.a.cohorteId, hasta: entrada.a.rango.hasta, hoy: entrada.hoy }),
  ]);
  const monedas = [...new Set([a, b].flatMap((ventana) => ventana ? [...ventana.cajaPorMoneda.keys()] : []))].sort();
  return { programId: entrada.programId, a, b, monedas, meta };
}
