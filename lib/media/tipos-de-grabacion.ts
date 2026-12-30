import type { EstadoDeGrabacion, PasoDeGrabacion } from "./estado-de-grabacion";
import type { EstadoDePieza } from "./estado-de-pieza";
import type { CruceDeCrudo } from "./cruce-de-crudo";
import type { CrudoDePieza } from "./crudo-de-pieza";
import type { ClaseDeGuion } from "./clases-de-guion";
import type { OrigenDeGuion } from "./origenes-de-guion";

/** Lo que el servidor le entrega a Media › Grabaciones y a la pantalla de audiovisual. Todo llega calculado y en orden. */

/** Los que caben en una grabación de una sola vez. */
export const GUIONES_POR_LLEVAR = 200;

type Opcion = { id: string; nombre: string };

/** El primero en llegar es «Crudo 1». */
export interface CrudoVista {
  id: string;
  url: string;
}

export interface GrabacionEnLista {
  id: string;
  creador: string;
  /** 'AAAA-MM-DD'. */
  fecha: string;
  audiovisual: string | null;
  estado: EstadoDeGrabacion;
  guiones: number;
  grabados: number;
}

export interface ColumnaDeGrabaciones {
  clave: EstadoDeGrabacion;
  tarjetas: GrabacionEnLista[];
  /** Cuántas hay en total, no solo las que llegaron. */
  cantidad: number;
}

export interface GuionLibre {
  id: string;
  titulo: string;
  /** Por qué no se grabó la vez pasada; nulo si nunca se ha llevado. */
  motivo: string | null;
}

export interface GrabacionesVista {
  /** Una por estado, en orden. «Confirmada» trae solo su primera página: es la que acumula historia. */
  columnas: ColumnaDeGrabaciones[];
  /** Hay más sin confirmar de las que caben en el tablero. */
  hayMasAbiertas: boolean;
  /** A quién se le agenda. */
  creadores: Opcion[];
  enFiltro: Opcion[];
  audiovisuales: Opcion[];
  creadorId: string | null;
  /** Cuántos guiones de cada creador no van a ninguna grabación. */
  sinFecha: (Opcion & { guiones: number })[];
}

export interface GuionLlevado {
  id: string;
  titulo: string;
  /** Cómo empieza. El texto entero se pide al abrirlo (`cargarTextoDeGuion`). */
  comienzo: string;
  clase: ClaseDeGuion;
  /** Lo que el equipo anotó de esta grabación. Es una pista, no un hecho. */
  notas: string | null;
  origen: OrigenDeGuion;
  /** Por qué no se grabó, en palabras de media. */
  motivo: string | null;
  /** Si no se grabó: se ofrece en la siguiente grabación. */
  volverAProponer: boolean;
  /** Su pieza, si se grabó. `crudo` es el número del crudo, o nulo si el link se cambió a mano en la pieza. */
  pieza: { id: string; estado: EstadoDePieza | null; porEnviar: boolean; crudo: number | null } & Omit<CrudoDePieza, "url"> | null;
}

/** Hasta cuándo hay qué editar con lo de una grabación. */
export interface AlcanceDeGrabacion {
  /** Los suyos que faltan por editar: los ya grabados y los que siguen por confirmar. */
  videos: number;
  sinConfirmar: number;
  /** Los demás del creador que esperan edición: también gastan la capacidad. */
  otros: number;
  /** Nulo: con la capacidad anotada no sale una fecha. */
  hasta: string | null;
  hayCapacidad: boolean;
  /** Días hábiles que tarda el crudo de los que siguen por confirmar. */
  diasParaElCrudo: number;
}

export interface GrabacionVista {
  id: string;
  creadorId: string;
  creador: string;
  fecha: string;
  audiovisual: Opcion | null;
  paso: PasoDeGrabacion;
  crudos: CrudoVista[];
  /** Buscar los guiones en el audio de los crudos. `disponible`: hay un servicio que transcriba. */
  busqueda: { disponible: boolean; cruces: CruceDeCrudo[] };
  /** En el orden con que se nombran: el primero es el 1. */
  guiones: GuionLlevado[];
  libres: GuionLibre[];
  /** Nulo si no le queda nada por editar. */
  alcance: AlcanceDeGrabacion | null;
  audiovisuales: Opcion[];
  /** Los tipos que pasan por edición. */
  tipos: Opcion[];
  editores: Opcion[];
  /** Quiénes le editan al creador: ver `quienesEditan`. */
  susEditores: string[];
}

/** Todo lo que ve audiovisual de una grabación: ni guiones, ni piezas. */
export interface MiGrabacion {
  id: string;
  creador: string;
  fecha: string;
  crudos: CrudoVista[];
}

export interface MisGrabacionesVista {
  /** Ya pasó el día y no hay carpeta. */
  faltaCarpeta: MiGrabacion[];
  proximas: MiGrabacion[];
  entregadas: MiGrabacion[];
}
