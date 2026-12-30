import type { Rol } from "@/lib/auth/roles";
import { inArray } from "drizzle-orm";
import { capacidadesDeEdicion } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { creadoresConSusLinks, leerBaseDeMedia, opcionesDeMedia } from "./cargar-datos";
import { capacidadesDeLaVista, leerCapacidades } from "./cargar-edicion";
import { tiposEnUso } from "./catalogo-de-tipos";
import { editoresActivos } from "./editores";
import { leerReglas } from "./reglas-de-parrilla";

/** Media › Ajustes (ticket 588): creadores, cuánto edita cada quien, tipos de contenido y tiempos. */
export async function cargarAjustes(db: Db, { userId, rol, hoy }: { userId: string; rol: Rol; hoy: string }) {
  const base = await leerBaseDeMedia(db, { id: userId, rol });
  const activos = base.creadores.filter((creador) => creador.activo).map(({ id, nombre }) => ({ id, nombre }));
  const [creadores, editores, filasDeCapacidad, enUso, reglas] = await Promise.all([
    creadoresConSusLinks(db, base, base.creadores),
    editoresActivos(db),
    leerCapacidades(db, inArray(capacidadesDeEdicion.creadorId, activos.map(({ id }) => id))),
    tiposEnUso(db),
    leerReglas(db),
  ]);
  return {
    creadores: creadores.toSorted((a, b) => Number(b.activo) - Number(a.activo)),
    activos,
    capacidades: capacidadesDeLaVista(filasDeCapacidad, editores, activos, hoy),
    editores,
    tipos: base.tipos.map(({ id, nombre, clase, activo }) => ({ id, nombre, clase, activo, enUso: enUso.has(id) })),
    reglas,
    opciones: opcionesDeMedia(base),
  };
}
export type AjustesVista = Awaited<ReturnType<typeof cargarAjustes>>;
