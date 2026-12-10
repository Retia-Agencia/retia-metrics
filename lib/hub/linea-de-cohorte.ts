import { fechaCorta, NOMBRES_DE_MES } from "@/lib/format";
import type { PeriodoResuelto } from "@/lib/periodo";

/** El periodo dicho como complemento de frase: "en octubre", "hoy", "entre el 1-oct y el 9-oct". */
function periodoEnFrase(periodo: PeriodoResuelto): string {
  const { a, preset } = periodo;
  if (preset === "hoy") return "hoy";
  if (preset === "ayer") return "ayer";
  if (preset === "esta_semana") return "esta semana";
  if (preset === "semana_pasada") return "la semana pasada";
  if (preset === "desde_el_inicio") return "desde el inicio";
  if ((preset === "este_mes" || preset === "mes_pasado") && a.desde.slice(0, 7) === a.hasta.slice(0, 7)) {
    return `en ${NOMBRES_DE_MES[Number(a.desde.slice(5, 7)) - 1]}`;
  }
  return a.desde === a.hasta ? `el ${fechaCorta(a.desde)}` : `entre el ${fechaCorta(a.desde)} y el ${fechaCorta(a.hasta)}`;
}

/**
 * Un periodo sin actividad: se dice, no se pinta una pantalla de ceros (regla del vacío, N5). Con closer o SKU el vacío es
 * de esos filtros, no de la cohorte ni del programa.
 */
export function fraseSinActividad(codigoDeLaCohorte: string | null, periodo: PeriodoResuelto, conOtrosFiltros: boolean): string {
  const cuando = periodoEnFrase(periodo);
  if (conOtrosFiltros) return `No hubo actividad ${cuando} con estos filtros. Quita un filtro o elige otro periodo.`;
  return `No hubo actividad ${cuando} en ${codigoDeLaCohorte ?? "el programa"}. Elige otro periodo.`;
}
