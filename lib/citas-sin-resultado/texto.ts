import { fecha, fechaHoraEnBogota } from "@/lib/format";
import { nombreDePila } from "@/lib/pendientes-de-closer/texto";

/** Los textos de los avisos de citas sin resultado (ticket 587), en formato de WhatsApp. Módulo puro. */

const MAXIMO_DE_DESTACADAS = 15;

export function textoDeCitaTerminada(datos: {
  closer: string;
  programa: string;
  nombreLead: string | null;
  hora: Date;
  enlace: string;
}): string {
  return [
    `⏱️ *Cita sin resultado · ${datos.programa}*`,
    `${nombreDePila(datos.closer)}, ¿cómo terminó tu cita?`,
    datos.nombreLead?.trim() || "Sin nombre",
    `🗓️ ${fechaHoraEnBogota(datos.hora)}`,
    `Marca el resultado aquí: ${datos.enlace}`,
  ].join("\n");
}

export interface CitaAtrasada {
  programa: string;
  closer: string | null;
  nombreLead: string | null;
  hora: Date;
  enlace: string;
  /** Cumplió el día sin marcar desde el último corte. */
  nueva: boolean;
}

const SIN_CLOSER = "Sin closer";

function contar<T>(elementos: readonly T[], clave: (elemento: T) => string): [string, T[]][] {
  return [...Map.groupBy(elementos, clave)].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "es"));
}

/** `citas` de la más vieja a la más nueva; `inboxes` es el enlace donde se marcan las de cada programa. */
export function textoDelResumen(desde: string, citas: readonly CitaAtrasada[], inboxes: ReadonlyMap<string, string>): string {
  const lineas = ["📋 *Citas sin resultado hace más de 24 horas*", `Total desde el ${fecha(desde)}: ${citas.length}`];
  for (const [programa, delPrograma] of contar(citas, (c) => c.programa)) {
    lineas.push("", `*${programa}*: ${delPrograma.length}`);
    for (const [closer, delCloser] of contar(delPrograma, (c) => c.closer ?? SIN_CLOSER)) {
      lineas.push(`• ${closer}: ${delCloser.length}`);
    }
    lineas.push(`Ver: ${inboxes.get(programa)}`);
  }
  const nuevas = citas.filter((c) => c.nueva);
  if (nuevas.length > 0) {
    lineas.push("", `🆕 *Cumplieron el día desde el último corte: ${nuevas.length}*`);
    for (const cita of nuevas.slice(0, MAXIMO_DE_DESTACADAS)) {
      lineas.push(
        `• ${cita.nombreLead?.trim() || "Sin nombre"} · ${cita.closer ?? SIN_CLOSER} · ${fechaHoraEnBogota(cita.hora)}`,
        `  ${cita.enlace}`,
      );
    }
    const resto = nuevas.length - MAXIMO_DE_DESTACADAS;
    if (resto > 0) lineas.push(`y ${resto} más.`);
  }
  return lineas.join("\n");
}
