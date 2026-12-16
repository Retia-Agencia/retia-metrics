import { cop, num, usd } from "@/lib/format";

/**
 * Cobrar un abono en pesos (ADR 0161). Módulo puro: lo importan el formulario (aviso en línea y botón deshabilitado) y
 * `registrarAbono` (la reja), así los dos dicen lo mismo. El monto en USD sigue siendo lo que cuenta; los pesos son lo que
 * dice el comprobante y solo se guardan y se muestran.
 */

/** Pesos por dólar que se aceptan. Fuera de este rango casi siempre faltan o sobran ceros al teclear los pesos. */
export const TASA_MINIMA_COP_POR_USD = 1_000;
export const TASA_MAXIMA_COP_POR_USD = 10_000;

/** Pesos enteros positivos, sin ceros a la izquierda, con los dígitos que caben en la columna (`numeric(14,2)`) con holgura. */
const MAX_DIGITOS_DE_PESOS = 12;
export const PATRON_DE_PESOS = new RegExp(`^[1-9]\\d{0,${MAX_DIGITOS_DE_PESOS - 1}}$`);

export function tasaImplicita(pesos: number, dolares: number): number | null {
  return pesos > 0 && dolares > 0 ? pesos / dolares : null;
}

/** `null` si la tasa que dejan los dos montos es razonable (o falta alguno: lo demás ya lo valida el formulario). */
export function avisoDeTasaImplicita(pesos: number, dolares: number): string | null {
  const tasa = tasaImplicita(pesos, dolares);
  if (tasa == null || (tasa >= TASA_MINIMA_COP_POR_USD && tasa <= TASA_MAXIMA_COP_POR_USD)) return null;
  return `${cop(pesos)} por ${usd(dolares)} dan ${num(tasa)} pesos por dólar, fuera del rango razonable (${num(TASA_MINIMA_COP_POR_USD)} a ${num(TASA_MAXIMA_COP_POR_USD)}). Revisa que no falten o sobren ceros.`;
}

/**
 * Lo que la gente teclea ("2.300.000", "$ 2,300,000", "2300000,50") como los dígitos de pesos enteros. Un último grupo de
 * uno o dos dígitos tras un separador son centavos y se descartan; uno de tres es un grupo de miles.
 */
export function digitosDePesos(texto: string): string {
  return texto.trim().replace(/[.,]\d{1,2}$/, "").replace(/\D/g, "");
}

/** El USD que corresponde a unos pesos a la TRM de la fecha, con dos decimales; `null` si no hay TRM o los pesos no sirven. */
export function usdSugeridoDePesos(pesos: number, trm: number | null | undefined): string | null {
  if (trm == null || trm <= 0 || !(pesos > 0)) return null;
  return (Math.round((pesos / trm) * 100) / 100).toFixed(2);
}
