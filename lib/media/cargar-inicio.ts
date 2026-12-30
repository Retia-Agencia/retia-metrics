import type { Rol } from "@/lib/auth/roles";
import { linksOMotivo } from "@/lib/atribucion/link-de-pieza";
import type { Db } from "@/lib/db/tipos";
import { sumarDias } from "@/lib/dias-habiles";
import { comoVaSinEspacio, puedeEsperarEnLaFila } from "./agenda-de-creador";
import { elegirCreadores, leerAgendas, opcionesDelFiltro, type AgendaLeida } from "./cargar-agenda";
import { estadoDePieza } from "./estado-de-pieza";
import { creadoresVisibles } from "./piezas";
import { tirasDeLaSemana, type NivelDeDia } from "./tiras-de-la-semana";
import { queHacer, type QueHacer } from "./que-hacer";
import { saludDeEdicion, type SaludDeEdicion } from "./salud-de-edicion";
import { saludDePublicacion, type SaludDePublicacion } from "./salud-de-publicacion";
import type { CapacidadVista } from "./tipos-de-edicion";
import type { FiltroDeCreadores, ParaPublicar, PiezaParaPublicar, RenglonDeHoy } from "./tipos-de-parrilla";

/** Hasta dónde se busca el primer espacio vacío. */
export const DIAS_DE_PUBLICACION = 90;

export interface SaludDeCreador {
  creadorId: string;
  creador: string;
  porEditar: number;
  /** Solo lo de quienes hoy editan para el creador: es lo que gasta el cupo del día. */
  entregadasHoy: number;
  capacidades: CapacidadVista[];
  edicion: SaludDeEdicion | null;
  /** Nula: no tiene espacios de aquí a `DIAS_DE_PUBLICACION`. */
  publicacion: SaludDePublicacion | null;
  queHacer: QueHacer;
  /** Los próximos siete días, desde hoy. */
  tiras: { dia: string; edicion: NivelDeDia; parrilla: NivelDeDia }[];
}

export interface InicioDeMedia {
  /** El más urgente primero; los que no se pueden calcular, al final. */
  creadores: SaludDeCreador[];
  paraPublicar: ParaPublicar;
  /** Días hábiles que tarda el crudo, para decir con qué se contó. */
  diasParaElCrudo: number;
  filtro: FiltroDeCreadores;
}

/** Media › Hoy: las dos saludes de cada creador activo y lo que toca publicar hoy. */
export async function cargarInicio(
  db: Db,
  { userId, rol, pedido, hoy }: { userId: string; rol: Rol; pedido: Record<string, string | undefined>; hoy: string },
): Promise<InicioDeMedia> {
  const activos = (await creadoresVisibles({ id: userId, rol }, db)).filter((creador) => creador.activo);
  const { elegidos, propio } = elegirCreadores(activos, pedido, userId);
  const [{ agendas, tipos, reglas }, filtro] = await Promise.all([
    leerAgendas(db, elegidos, { desde: hoy, hasta: sumarDias(hoy, DIAS_DE_PUBLICACION), hoy }),
    opcionesDelFiltro(db, activos, propio),
  ]);

  const creadores = agendas.map(({ creador, cuenta, vistas, agenda }): SaludDeCreador => {
    const edicion = saludDeEdicion(cuenta);
    const publicacion = agenda.dias.some(({ espacios }) => espacios.length > 0) ? saludDePublicacion(agenda) : null;
    return {
      creadorId: creador.id,
      creador: creador.nombre,
      porEditar: cuenta.porEditar,
      entregadasHoy: [...cuenta.entregadasHoy.values()].reduce((suma, entregadas) => suma + entregadas, 0),
      capacidades: vistas,
      edicion,
      publicacion,
      queHacer: queHacer({ edicion, publicacion, reglas, hoy }),
      tiras: tirasDeLaSemana(cuenta, agenda.dias),
    };
  });

  return {
    creadores: creadores.sort((a, b) => (a.queHacer.dia ?? "9999").localeCompare(b.queHacer.dia ?? "9999") || a.creador.localeCompare(b.creador, "es")),
    paraPublicar: await loDeHoy(db, agendas, tipos, hoy),
    diasParaElCrudo: reglas.diasParaElCrudo,
    filtro,
  };
}

async function loDeHoy(db: Db, agendas: AgendaLeida[], tipos: Awaited<ReturnType<typeof leerAgendas>>["tipos"], hoy: string): Promise<ParaPublicar> {
  type Pieza = AgendaLeida["agenda"]["atrasadas"][number];
  const tipoDe = new Map(tipos.map((tipo) => [tipo.id, tipo]));
  const aPublicar = (pieza: Pieza, creador: string, dia: string, espacioId: string | null): PiezaParaPublicar => ({
    id: pieza.id, nombre: pieza.nombre, creador, tipo: tipoDe.get(pieza.tipoId)!.nombre, redes: pieza.redes, inicio: pieza.inicio, editadoUrl: pieza.editadoUrl, dia, espacioId,
  });
  // Con la fecha de hoy: el link que se copia es el que queda al marcarla publicada.
  const conLink = async (pieza: Pieza, creador: AgendaLeida["creador"], espacioId: string | null) => ({
    ...aPublicar(pieza, creador.nombre, hoy, espacioId),
    paso: estadoDePieza(pieza),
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
  return {
    atrasadas: agendas
      .flatMap(({ creador, agenda }) => agenda.atrasadas.map((pieza) => ({
        ...aPublicar(pieza, creador.nombre, pieza.fechaPublicacion!, pieza.espacioId), falta: comoVaSinEspacio(pieza, tipoDe.get(pieza.tipoId)!.clase).falta,
        vuelveALaFila: puedeEsperarEnLaFila(pieza, tipoDe.get(pieza.tipoId)!.clase),
      })))
      .sort((a, b) => a.dia.localeCompare(b.dia)),
    hoy: renglones.sort((a, b) => (a.hora ?? "99").localeCompare(b.hora ?? "99") || a.creador.localeCompare(b.creador, "es")),
  };
}
