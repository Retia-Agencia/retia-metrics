/**
 * Lo que el servidor le entrega a la pagina de media (tickets 316, 317, 321 y 333). Todo llega
 * calculado: el link ya armado y el estado ya decidido; ninguna regla vive en el cliente.
 */
import type { LinkDeRed } from "@/lib/atribucion/link-de-pieza";
import type { EstadoDePieza } from "@/lib/media/estado-de-pieza";
import type { ClaseDeGuion } from "./clases-de-guion";
import type { CrudoDePieza } from "./crudo-de-pieza";
import type { OrigenDeGuion } from "@/lib/media/origenes-de-guion";
import type { RedDePieza } from "@/lib/media/redes-de-pieza";
import type { ClaseDeContenido } from "@/lib/media/semana";
import type { DestinoDePieza } from "@/lib/media/tipos-de-parrilla";
import type { ResultadoDePieza } from "@/lib/queries/resultados-de-pieza";

export interface PiezaVista {
  id: string;
  nombre: string;
  creador: string;
  programa: string | null;
  tipoId: string;
  tipo: string;
  /** En qué redes sale y el link de lo publicado en cada una. */
  redes: RedDePieza[];
  cta: string | null;
  copy: string | null;
  fecha: string | null;
  /** Nulo: todavía no tiene ningún hecho (ADR 0164). */
  estado: EstadoDePieza | null;
  /** Los pasos que sí pasaron, en cualquier orden: una pieza publicada puede no haber pasado por edición. */
  cumplidos: EstadoDePieza[];
  /** Alerta aparte del estado: su fecha pasó y no está publicada. */
  atrasada: boolean;
  /** `compartido`: otra pieza vigente usa este guion, y editarlo la cambia también. */
  guion: { texto: string; clase: ClaseDeGuion; origen: OrigenDeGuion; compartido: boolean } | null;
  crudo: CrudoDePieza | null;
  editadoUrl: string | null;
  /** Un link ya armado por red, o el porque no hay ninguno. */
  link: { ok: true; links: LinkDeRed[] } | { ok: false; motivo: string };
}

export interface OpcionesDeMedia {
  redes: readonly string[];
  /** Los tipos activos. */
  tipos: { id: string; nombre: string }[];
  programas: { id: string; nombre: string }[];
  /** Solo quien no tiene el alcance limitado puede crear un creador sin programa. */
  conSinPrograma: boolean;
}

/** El día y la hora que le tocan a una pieza sin publicar. `espacioId` nulo: tiene día, pero ningún espacio. */
export interface LugarDePieza {
  dia: string;
  hora: string | null;
  espacioId: string | null;
  /** La puso ahí una persona, y al quitarla la parrilla le busca otro espacio. Falso si quedaría sin ninguno. */
  vuelveALaFila: boolean;
}

/** Todo lo que muestra el panel de una pieza (ticket 588). */
export interface PiezaAbierta extends PiezaVista {
  creadorId: string;
  clase: ClaseDeContenido;
  editor: { id: string; nombre: string } | null;
  /** Lo que se pidió en la última corrección, mientras no se vuelva a entregar. */
  notaDeCorreccion: string | null;
  lugar: LugarDePieza | null;
  /** A dónde se puede mover, ya de su clase de contenido y sin el que tiene. */
  destinos: DestinoDePieza[];
  /** Lo que trajo; nulo si no se publicó o no se puede medir. */
  trajo: ResultadoDePieza | null;
}

export interface CreadorConLinksVista {
  id: string;
  nombre: string;
  programId: string | null;
  programa: string | null;
  activo: boolean;
  links: {
    id: string;
    red: string | null;
    link: ({ ok: true } & LinkDeRed) | { ok: false; motivo: string };
  }[];
}
