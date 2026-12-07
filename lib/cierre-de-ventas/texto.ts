import { diaDeLaSemana, sumarDias } from "@/lib/dias-habiles";
import { fecha, num } from "@/lib/format";

/**
 * El texto del cierre de ventas (ticket 509). Módulo PURO: recibe las cifras ya calculadas por `armar.ts` con las
 * funciones de las tarjetas de Comercial y solo las escribe. Formato de WhatsApp (`*negrita*`), corto, y sin un solo
 * dato de leads: conteos y el nombre del closer.
 */

/** Las cifras de un closer en un día: las de Comercial filtrado por ese closer y ese día de Bogotá. */
export interface LineaDeCloser {
  closer: string;
  citas: number;
  realizadas: number;
  /** Citas que ya debían ocurrir y siguen sin resultado: si es mayor que cero, Realizadas es parcial. */
  sinResultado: number;
  ventas: number;
}

export interface BloqueDelDia {
  dia: string;
  closers: LineaDeCloser[];
}

/** Los días que reporta el cierre pedido en `hoy`: el anterior; el lunes, sábado y domingo (en ese orden). */
export function diasDelCierre(hoy: string): string[] {
  return diaDeLaSemana(hoy) === 1 ? [sumarDias(hoy, -2), sumarDias(hoy, -1)] : [sumarDias(hoy, -1)];
}

const DIAS_DE_LA_SEMANA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"] as const;

const plural = (n: number, uno: string, varios: string) => `${num(n)} ${n === 1 ? uno : varios}`;

function linea(l: LineaDeCloser): string {
  const realizadas = plural(l.realizadas, "realizada", "realizadas")
    + (l.sinResultado > 0 ? ` (parcial: ${plural(l.sinResultado, "cita", "citas")} sin resultado)` : "");
  return `• ${l.closer}: ${plural(l.citas, "cita", "citas")} · ${realizadas} · ${plural(l.ventas, "venta", "ventas")}`;
}

export function textoDelCierre(programa: string, bloques: readonly BloqueDelDia[]): string {
  const partes = [`*Cierre de ventas · ${programa}*`];
  for (const bloque of bloques) {
    partes.push(`*${DIAS_DE_LA_SEMANA[diaDeLaSemana(bloque.dia)]} ${fecha(bloque.dia)}*\n${bloque.closers.map(linea).join("\n")}`);
  }
  partes.push("Cada closer: confirma o corrige tus cifras aquí en el grupo.");
  return partes.join("\n\n");
}
