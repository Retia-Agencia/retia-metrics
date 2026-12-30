import type { Agenda, LoQueFalta } from "./agenda-de-creador";

export interface SaludDePublicacion {
  /** El primer espacio de video que nadie llena a tiempo; nulo si están todos llenos hasta donde llega la agenda. */
  vacio: { dia: string; hora: string; falta: LoQueFalta } | null;
}

/** Salud de publicación de un creador (ADR 0164 punto 6). La agenda empieza hoy o antes: si no, el hueco no sería el primero. */
export function saludDePublicacion({ dias }: Agenda<unknown>): SaludDePublicacion {
  for (const { dia, espacios } of dias) {
    for (const { hora, falta } of espacios) {
      if (falta) return { vacio: { dia, hora, falta } };
    }
  }
  return { vacio: null };
}
