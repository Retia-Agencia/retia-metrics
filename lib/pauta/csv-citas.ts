import { celdaCsv } from "@/lib/deals/csv-deals";
import { fechaHoraEnBogota } from "@/lib/format";
import type { VistaRoasDePauta } from "@/lib/queries/roas-de-pauta";

export const COLUMNAS_CSV_CITAS_PAUTA = ["fecha_hora_bogota", "resultado", "campana", "conjunto", "anuncio", "canal"] as const;

/** CSV deliberadamente anónimo: el tipo no acepta ninguna columna de persona o deal. */
export function csvDeCitasPauta(vista: VistaRoasDePauta): string {
  const filas = vista.envios.flatMap((envio) => envio.citas.map((cita) => [
    fechaHoraEnBogota(cita.fecha), cita.resultado, envio.campanaNombre ?? "Sin campaña de Meta",
    envio.conjuntoNombre ?? "Sin conjunto identificado", envio.anuncioNombre ?? "Anuncio sin identificar", envio.canal,
  ]));
  const datos = filas.map((fila) => fila.map(celdaCsv).join(","));
  return `\uFEFF${[COLUMNAS_CSV_CITAS_PAUTA.join(","), ...datos].join("\r\n")}\r\n`;
}
