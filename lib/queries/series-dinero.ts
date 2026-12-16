import { and, asc, eq, inArray, min } from "drizzle-orm";
import { db as dbDeLaApp } from "@/lib/db";
import { abonos, cohorts } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { nombreDeMes } from "@/lib/series-pasos";
import { lineasVendidasDelRango, type Rango } from "@/lib/queries/dashboard";
import { filtroCaja } from "@/lib/queries/metricas-filtros";
import type { FiltrosDeSku } from "@/lib/queries/filtros-de-sku";
import { armarMetasDelMes, leerCohortesParaMetas, leerMetasDelMes, type CohorteParaMetas } from "@/lib/queries/metas";
import { diasDelRango, esperadoLineal, sumarDias, ultimoDiaDelMes } from "@/lib/dias-habiles";
import { sumaDeAbonos } from "@/lib/queries/saldo";
import { vigente } from "@/lib/queries/vigente";
import { preciosDeReferenciaDeCiclos } from "@/lib/cohortes/precio-de-referencia";
import { metaCuposDelCicloSql } from "@/lib/cohortes/del-sku";
import { type FiltroDeCohorte, cohortesDelFiltro } from "@/lib/queries/deal-en-ciclo";

/** Lo que pasó cada día de una ventana: el insumo de toda gráfica de Dinero (ticket 370). */
export interface VentanaDeDinero {
  rango: Rango;
  /** Cupos vendidos: cada línea que ocupa un cupo, en su propio día (ADR 0159). */
  cuposPorDia: Map<string, number>;
  /** El Vendido de esos mismos cupos, en el día de cada uno: un 1:1 no suma, porque no está en su lista. Es el detalle de Cupos, no el Vendido. */
  usdPorDia: Map<string, number>;
  /** Vendido: el precio de TODAS las líneas vendidas, con o sin cupo, en el día de cada una (la suma de `dineroDeVentas`). */
  vendidoPorDia: Map<string, number>;
  /**
   * Ventas con caja: cada deal con al menos un abono vigente en la ventana cuenta UNA vez, el día de su
   * primer abono de la ventana. Un segundo abono del mismo deal no suma otra.
   */
  ventasConAbonoPorDia: Map<string, number>;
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
  const [lineas, caja, primerosAbonos] = await Promise.all([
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
  const vendidoPorDia = new Map<string, number>();
  for (const linea of lineas) {
    sumarEn(vendidoPorDia, linea.dia, linea.precio);
    if (!linea.cuentaComoCupo) continue;
    sumarEn(usdPorDia, linea.dia, linea.precio);
    sumarEn(cuposPorDia, linea.dia, 1);
  }
  for (const [dia, valor] of vendidoPorDia) vendidoPorDia.set(dia, Math.round(valor * 100) / 100);
  const ventasConAbonoPorDia = new Map<string, number>();
  for (const fila of primerosAbonos) if (fila.dia) sumarEn(ventasConAbonoPorDia, fila.dia, 1);
  const cajaPorMoneda = new Map<string, Map<string, number>>();
  for (const fila of caja) {
    const dias = cajaPorMoneda.get(fila.moneda) ?? new Map<string, number>();
    sumarEn(dias, fila.dia, Number(fila.total));
    cajaPorMoneda.set(fila.moneda, dias);
  }
  return { rango, cuposPorDia, usdPorDia, vendidoPorDia, ventasConAbonoPorDia, cajaPorMoneda };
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

/** Por qué una unidad del ritmo no se dibuja. Cada una es una frase distinta en la tarjeta. */
export type RazonSinRitmo =
  | "closer_elegido"
  | "sku_elegido"
  | "varias_cohortes"
  | "sin_ventana"
  | "sin_meta"
  | "sin_precio";

/** Lo esperado por día en una unidad: un valor por día hasta hoy (después no hay punto), o la razón de no haberlo. */
export type LineaDeRitmo = { porDia: Map<string, number>; razon: null } | { porDia: null; razon: RazonSinRitmo };

export interface RitmoEsperado {
  cupos: LineaDeRitmo;
  /** Lo esperado en cupos por el precio de referencia de cada cohorte, la regla de `vamos-a-llegar.ts`. */
  usd: LineaDeRitmo;
}

const sinRitmo = (razon: RazonSinRitmo): RitmoEsperado => ({
  cupos: { porDia: null, razon },
  usd: { porDia: null, razon },
});

const mesDe = (dia: string) => dia.slice(0, 7);

/** Cada mes de `desde` a `hasta`, como `AAAA-MM`; vacío si `hasta` queda antes. */
function mesesDe(desde: string, hasta: string): string[] {
  const meses: string[] = [];
  for (let mes = mesDe(desde); mes <= mesDe(hasta); mes = mesDe(sumarDias(ultimoDiaDelMes(mes), 1))) meses.push(mes);
  return meses;
}

/**
 * El ritmo esperado de cada día del periodo, sin base ni reloj. El valor de un día es lo esperado a ese día menos lo esperado
 * al día anterior al inicio: empieza en cero como la serie, y un periodo de varios meses suma la parte de cada mes. Con una
 * cohorte es `esperadoLineal` de su ventana; sin cohorte, lo esperado de `armarMetasDelMes` mes por mes, así que el de hoy es
 * el de Objetivos. No pasa de hoy. La meta es del programa (ADR 0023): con closer, SKU o varias cohortes no hay ritmo.
 */
export function armarRitmoEsperado(args: {
  rango: Rango;
  hoy: string;
  cohortes: readonly CohorteParaMetas[];
  cohortesElegidas: readonly string[];
  closerElegido: boolean;
  skuElegido: boolean;
}): RitmoEsperado {
  const { rango, hoy, cohortes, cohortesElegidas } = args;
  if (args.closerElegido) return sinRitmo("closer_elegido");
  if (args.skuElegido) return sinRitmo("sku_elegido");
  if (cohortesElegidas.length > 1) return sinRitmo("varias_cohortes");

  const elegida = cohortesElegidas.length === 1 ? cohortes.find(({ id }) => id === cohortesElegidas[0]) : undefined;
  if (cohortesElegidas.length === 1 && !elegida) return sinRitmo("sin_ventana");
  const ventana = (cohorte: CohorteParaMetas) => cohorte.fechaInicioVentas && cohorte.fechaCierreVentas
    ? { inicio: cohorte.fechaInicioVentas, cierre: cohorte.fechaCierreVentas }
    : null;
  /** Lo esperado por cohorte al cierre de `dia`, acumulado desde el primer mes del periodo. */
  const esperadoPorCohorte = (dia: string): Map<string, number> => {
    const esperado = new Map<string, number>();
    if (elegida) {
      const v = ventana(elegida);
      if (v) esperado.set(elegida.id, esperadoLineal({ meta: elegida.metaCupos, ...v, hasta: dia }));
      return esperado;
    }
    for (const mes of mesesDe(rango.desde, dia)) {
      for (const fila of armarMetasDelMes({ cohortes, cupos: [], mes, hoy: dia }).filas) {
        esperado.set(fila.cohorteId, (esperado.get(fila.cohorteId) ?? 0) + fila.esperado);
      }
    }
    return esperado;
  };

  const conVentana = (elegida ? [elegida] : cohortes).filter((cohorte) => {
    const v = ventana(cohorte);
    return v !== null && v.inicio <= rango.hasta && v.cierre >= rango.desde;
  });
  if (conVentana.length === 0) return sinRitmo("sin_ventana");
  if (!conVentana.some((cohorte) => cohorte.metaCupos > 0)) return sinRitmo("sin_meta");

  const base = esperadoPorCohorte(sumarDias(rango.desde, -1));
  const cupos = new Map<string, number>();
  const usd = new Map<string, number>();
  const aportan = new Set<string>();
  for (const dia of diasDelRango(rango.desde, rango.hasta < hoy ? rango.hasta : hoy)) {
    let enCupos = 0;
    let enUsd = 0;
    for (const [id, acumulado] of esperadoPorCohorte(dia)) {
      const parte = acumulado - (base.get(id) ?? 0);
      if (parte > 0) aportan.add(id);
      enCupos += parte;
      enUsd += parte * (cohortes.find((cohorte) => cohorte.id === id)?.precioUsd ?? 0);
    }
    cupos.set(dia, enCupos);
    usd.set(dia, enUsd);
  }
  const sinPrecio = [...aportan].some((id) => cohortes.find((cohorte) => cohorte.id === id)?.precioUsd == null);
  return {
    cupos: { porDia: cupos, razon: null },
    usd: sinPrecio ? { porDia: null, razon: "sin_precio" } : { porDia: usd, razon: null },
  };
}

/** Lee las cohortes (sin ventas) solo si el ritmo puede existir, y arma el ritmo de la ventana A. */
export async function leerRitmoEsperado(
  entrada: {
    programId: string;
    rango: Rango;
    cohorteId: FiltroDeCohorte;
    claveCloser: string | null;
    nombreDeSku?: string | null;
    skuId?: string | null;
    hoy: string;
  },
  db: Db = dbDeLaApp,
): Promise<RitmoEsperado> {
  const cohortesElegidas = cohortesDelFiltro(entrada.cohorteId);
  const filtros = {
    closerElegido: entrada.claveCloser !== null,
    skuElegido: Boolean(entrada.nombreDeSku || entrada.skuId),
  };
  const sinLectura = filtros.closerElegido || filtros.skuElegido || cohortesElegidas.length > 1;
  const cohortes = sinLectura ? [] : await leerCohortesParaMetas(db, entrada.programId);
  return armarRitmoEsperado({ rango: entrada.rango, hoy: entrada.hoy, cohortes, cohortesElegidas, ...filtros });
}
