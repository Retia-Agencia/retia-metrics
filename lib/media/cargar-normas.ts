import { eq } from "drizzle-orm";
import { trabajaContenido, type Rol } from "@/lib/auth/roles";
import { capacidadesDeEdicion } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { CapacidadDeEdicion } from "./capacidad-de-edicion";
import { leerCapacidades } from "./cargar-edicion";
import { tiposEnUso } from "./catalogo-de-tipos";
import { editoresActivos } from "./editores";
import { personasActivas, type Persona } from "./equipo";
import { tramosDesde } from "./espacios-del-dia";
import { leerParrilla, type Parrilla } from "./normas";
import { creadoresVisibles, tiposDePieza } from "./piezas";
import { leerReglas, type ReglasDeParrilla } from "./reglas-de-parrilla";
import type { ClaseDeContenido, Semana } from "./semana";

export interface TipoVista {
  id: string;
  nombre: string;
  clase: ClaseDeContenido;
  activo: boolean;
  enUso: boolean;
}

export interface CreadorConParrilla {
  id: string;
  nombre: string;
  encargadoId: string | null;
  parrilla: Parrilla;
  /** Solo de quienes hoy son editores: lo que editan para este creador. */
  capacidades: CapacidadDeEdicion[];
  /** La semana que rige, o la primera que viene, de los demás creadores: para copiarla. */
  otrasSemanas: { id: string; nombre: string; semana: Semana }[];
}

export interface NormasVista {
  creadores: { id: string; nombre: string }[];
  /** Nulo si no hay ningún creador activo. */
  elegido: CreadorConParrilla | null;
  tipos: TipoVista[];
  reglas: ReglasDeParrilla;
  personas: Persona[];
}

/** Media › Parrilla › Espacios y normas (ticket 334). Sin creador en la URL abre el primero. */
export async function cargarNormas(
  db: Db,
  { userId, rol, pedido, hoy }: { userId: string; rol: Rol; pedido: Record<string, string | undefined>; hoy: string },
): Promise<NormasVista> {
  const activos = (await creadoresVisibles({ id: userId, rol }, db)).filter((creador) => creador.activo);
  const creador = activos.find((c) => c.id === pedido.creador) ?? activos[0];

  const [parrillas, tipos, enUso, reglas, personas, capacidades, editores] = await Promise.all([
    leerParrilla(db, activos.map((c) => c.id), hoy),
    tiposDePieza(db),
    tiposEnUso(db),
    leerReglas(db),
    personasActivas(db, trabajaContenido),
    creador ? leerCapacidades(db, eq(capacidadesDeEdicion.creadorId, creador.id)) : [],
    creador ? editoresActivos(db) : [],
  ]);

  return {
    creadores: activos.map(({ id, nombre }) => ({ id, nombre })),
    elegido: creador ? {
      id: creador.id,
      nombre: creador.nombre,
      encargadoId: creador.encargadoId,
      parrilla: parrillas.get(creador.id)!,
      capacidades: capacidades.filter((fila) => editores.some((editor) => editor.id === fila.editorId)),
      otrasSemanas: activos.flatMap(({ id, nombre }) => {
        const semana = tramosDesde(parrillas.get(id)!.normas, hoy).find((tramo) => tramo.norma)?.norma?.espacios;
        return id !== creador.id && semana?.length ? [{ id, nombre, semana }] : [];
      }),
    } : null,
    tipos: tipos.map(({ id, nombre, clase, activo }) => ({ id, nombre, clase, activo, enUso: enUso.has(id) })),
    reglas,
    personas,
  };
}
