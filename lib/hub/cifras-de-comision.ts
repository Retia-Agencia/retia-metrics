/**
 * Hub › Dinero › Comisión por closer (527): la comisión de cada closer como Cifra, con sus líneas detrás.
 *
 * Recibe lo que el servidor YA leyó con `lineasDeComisionPorCloser` (y sumó con `comisionDeCloser`) y lo vuelve
 * `CifraDeMetrica`. No consulta la base ni recalcula: la cifra y sus líneas salen de la misma lectura (ADR 0067).
 * Lo que se audita: una línea vendida SIN abono propio sigue pagando comisión (la regla no cambia) y se marca para
 * que gerencia revise si el SKU de verdad se vendió o quedó olvidado en el deal.
 *
 * Módulo PURO.
 */
import { num } from "@/lib/format";
import { enCurso, filtrosDelHub, periodoEnPalabras, type ContextoDelHub } from "@/lib/hub/contexto-de-cifras";
import { armarCifra, type CifraDeMetrica, type ExplicacionDeConcepto } from "@/lib/metricas/cifra";
import type { ComisionDeCloser, DealDeComision, LineasDeComisionDeCloser } from "@/lib/queries/comision";

/** Un closer con sus líneas y su suma, como lo entrega el cargador del Hub. */
export type AuditoriaDeComisionDeCloser = LineasDeComisionDeCloser & ComisionDeCloser;

export interface FilaDeComisionPorCloser {
  clave: string;
  closer: string;
  comision: CifraDeMetrica;
  ventasSinComision: number;
  /** Líneas vendidas sin abono propio que cuelgan del abono de otra línea del deal: lo que gerencia revisa. */
  lineasSinAbonoPropio: number;
  deals: DealDeComision[];
}

export function lineasSinAbonoPropio(deals: readonly DealDeComision[]): number {
  return deals.reduce((total, deal) => total + deal.lineas.filter((linea) => linea.sinAbonoPropio).length, 0);
}

/** Por qué la lista puede mostrar líneas con comisión que el total no suma: una línea sin % deja fuera a toda su venta. */
export function notasDeVentasSinComision(ventas: number): Array<readonly [string, string]> {
  if (ventas === 0) return [];
  return [["Ventas sin comisión calculada", `${num(ventas)} ${ventas === 1 ? "venta no suma" : "ventas no suman"}: alguna de sus líneas vendidas no tenía % de comisión en su SKU.`]];
}

export function cifrasDeComisionPorCloser({ closers, explicacion, contexto }: {
  closers: readonly AuditoriaDeComisionDeCloser[];
  explicacion: ExplicacionDeConcepto;
  contexto: ContextoDelHub;
}): FilaDeComisionPorCloser[] {
  return closers.map((closer) => {
    const nombre = closer.closerId ?? "Sin dueño";
    const sinAbono = lineasSinAbonoPropio(closer.deals);
    const notas = notasDeVentasSinComision(closer.ventasSinComision);
    if (sinAbono > 0) {
      notas.push(["A revisar", `${num(sinAbono)} ${sinAbono === 1 ? "línea vendida no tiene" : "líneas vendidas no tienen"} un abono propio: cuentan porque su deal ya tiene otro abono. Revisa que ese SKU sí se haya vendido.`]);
    }
    return {
      clave: closer.userId ?? `sin-dueno:${nombre}`,
      closer: nombre,
      comision: armarCifra({
        concepto: "comision",
        explicacion,
        valor: closer.comisionUsd,
        periodo: periodoEnPalabras(contexto),
        filtros: filtrosDelHub(contexto, nombre),
        enCurso: enCurso(contexto),
        notas,
      }),
      ventasSinComision: closer.ventasSinComision,
      lineasSinAbonoPropio: sinAbono,
      deals: closer.deals,
    };
  });
}
