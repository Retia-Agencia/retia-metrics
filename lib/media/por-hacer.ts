import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { contarEdicion } from "./cargar-edicion";
import { grabacionesPorHacer } from "./cargar-grabaciones";
import { creadoresVisibles, type ActorDeMedia } from "./piezas";

export interface PorHacer {
  /** Por confirmar o a las que les falta la carpeta. */
  grabaciones: number;
  porEnviar: number;
  porAprobar: number;
}

/** Lo que espera a media en cada pestaña, sin filtros: dos consultas, una vez por pantalla. */
export async function cargarPorHacer(db: Db, actor: ActorDeMedia, hoy: string): Promise<PorHacer> {
  const ids = (await creadoresVisibles(actor, db)).map((creador) => creador.id);
  return unaVezPorSolicitud(db, claveDe("porHacerEnMedia", ids, hoy), async () => {
    const [grabaciones, edicion] = await Promise.all([grabacionesPorHacer(db, ids, hoy), contarEdicion(db, ids)]);
    return { grabaciones: grabaciones.length, ...edicion };
  });
}
