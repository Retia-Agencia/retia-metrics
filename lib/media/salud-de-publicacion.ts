import type { Agenda, EspacioAgendado } from "./agenda-de-creador";

export interface PrimerEspacioVacio<P> {
  dia: string;
  espacio: EspacioAgendado<P>;
  /** `edicion`: hay crudos que le sirven y no alcanzan a salir, así que grabar más no lo arregla. */
  causa: "edicion" | "grabacion";
}

/**
 * Salud de publicación de un creador (ADR 0164 punto 6): el primer espacio de video que nadie llena. `null`: están todos llenos
 * hasta donde llega la agenda, que debe empezar hoy o antes para que «primero» sea cierto.
 */
export function primerEspacioVacio<P>({ dias }: Agenda<P>): PrimerEspacioVacio<P> | null {
  for (const { dia, espacios } of dias) {
    const espacio = espacios.find(({ estado }) => estado === "vacio");
    if (espacio) return { dia, espacio, causa: espacio.esperaEdicion ? "edicion" : "grabacion" };
  }
  return null;
}
