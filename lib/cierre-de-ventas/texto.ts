import { diaDeLaSemana, esDiaHabil, sumarDias } from "@/lib/dias-habiles";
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

/** Un día que revisa el cierre. El hábil sale siempre (con «Sin actividad» si no hubo nada); el fin de semana, solo con actividad. */
export interface DiaDelCierre {
  dia: string;
  siempre: boolean;
}

/**
 * Los días que revisa el cierre pedido en `hoy`, en orden: del día hábil anterior hasta ayer. El cierre sale solo en días
 * hábiles (Mani, 14-dic), así que sábado y domingo no revisan nada y el lunes revisa viernes, sábado y domingo. Juanito
 * lo pide todos los días; esta regla es la que decide.
 */
export function diasDelCierre(hoy: string): DiaDelCierre[] {
  if (!esDiaHabil(hoy)) return [];
  const dias: DiaDelCierre[] = [];
  for (let dia = sumarDias(hoy, -1); ; dia = sumarDias(dia, -1)) {
    const habil = esDiaHabil(dia);
    dias.unshift({ dia, siempre: habil });
    if (habil) return dias;
  }
}

const DIAS_DE_LA_SEMANA = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"] as const;

const plural = (n: number, uno: string, varios: string) => `${num(n)} ${n === 1 ? uno : varios}`;

function linea(l: LineaDeCloser): string {
  const realizadas = plural(l.realizadas, "realizada", "realizadas")
    + (l.sinResultado > 0 ? ` (parcial: ${plural(l.sinResultado, "cita", "citas")} sin resultado)` : "");
  return `• ${l.closer}: ${plural(l.citas, "cita", "citas")} · ${realizadas} · ${plural(l.ventas, "venta", "ventas")}`;
}

const nombreDelDia = (dia: string) => `${DIAS_DE_LA_SEMANA[diaDeLaSemana(dia)]} ${fecha(dia)}`;

function enumerar(partes: readonly string[]): string {
  return partes.length < 2 ? partes.join("") : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`;
}

/** `revisados` son todos los días que miró el cierre; `bloques`, los que se muestran (un bloque sin closers dice «Sin actividad»). */
export function textoDelCierre(programa: string, revisados: readonly string[], bloques: readonly BloqueDelDia[]): string {
  const rotulo = revisados.length === 1 ? "Día revisado" : "Días revisados";
  const partes = [
    `*Cierre de ventas · ${programa}*\n_${rotulo}: ${enumerar(revisados.map((dia) => nombreDelDia(dia).toLowerCase()))}_`,
  ];
  for (const bloque of bloques) {
    const cuerpo = bloque.closers.length > 0 ? bloque.closers.map(linea).join("\n") : "Sin actividad";
    partes.push(`*${nombreDelDia(bloque.dia)}*\n${cuerpo}`);
  }
  return partes.join("\n\n");
}
