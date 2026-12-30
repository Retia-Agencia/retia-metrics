import type { Agenda } from "./agenda-de-creador";
import { cuposPorDia, type RitmoDeEdicion } from "./capacidad-de-edicion";

/** Cómo está un día: completo, a medias, sin nada, o un día en que no toca. */
export type NivelDeDia = "lleno" | "medio" | "vacio" | "no_toca";

export const DIAS_DE_LA_TIRA = 7;

/** Lo que alcanza un creador en los próximos siete días: si hay qué editar y si hay qué publicar (ticket 588). Es el dibujo de las dos saludes. */
export function tirasDeLaSemana(cuenta: RitmoDeEdicion & { porEditar: number }, dias: Agenda<unknown>["dias"]) {
  const cupos = cuposPorDia(cuenta);
  let quedan = cuenta.porEditar;
  return dias.slice(0, DIAS_DE_LA_TIRA).map(({ dia, espacios }) => {
    const cupo = cupos.next().value?.cupo ?? 0;
    const edicion: NivelDeDia = cupo === 0 ? "no_toca" : quedan >= cupo ? "lleno" : quedan > 0 ? "medio" : "vacio";
    quedan = Math.max(quedan - cupo, 0);

    const suyos = espacios.filter(({ estado }) => estado !== "lo_sube_el_creador");
    const listos = suyos.filter(({ estado }) => estado === "publicada" || estado === "aprobada").length;
    const enCamino = suyos.filter(({ estado }) => estado === "en_camino").length;
    const parrilla: NivelDeDia = suyos.length === 0 ? "no_toca" : listos === suyos.length ? "lleno" : listos + enCamino > 0 ? "medio" : "vacio";
    return { dia, edicion, parrilla };
  });
}
