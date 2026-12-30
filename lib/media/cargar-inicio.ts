import type { Rol } from "@/lib/auth/roles";
import { linksOMotivo } from "@/lib/atribucion/link-de-pieza";
import type { Db } from "@/lib/db/tipos";
import { sumarDias } from "@/lib/dias-habiles";
import { comoVaSinEspacio, puedeEsperarEnLaFila } from "./agenda-de-creador";
import { elegirCreadores, leerAgendas, opcionesDelFiltro, type AgendaLeida } from "./cargar-agenda";
import { grabacionesPorHacer } from "./cargar-grabaciones";
import { estadoDePieza, loQueSigue } from "./estado-de-pieza";
import { creadoresVisibles } from "./piezas";
import { tirasDeLaSemana, type NivelDeDia } from "./tiras-de-la-semana";
import { queHacer, type QueHacer } from "./que-hacer";
import { saludDeEdicion } from "./salud-de-edicion";
import { saludDePublicacion } from "./salud-de-publicacion";
import type { FiltroDeCreadores, ParaPublicar, PiezaParaPublicar, RenglonDeHoy } from "./tipos-de-parrilla";

/** Hasta dónde se busca el primer espacio vacío. */
export const DIAS_DE_PUBLICACION = 90;

export interface SaludDeCreador {
  creadorId: string;
  creador: string;
  queHacer: QueHacer;
  /** Los próximos siete días, desde hoy. */
  tiras: { dia: string; edicion: NivelDeDia; parrilla: NivelDeDia }[];
}

export interface InicioDeMedia {
  /** El más urgente primero; los que no se pueden calcular, al final. */
  creadores: SaludDeCreador[];
  paraPublicar: ParaPublicar;
  filtro: FiltroDeCreadores;
}

/** Media › Hoy: las dos saludes de cada creador activo y lo que toca publicar hoy. */
export async function cargarInicio(
  db: Db,
  { userId, rol, pedido, hoy }: { userId: string; rol: Rol; pedido: Record<string, string | undefined>; hoy: string },
): Promise<InicioDeMedia> {
  const visibles = await creadoresVisibles({ id: userId, rol }, db);
  const activos = visibles.filter((creador) => creador.activo);
  const { elegidos, propio } = elegirCreadores(activos, pedido, userId);
  const [{ agendas, tipos, reglas }, filtro, porHacer] = await Promise.all([
    leerAgendas(db, elegidos, { desde: hoy, hasta: sumarDias(hoy, DIAS_DE_PUBLICACION), hoy }),
    opcionesDelFiltro(db, activos, propio),
    // Con todos los visibles, como el número de la pestaña: así es la misma lectura.
    grabacionesPorHacer(db, visibles.map((creador) => creador.id), hoy),
  ]);

  const creadores = agendas.map(({ creador, cuenta, agenda }): SaludDeCreador => {
    const edicion = saludDeEdicion(cuenta);
    const publicacion = agenda.dias.some(({ espacios }) => espacios.length > 0) ? saludDePublicacion(agenda) : null;
    return {
      creadorId: creador.id,
      creador: creador.nombre,
      queHacer: queHacer({ porRevisar: porHacer.findLast((grabacion) => grabacion.creadorId === creador.id && grabacion.estado === "por_confirmar"), edicion, publicacion, reglas, hoy }),
      tiras: tirasDeLaSemana(cuenta, agenda.dias),
    };
  });

  return {
    creadores: creadores.sort((a, b) => (a.queHacer.dia ?? "9999").localeCompare(b.queHacer.dia ?? "9999") || a.creador.localeCompare(b.creador, "es")),
    paraPublicar: await loDeHoy(db, agendas, tipos, hoy),
    filtro,
  };
}

async function loDeHoy(db: Db, agendas: AgendaLeida[], tipos: Awaited<ReturnType<typeof leerAgendas>>["tipos"], hoy: string): Promise<ParaPublicar> {
  type Pieza = AgendaLeida["agenda"]["atrasadas"][number];
  const tipoDe = new Map(tipos.map((tipo) => [tipo.id, tipo]));
  const aPublicar = (pieza: Pieza, creador: string, dia: string, espacioId: string | null): PiezaParaPublicar => ({
    id: pieza.id, nombre: pieza.nombre, creador, tipo: tipoDe.get(pieza.tipoId)!.nombre, redes: pieza.redes, inicio: pieza.inicio, editadoUrl: pieza.editadoUrl, dia, espacioId,
    sigue: loQueSigue(estadoDePieza(pieza), tipoDe.get(pieza.tipoId)!.clase),
  });
  // Con la fecha de hoy: el link que se copia es el que queda al marcarla publicada.
  const conLink = async (pieza: Pieza, creador: AgendaLeida["creador"], espacioId: string | null) => ({
    ...aPublicar(pieza, creador.nombre, hoy, espacioId),
    link: await linksOMotivo(db, { ...pieza, fechaPublicacion: hoy, parteUtm: tipoDe.get(pieza.tipoId)!.parteUtm, creadorSlug: creador.slug }),
  });

  const renglones = await Promise.all(agendas.flatMap(({ creador, agenda }): Promise<RenglonDeHoy>[] => {
    const [{ espacios, sinEspacio }] = agenda.dias;
    return [
      ...espacios.map(async ({ id, hora, tipoId, estado, falta, pieza }) => ({
        clave: id, creador: creador.nombre, hora, tipo: tipoDe.get(tipoId)!.nombre, estado, falta, pieza: pieza && await conLink(pieza, creador, id),
      })),
      ...sinEspacio.map(async (pieza) => ({
        clave: pieza.id, creador: creador.nombre, hora: null, tipo: tipoDe.get(pieza.tipoId)!.nombre,
        ...comoVaSinEspacio(pieza, tipoDe.get(pieza.tipoId)!.clase), pieza: await conLink(pieza, creador, null),
      })),
    ];
  }));
  const atrasadas = agendas
    .flatMap(({ creador, agenda }) => agenda.atrasadas.map((pieza) => ({
      ...aPublicar(pieza, creador.nombre, pieza.fechaPublicacion!, pieza.espacioId),
      vuelveALaFila: puedeEsperarEnLaFila(pieza, tipoDe.get(pieza.tipoId)!.clase),
    })))
    .sort((a, b) => a.dia.localeCompare(b.dia));
  return {
    atrasadas,
    porPublicar: [...atrasadas, ...renglones.flatMap(({ pieza }) => pieza ?? [])].filter(({ sigue }) => sigue === "publicar").length,
    hoy: renglones.sort((a, b) => (a.hora ?? "99").localeCompare(b.hora ?? "99") || a.creador.localeCompare(b.creador, "es")),
  };
}
