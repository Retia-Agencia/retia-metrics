/**
 * Texto de la calidad del lead (ticket 358, DA-7). El valor es el que mando el formulario
 * (High, Mid, Low) y NO se traduce: el equipo lo usa asi. Sin dato, siempre «Sin calidad».
 * Lo usan la insignia y las celdas de tabla en texto plano, para que el vacio se vea igual.
 */
export const TEXTO_SIN_CALIDAD = "Sin calidad";

export function textoDeCalidad(calidad: string | null | undefined): string {
  return calidad?.trim() ? calidad : TEXTO_SIN_CALIDAD;
}
