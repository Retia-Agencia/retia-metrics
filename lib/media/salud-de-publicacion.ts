import type { Agenda, LoQueFalta } from "./agenda-de-creador";

export interface SaludDePublicacion {
  /** El último día antes del primer hueco con todos sus videos; nulo si no hay ninguno. */
  hayHasta: string | null;
  /** El primer espacio de video que nadie llena a tiempo; nulo si están todos llenos hasta donde llega la agenda. */
  vacio: { dia: string; hora: string; falta: LoQueFalta } | null;
}

/** Salud de publicación de un creador (ADR 0164 punto 6). La agenda empieza hoy o antes: si no, el hueco no sería el primero. */
export function saludDePublicacion({ dias }: Agenda<unknown>): SaludDePublicacion {
  let hayHasta: string | null = null;
  for (const { dia, espacios } of dias) {
    for (const { hora, falta } of espacios) {
      if (falta) return { hayHasta, vacio: { dia, hora, falta } };
    }
    if (espacios.some(({ estado }) => estado === "publicada" || estado === "aprobada" || estado === "en_camino")) hayHasta = dia;
  }
  return { hayHasta, vacio: null };
}
