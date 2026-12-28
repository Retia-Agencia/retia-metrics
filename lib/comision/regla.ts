import { sumarDias, ultimoDiaDelMes } from "@/lib/dias-habiles";
import { monto, pctDePuntos } from "@/lib/format";

/**
 * Cómo se calcula la comisión de un closer (ADR 0165): la única copia de la cuenta. Puro, sin base. Los datos los lee
 * `lib/queries/comision.ts`; ninguna pantalla ni herramienta multiplica por el porcentaje por su lado
 * (`tests/comision-centralizada.test.ts`).
 */

export const MONEDAS_DEL_FIJO = ["USD", "COP"] as const;
export type MonedaDelFijo = (typeof MONEDAS_DEL_FIJO)[number];

export interface ReglaDeComision {
  id: string;
  userId: string;
  /** Primer día del primer mes que rige, 'YYYY-MM-01'. */
  vigenteDesde: string;
  /** En puntos: 10 es 10 %. Nulo: la regla es solo fija y lo recaudado no paga. */
  porcentaje: number | null;
  fijoMensual: number | null;
  fijoMoneda: MonedaDelFijo | null;
}

export const NOMBRE_DE_MODALIDAD = {
  fijo: "Fijo",
  variable: "Variable",
  fijo_y_variable: "Fijo + variable",
} as const;
export type ModalidadDeComision = keyof typeof NOMBRE_DE_MODALIDAD;

/** La modalidad se deriva de lo que la regla trae; no se guarda. */
export function modalidadDe(regla: Pick<ReglaDeComision, "porcentaje" | "fijoMensual">): ModalidadDeComision {
  if (regla.fijoMensual === null) return "variable";
  return regla.porcentaje === null ? "fijo" : "fijo_y_variable";
}

/** «Fijo + variable: 10 % de lo recaudado más USD 500,00 al mes». */
export function reglaEnPalabras(regla: Pick<ReglaDeComision, "porcentaje" | "fijoMensual" | "fijoMoneda">): string {
  const partes = [
    regla.porcentaje !== null && `${pctDePuntos(regla.porcentaje)} de lo recaudado`,
    regla.fijoMensual !== null && regla.fijoMoneda && `${monto(regla.fijoMensual, regla.fijoMoneda)} al mes`,
  ].filter(Boolean);
  return `${NOMBRE_DE_MODALIDAD[modalidadDe(regla)]}: ${partes.join(" más ")}`;
}

/** La regla que rige un mes ('YYYY-MM'): la más reciente que ya empezó. Recibe las reglas de UNA persona en UN programa. */
export function reglaDelMes<R extends Pick<ReglaDeComision, "vigenteDesde">>(reglas: readonly R[], mes: string): R | null {
  return reglas.reduce<R | null>((rige, regla) =>
    regla.vigenteDesde.slice(0, 7) <= mes && (rige === null || regla.vigenteDesde > rige.vigenteDesde) ? regla : rige, null);
}

/**
 * La comisión de lo recaudado en una línea, a centavos. En enteros (centavos × centésimas de punto) para que un medio
 * centavo no dependa del punto flotante; simétrica, así que una devolución total resta justo lo que pagó su abono.
 */
export function comisionDe(recaudadoUsd: number, porcentaje: number): number {
  const exacta = Math.abs(Math.round(recaudadoUsd * 100) * Math.round(porcentaje * 100)) / 10_000;
  return Math.sign(recaudadoUsd) * Math.round(exacta) / 100 + 0;
}

/** Por qué una línea no suma comisión. Solo `sku_no_paga` es un cero conocido; las demás no se pueden calcular. */
export type MotivoSinComision = "sku_no_paga" | "otra_moneda" | "sin_dueno" | "sin_regla";

/** La comisión de lo que se movió en una línea durante un mes, o por qué no la tiene. */
export function comisionDelMovimiento({ recaudado, moneda, pagaComision, duenoId, regla }: {
  recaudado: number;
  moneda: string;
  pagaComision: boolean;
  duenoId: string | null;
  /** La que rige el mes del movimiento para el dueño del deal. */
  regla: Pick<ReglaDeComision, "porcentaje"> | null;
}): { porcentaje: number | null; comisionUsd: number | null; motivo: MotivoSinComision | null } {
  if (!pagaComision) return { porcentaje: null, comisionUsd: 0, motivo: "sku_no_paga" };
  const sinCalcular = (motivo: MotivoSinComision) => ({ porcentaje: null, comisionUsd: null, motivo });
  if (moneda !== "USD") return sinCalcular("otra_moneda");
  if (duenoId === null) return sinCalcular("sin_dueno");
  if (regla === null) return sinCalcular("sin_regla");
  const porcentaje = regla.porcentaje ?? 0;
  return { porcentaje, comisionUsd: comisionDe(recaudado, porcentaje), motivo: null };
}

/**
 * El fijo que se causa en un rango, por moneda: entero por cada día 1 de mes que cae dentro, con la regla de ese mes. Por eso
 * dos rangos seguidos suman lo mismo que el rango completo. Recibe las reglas de UNA persona en UN programa.
 */
export function fijoCausado(reglas: readonly ReglaDeComision[], rango: { desde: string; hasta: string }): Record<MonedaDelFijo, number> {
  const total: Record<MonedaDelFijo, number> = { USD: 0, COP: 0 };
  if (!reglas.some((regla) => regla.fijoMensual !== null)) return total;
  const primera = reglas.reduce((antes, regla) => (regla.vigenteDesde < antes ? regla.vigenteDesde : antes), reglas[0].vigenteDesde);
  const desde = rango.desde > primera ? rango.desde : primera;
  const mesSiguiente = (dia: string) => sumarDias(ultimoDiaDelMes(dia), 1);
  for (let dia = desde.endsWith("-01") ? desde : mesSiguiente(desde); dia <= rango.hasta; dia = mesSiguiente(dia)) {
    const regla = reglaDelMes(reglas, dia.slice(0, 7));
    if (regla?.fijoMensual != null && regla.fijoMoneda) total[regla.fijoMoneda] += regla.fijoMensual;
  }
  return total;
}

/** Suma a centavos lo que sí se pudo calcular; `null` si había algo y nada se pudo (un hueco no es un cero). */
export function sumarLoCalculable(valores: readonly (number | null)[]): number | null {
  const conocidos = valores.filter((valor) => valor !== null);
  if (valores.length > 0 && conocidos.length === 0) return null;
  return Math.round(conocidos.reduce((suma, valor) => suma + valor, 0) * 100) / 100;
}

/** El total a pagar en USD: variable más fijo en USD. Un fijo en pesos se muestra al lado y nunca entra aquí. */
export function totalAPagarUsd({ variableUsd, fijoUsd }: { variableUsd: number | null; fijoUsd: number }): number | null {
  return sumarLoCalculable(fijoUsd === 0 ? [variableUsd] : [variableUsd, fijoUsd]);
}
