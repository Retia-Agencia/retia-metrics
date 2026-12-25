import { diaDeCalendario, diasDelRango, sumarDias } from "@/lib/dias-habiles";
import type { RitmoDeEdicion } from "./capacidad-de-edicion";
import { espacioQueHubo, espaciosDelDia, type CambioDeUnDia, type EspacioDelDia, type Norma } from "./espacios-del-dia";
import { estadoDePieza, estaAtrasada, type HechosDePieza } from "./estado-de-pieza";
import { esperaEdicion, salidaDeEdicion, type PiezaPorEditar } from "./salida-de-edicion";
import type { ClaseDeContenido } from "./semana";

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

/** Qué falta para que un espacio de video salga: grabar, que la edición alcance o aprobar lo que ya está editado. */
export type LoQueFalta = "grabacion" | "edicion" | "aprobacion";

export interface EspacioAgendado<P> extends EspacioDelDia {
  estado: EstadoDeEspacio;
  pieza: P | null;
  /** Primer día en que se puede publicar una pieza en camino. Nulo si no viene en camino o si en un año no sale de edición. */
  listaEl: string | null;
  /** Nulo si tiene una pieza lista para ese día, si ya pasó o si no es de video. */
  falta: LoQueFalta | null;
  /** La pieza de la fila que llena este espacio vacío si se aprueba o se edita a tiempo. Cada una explica un solo espacio. */
  espera: P | null;
}

export interface Agenda<P> {
  dias: {
    dia: string;
    /** Por hora. */
    espacios: EspacioAgendado<P>[];
    /** Las publicadas o puestas a mano ese día que no caben en ninguno de sus espacios ni pueden esperar en la fila. */
    sinEspacio: P[];
  }[];
  /**
   * Movidas a mano a un día que ya pasó, sin publicarse; todas, sin importar el rango. No vuelven a la fila hasta que alguien
   * les quite la fecha, salvo la que perdió su espacio: esa ya estaba en la fila y ahí sigue.
   */
  atrasadas: P[];
}

type Lugar<P> = EspacioDelDia & Pick<EspacioAgendado<P>, "pieza" | "falta" | "espera">;
const SIN_NADA = { pieza: null, falta: null, espera: null };

const NUNCA = "9999-12-31";

/**
 * UNA respuesta a "¿qué pieza va en cada espacio de este creador?" (ADR 0164). Se deriva cada vez y no se guarda: en la base
 * solo queda lo que decidió una persona, `fechaPublicacion` y `espacioId`. Llena un espacio, en orden: la publicada en él, la
 * movida a mano, la siguiente de la fila de su tipo y, si la regla lo permite, otra de su clase.
 */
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
      suyos = espaciosDelDia(dia, { normas, cambios }).map((espacio) => ({ ...espacio, ...SIN_NADA }));
      lugares.set(dia, suyos);
    }
    return suyos;
  };

  // Por id: con los `sort` estables de abajo, el orden en que llegan las filas no decide nada.
  const enOrden = [...piezas].sort((a, b) => (a.id < b.id ? -1 : 1));

  const sinEspacio = new Map<string, P[]>();
  const atrasadas: P[] = [];
  const sinLugar = new Set<P>();

  /**
   * El espacio que le toca a una pieza con fecha, si lo hay. Mira cualquier día, también fuera del rango: de eso depende la
   * fila. La que tiene espacio propio va en ese o en ninguno: nunca le quita el suyo a otra.
   */
  const lugarPropio = (pieza: P, dia: string): Lugar<P> | undefined => {
    const delDia = lugaresDe(dia);
    if (pieza.espacioId) {
      const suyo = delDia.find((lugar) => lugar.id === pieza.espacioId);
      if (pieza.publicadaEn === null) return suyo && !suyo.pieza && mismaClase(pieza, suyo) ? suyo : undefined;
      if (suyo && !suyo.pieza) return suyo;
      const cerrado = suyo ? undefined : espacioQueHubo(pieza.espacioId, dia, { normas, cambios });
      if (!cerrado) return undefined;
      const reabierto = { id: cerrado.id, nombre: cerrado.nombre, hora: cerrado.hora, tipoId: pieza.tipoId, ...SIN_NADA };
      delDia.push(reabierto);
      return reabierto;
    }
    const libres = delDia.filter((lugar) => !lugar.pieza);
    return libres.find((lugar) => lugar.tipoId === pieza.tipoId) ?? libres.find((lugar) => mismaClase(pieza, lugar));
  };

  const enProceso = piezasEnProceso(enOrden, claseDe, reglas.diasParaPublicar, ritmo);
  const puestoDe = new Map(enProceso.map((puesto) => [puesto.pieza, puesto]));

  const prioridad = (pieza: P) => (pieza.publicadaEn ? 0 : 2) + (pieza.espacioId ? 0 : 1);
  for (const pieza of [...enOrden].sort((a, b) => prioridad(a) - prioridad(b))) {
    const dia = pieza.fechaPublicacion;
    if (!dia) {
      sinLugar.add(pieza);
      continue;
    }
    const lugar = lugarPropio(pieza, dia);
    const perdioSuEspacio = !lugar && pieza.espacioId !== null && pieza.publicadaEn === null;
    if (perdioSuEspacio && puestoDe.has(pieza)) sinLugar.add(pieza);
    else if (estaAtrasada({ ...pieza, permanente: false }, hoy)) atrasadas.push(pieza);
    else if (lugar) lugar.pieza = pieza;
    else sinEspacio.set(dia, [...(sinEspacio.get(dia) ?? []), pieza]);
  }

  const fila = enProceso.filter(({ pieza }) => sinLugar.has(pieza));
  const yaExplican = new Set<P>();
  for (const dia of diasDelRango(hoy, hasta)) {
    for (const lugar of lugaresDe(dia)) {
      const esVideo = claseDe(lugar.tipoId) === "se_edita";
      if (lugar.pieza) {
        if (esVideo && !lugar.pieza.publicadaEn) lugar.falta = loQueLeFalta(puestoDe.get(lugar.pieza), dia);
        continue;
      }
      const delTipo = ({ pieza }: EnProceso<P>) => pieza.tipoId === lugar.tipoId;
      const sirven = fila.filter((puesto) => delTipo(puesto) || (reglas.siFaltaTipo === "usar_otro" && mismaClase(puesto.pieza, lugar)));
      const listas = sirven.filter((puesto) => puesto.lista <= dia);
      const elegida = listas.find(delTipo) ?? listas[0];
      if (elegida) {
        lugar.pieza = elegida.pieza;
        fila.splice(fila.indexOf(elegida), 1);
      } else if (esVideo) {
        const quedan = sirven.filter(({ pieza }) => !yaExplican.has(pieza));
        // Aprobar lo ya editado llena el espacio antes que editar otro.
        const causa = quedan.find((puesto) => !puesto.enEdicion) ?? quedan[0];
        if (causa) yaExplican.add(causa.pieza);
        lugar.falta = loQueLeFalta(causa, dia);
        lugar.espera = causa?.pieza ?? null;
      }
    }
  }

  const listaEl = (pieza: P | null) => {
    const puesto = pieza && puestoDe.get(pieza);
    return puesto && !pieza.aprobadaEn && puesto.lista !== NUNCA ? puesto.lista : null;
  };
  return {
    dias: diasDelRango(desde, hasta).map((dia) => ({
      dia,
      espacios: lugaresDe(dia)
        .map((lugar) => ({ ...lugar, estado: estadoDeEspacio(lugar.pieza, claseDe(lugar.tipoId), dia < hoy), listaEl: listaEl(lugar.pieza) }))
        .sort((a, b) => a.hora.localeCompare(b.hora) || a.id.localeCompare(b.id)),
      sinEspacio: sinEspacio.get(dia) ?? [],
    })),
    atrasadas: atrasadas.sort((a, b) => (a.fechaPublicacion ?? "").localeCompare(b.fechaPublicacion ?? "")),
  };
}

interface EnProceso<P> {
  pieza: P;
  /** El primer día en que se puede publicar. */
  lista: string;
  enEdicion: boolean;
}

/** Lo que `piezasEnProceso` toma: si pierde su lugar, la agenda le busca otro. */
export function puedeEsperarEnLaFila(hechos: HechosDePieza, clase: ClaseDeContenido): boolean {
  const estado = estadoDePieza(hechos);
  return estado === "aprobado" || estado === "editado" || esperaEdicion(estado, clase);
}

/** Todo lo grabado y sin publicar, por lo que está listo antes. Lo que nadie ha grabado no está. */
function piezasEnProceso<P extends PiezaDeAgenda>(
  piezas: readonly P[],
  claseDe: (tipoId: string) => ClaseDeContenido,
  diasParaPublicar: number,
  ritmo: RitmoDeEdicion,
): EnProceso<P>[] {
  const aprobadas: P[] = [];
  const editadas: { pieza: P; editadaEn: Date }[] = [];
  const porEditar: P[] = [];
  for (const pieza of piezas) {
    const estado = estadoDePieza(pieza);
    if (estado === "aprobado") aprobadas.push(pieza);
    else if (estado === "editado" && pieza.editadaEn) editadas.push({ pieza, editadaEn: pieza.editadaEn });
    else if (esperaEdicion(estado, claseDe(pieza.tipoId))) porEditar.push(pieza);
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

function loQueLeFalta(puesto: EnProceso<unknown> | undefined, dia: string): LoQueFalta | null {
  if (!puesto) return "grabacion";
  if (puesto.lista <= dia) return null;
  return puesto.enEdicion ? "edicion" : "aprobacion";
}

/** Cómo va una pieza que ese día no tiene espacio. */
export function comoVaSinEspacio(pieza: PiezaDeAgenda, clase: ClaseDeContenido): Pick<EspacioAgendado<unknown>, "estado" | "falta"> {
  const paso = estadoDePieza(pieza);
  const falta = clase !== "se_edita" ? null : paso === null ? "grabacion" : esperaEdicion(paso, clase) ? "edicion" : null;
  return { estado: estadoDeEspacio(pieza, clase, false), falta };
}

function estadoDeEspacio(pieza: PiezaDeAgenda | null, clase: ClaseDeContenido, yaPaso: boolean): EstadoDeEspacio {
  const estado = pieza && estadoDePieza(pieza);
  if (estado) return estado === "publicado" ? "publicada" : estado === "aprobado" ? "aprobada" : "en_camino";
  if (clase === "la_sube_el_creador") return "lo_sube_el_creador";
  if (yaPaso) return "no_salio";
  return clase === "se_disena" ? "por_disenar" : "vacio";
}
