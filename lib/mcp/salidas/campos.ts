import { z } from "zod";
import { estaRegistrada, fichaDe, type CriterioDeCloser, type MonedaDeMetrica, type UnidadDeMetrica } from "@/lib/metricas/registro";
import { definicion, nombreCorto, nombreLargo, type ClaveDeMetrica } from "@/lib/vocabulario-metricas";

type DatosDeCampo = {
  unidad: UnidadDeMetrica;
  monedas: readonly MonedaDeMetrica[];
};

function datosDe(clave: ClaveDeMetrica, sinFicha: DatosDeCampo): DatosDeCampo {
  if (estaRegistrada(clave)) {
    const ficha = fichaDe(clave);
    return { unidad: ficha.unidad, monedas: ficha.monedas };
  }
  return sinFicha;
}

export function descripcionDeMetrica(clave: ClaveDeMetrica): string {
  return `${nombreLargo(clave)}: ${definicion(clave)}`;
}

export function campoDeMetrica(clave: ClaveDeMetrica, sinFicha: DatosDeCampo) {
  const { unidad, monedas } = datosDe(clave, sinFicha);
  const moneda = monedas.length === 0
    ? {}
    : { moneda: z.enum(monedas.map((valor) => valor.toUpperCase()) as [string, ...string[]]).describe("Moneda de la cifra.") };
  return z.object({
    valor: z.number().nullable().describe("Valor de la cifra; null significa que no se puede calcular."),
    unidad: z.literal(unidad).describe("Unidad en que se expresa la cifra."),
    ...moneda,
  }).strict().describe(descripcionDeMetrica(clave));
}

export function campoPorMoneda(clave: ClaveDeMetrica, sinFicha: DatosDeCampo) {
  const { monedas } = datosDe(clave, sinFicha);
  const moneda = monedas.length > 0
    ? z.enum(monedas.map((valor) => valor.toUpperCase()) as [string, ...string[]])
    : z.string().min(3).max(3);
  return z.object({
    moneda: moneda.describe("Moneda del total, sin conversiones."),
    total: z.number().describe(descripcionDeMetrica(clave)),
  }).strict().describe(descripcionDeMetrica(clave));
}

export function campoDeTasa(clave: ClaveDeMetrica) {
  return z.object({
    valor: z.number().nullable().describe("Proporción entre 0 y 1; null significa que no se puede calcular."),
    cobertura: z.number().nullable().describe("Proporción entre 0 y 1 de los datos necesarios que sí están cubiertos."),
    parcial: z.boolean().describe("Indica que la tasa se calculó con cobertura incompleta."),
  }).strict().describe(descripcionDeMetrica(clave));
}

export const TEXTO_DE_CRITERIO_DE_CLOSER: Record<CriterioDeCloser, string> = {
  quien_tomo_la_llamada: "quien tomó la llamada",
  dueno_del_deal: "el dueño del deal",
  quien_registro_el_abono: "quien registró el abono o la devolución",
};

/**
 * `criterio_de_closer` de una salida con varias cifras (557): cada criterio con las cifras que lo usan, leído de la ficha
 * de cada una. Dos cifras del mismo closer pueden no cuadrar porque se atribuyen distinto.
 */
export function criterioDeCloserDeCifras(claves: readonly ClaveDeMetrica[]): string {
  const porCriterio = new Map<CriterioDeCloser, string[]>();
  for (const clave of claves) {
    const criterio = estaRegistrada(clave) ? fichaDe(clave).criterioDeCloser : undefined;
    if (criterio) porCriterio.set(criterio, [...(porCriterio.get(criterio) ?? []), nombreCorto(clave)]);
  }
  return [...porCriterio].map(([criterio, nombres]) => `${nombres.join(", ")}: ${TEXTO_DE_CRITERIO_DE_CLOSER[criterio]}`).join("; ") + ".";
}

/** Lo abonado de más en las ventas elegidas: cierra `vendido = recaudado + por_cobrar − sobrepago` (`dineroDeVentas`). */
export const campoSobrepago = z.object({
  valor: z.number().describe("Lo recaudado por encima del valor vendido, sumado venta por venta."),
  unidad: z.literal("dinero").describe("Unidad en que se expresa la cifra."),
  moneda: z.literal("USD").describe("Moneda de la cifra."),
}).strict().describe("Sobrepago de las ventas elegidas: no resta deuda a otra venta, así que Vendido = Recaudado + Por cobrar − Sobrepago.");
