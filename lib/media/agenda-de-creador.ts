import type { claseDeContenidoEnum } from "@/lib/db/schema";
import { diaDeCalendario, diasDelRango, sumarDias } from "@/lib/dias-habiles";
import type { RitmoDeEdicion } from "./capacidad-de-edicion";
import { espacioQueHubo, espaciosDelDia, type CambioDeUnDia, type EspacioDelDia, type Norma } from "./espacios-del-dia";
import { estadoDePieza, estaAtrasada, type HechosDePieza } from "./estado-de-pieza";
import { salidaDeEdicion, type PiezaPorEditar } from "./salida-de-edicion";

/**
 * UNA respuesta a "¿qué pieza va en cada espacio de este creador?" (ADR 0164). Se deriva cada vez y no se guarda: en la base
 * solo queda lo que decidió una persona, `fechaPublicacion` y `espacioId`. Llena un espacio, en orden: la publicada en él, la
 * movida a mano, la siguiente de la fila de su tipo y, si la regla lo permite, otra de su clase.
 */
export type ClaseDeContenido = (typeof claseDeContenidoEnum.enumValues)[number];

/** Una pieza vigente y no permanente del creador. */
export interface PiezaDeAgenda extends PiezaPorEditar, HechosDePieza {
  tipoId: string;
  /** El espacio al que la movieron o en el que se publicó. */
  espacioId: string | null;
}

export interface ReglasDeAgenda {
  /** Días de calendario entre que se edita y se puede publicar. Lo aprobado no espera. */
  diasParaPublicar: number;
  /** El otro tipo siempre es de la misma clase. */
  siFaltaTipo: "usar_otro" | "dejar_vacio";
}

export type EstadoDeEspacio =
  | "publicada"
  | "aprobada"
  | "en_camino"
  /** Falta un video. Si trae pieza, la pusieron a mano y nadie la ha grabado. */
  | "vacio"
  | "por_disenar"
  | "lo_sube_el_creador"
  /** Un día pasado en el que no se publicó. */
  | "no_salio";

export interface EspacioAgendado<P> extends EspacioDelDia {
  estado: EstadoDeEspacio;
  pieza: P | null;
  /** Nadie lo llena, pero hay crudos que le sirven y no alcanzan a salir de edición para ese día. */
  esperaEdicion: boolean;
}

export interface Agenda<P> {
  dias: {
    dia: string;
    /** Por hora. */
    espacios: EspacioAgendado<P>[];
    /** Las publicadas o puestas a mano ese día que no caben en ninguno de sus espacios. */
    sinEspacio: P[];
  }[];
  /** Movidas a mano a un día que ya pasó, sin publicarse; todas, sin importar el rango. No vuelven a la fila hasta que alguien les quite la fecha. */
  atrasadas: P[];
}

type Lugar<P> = EspacioDelDia & { pieza: P | null; esperaEdicion: boolean };

const NUNCA = "9999-12-31";

export function agendaDeCreador<P extends PiezaDeAgenda>({ desde, hasta, normas, cambios, piezas, tipos, reglas, ...ritmo }: RitmoDeEdicion & {
  desde: string;
  hasta: string;
  normas: Norma[];
  cambios: CambioDeUnDia[];
  piezas: readonly P[];
  /** La clase de cada tipo que usen los espacios o las piezas, también los inactivos. */
  tipos: ReadonlyMap<string, ClaseDeContenido>;
  reglas: ReglasDeAgenda;
}): Agenda<P> {
  const { hoy } = ritmo;
  const claseDe = (tipoId: string): ClaseDeContenido => {
    const clase = tipos.get(tipoId);
    if (!clase) throw new Error(`Falta la clase del tipo de contenido ${tipoId}`);
    return clase;
  };
  const mismaClase = (pieza: P, espacio: EspacioDelDia) => claseDe(pieza.tipoId) === claseDe(espacio.tipoId);

  const lugares = new Map<string, Lugar<P>[]>();
  const lugaresDe = (dia: string): Lugar<P>[] => {
    let suyos = lugares.get(dia);
    if (!suyos) {
      suyos = espaciosDelDia(dia, { normas, cambios }).map((espacio) => ({ ...espacio, pieza: null, esperaEdicion: false }));
      lugares.set(dia, suyos);
    }
    return suyos;
  };

  // Por id: con los `sort` estables de abajo, el orden en que llegan las filas no decide nada.
  const enOrden = [...piezas].sort((a, b) => (a.id < b.id ? -1 : 1));

  const sinEspacio = new Map<string, P[]>();
  const atrasadas: P[] = [];
  const sinLugar = new Set<P>();

  /** El espacio que le toca a una pieza con fecha, si lo hay. Mira cualquier día, también fuera del rango: de eso depende la fila. */
  const lugarPropio = (pieza: P, dia: string): Lugar<P> | undefined => {
    const delDia = lugaresDe(dia);
    if (pieza.espacioId) {
      const suyo = delDia.find((lugar) => lugar.id === pieza.espacioId);
      if (pieza.publicadaEn === null) return suyo && !suyo.pieza && mismaClase(pieza, suyo) ? suyo : undefined;
      if (suyo && !suyo.pieza) return suyo;
      const cerrado = suyo ? undefined : espacioQueHubo(pieza.espacioId, dia, { normas, cambios });
      if (cerrado) {
        const reabierto = { id: cerrado.id, nombre: cerrado.nombre, hora: cerrado.hora, tipoId: pieza.tipoId, pieza: null, esperaEdicion: false };
        delDia.push(reabierto);
        return reabierto;
      }
    }
    const libres = delDia.filter((lugar) => !lugar.pieza);
    return libres.find((lugar) => lugar.tipoId === pieza.tipoId) ?? libres.find((lugar) => mismaClase(pieza, lugar));
  };

  const prioridad = (pieza: P) => (pieza.publicadaEn ? 0 : 2) + (pieza.espacioId ? 0 : 1);
  for (const pieza of [...enOrden].sort((a, b) => prioridad(a) - prioridad(b))) {
    const dia = pieza.fechaPublicacion ?? (pieza.publicadaEn && diaDeCalendario(pieza.publicadaEn));
    if (!dia) {
      sinLugar.add(pieza);
    } else if (estaAtrasada({ ...pieza, permanente: false }, hoy)) {
      atrasadas.push(pieza);
    } else {
      const lugar = lugarPropio(pieza, dia);
      if (lugar) lugar.pieza = pieza;
      else if (pieza.espacioId && !pieza.publicadaEn) sinLugar.add(pieza);
      else sinEspacio.set(dia, [...(sinEspacio.get(dia) ?? []), pieza]);
    }
  }

  const fila = filaDePublicacion(enOrden, claseDe, reglas.diasParaPublicar, ritmo).filter(({ pieza }) => sinLugar.has(pieza));
  for (const dia of diasDelRango(hoy, hasta)) {
    for (const lugar of lugaresDe(dia)) {
      if (lugar.pieza) continue;
      const delTipo = ({ pieza }: EnFila<P>) => pieza.tipoId === lugar.tipoId;
      const sirve = (puesto: EnFila<P>) => delTipo(puesto) || (reglas.siFaltaTipo === "usar_otro" && mismaClase(puesto.pieza, lugar));
      const listas = fila.filter((puesto) => puesto.lista <= dia && sirve(puesto));
      const elegida = listas.find(delTipo) ?? listas[0];
      if (elegida) {
        lugar.pieza = elegida.pieza;
        fila.splice(fila.indexOf(elegida), 1);
      } else {
        lugar.esperaEdicion = fila.some((puesto) => puesto.enEdicion && sirve(puesto));
      }
    }
  }

  return {
    dias: diasDelRango(desde, hasta).map((dia) => ({
      dia,
      espacios: lugaresDe(dia)
        .map((lugar) => ({ ...lugar, estado: estadoDeEspacio(lugar.pieza, claseDe(lugar.tipoId), dia < hoy) }))
        .sort((a, b) => a.hora.localeCompare(b.hora) || a.id.localeCompare(b.id)),
      sinEspacio: sinEspacio.get(dia) ?? [],
    })),
    atrasadas: atrasadas.sort((a, b) => (a.fechaPublicacion ?? "").localeCompare(b.fechaPublicacion ?? "")),
  };
}

interface EnFila<P> {
  pieza: P;
  /** El primer día en que se puede publicar. */
  lista: string;
  enEdicion: boolean;
}

/** Todo lo grabado y sin publicar, por lo que está listo antes. Lo que nadie ha grabado no está. */
function filaDePublicacion<P extends PiezaDeAgenda>(
  piezas: readonly P[],
  claseDe: (tipoId: string) => ClaseDeContenido,
  diasParaPublicar: number,
  ritmo: RitmoDeEdicion,
): EnFila<P>[] {
  const aprobadas: P[] = [];
  const editadas: { pieza: P; editadaEn: Date }[] = [];
  const porEditar: P[] = [];
  for (const pieza of piezas) {
    const estado = estadoDePieza(pieza);
    if (estado === "aprobado") aprobadas.push(pieza);
    else if (estado === "editado" && pieza.editadaEn) editadas.push({ pieza, editadaEn: pieza.editadaEn });
    // La misma condición que `POR_EDITAR` en SQL.
    else if (estado === "enviado" || (estado === "grabado" && claseDe(pieza.tipoId) === "se_edita")) porEditar.push(pieza);
  }
  const listaDesde = (editada: string) => {
    const dia = sumarDias(editada, diasParaPublicar);
    return dia > ritmo.hoy ? dia : ritmo.hoy;
  };
  return [
    ...aprobadas
      .sort((a, b) => Number(a.aprobadaEn) - Number(b.aprobadaEn))
      .map((pieza) => ({ pieza, lista: ritmo.hoy, enEdicion: false })),
    ...editadas
      .sort((a, b) => Number(a.editadaEn) - Number(b.editadaEn))
      .map(({ pieza, editadaEn }) => ({ pieza, lista: listaDesde(diaDeCalendario(editadaEn)), enEdicion: false })),
    ...salidaDeEdicion(porEditar, ritmo).map(({ pieza, sale }) => ({ pieza, lista: sale ? listaDesde(sale) : NUNCA, enEdicion: true })),
  ].sort((a, b) => a.lista.localeCompare(b.lista));
}

function estadoDeEspacio(pieza: PiezaDeAgenda | null, clase: ClaseDeContenido, yaPaso: boolean): EstadoDeEspacio {
  const estado = pieza && estadoDePieza(pieza);
  if (estado) return estado === "publicado" ? "publicada" : estado === "aprobado" ? "aprobada" : "en_camino";
  if (clase === "la_sube_el_creador") return "lo_sube_el_creador";
  if (yaPaso) return "no_salio";
  return clase === "se_disena" ? "por_disenar" : "vacio";
}
