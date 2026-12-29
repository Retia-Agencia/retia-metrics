/**
 * Lo que el servidor le entrega a la pagina de media (tickets 316, 317, 321 y 333). Todo llega
 * calculado: el link ya armado y el estado ya decidido; ninguna regla vive en el cliente.
 */
import type { EstadoDePieza } from "@/lib/media/estado-de-pieza";
import type { OrigenDeGuion } from "@/lib/media/origenes-de-guion";

export interface PiezaVista {
  id: string;
  nombre: string;
  creador: string;
  programa: string | null;
  tipoId: string;
  tipo: string;
  red: string | null;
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
  guion: { texto: string; origen: OrigenDeGuion; compartido: boolean } | null;
  crudo: { url: string; desdeSeg: number | null; hastaSeg: number | null } | null;
  editadoUrl: string | null;
  publicadaUrl: string | null;
  /** El link ya armado, o el porque no hay. */
  link: { ok: true; url: string; desglose: { nombre: string; valor: string }[] } | { ok: false; motivo: string };
}

/** Una carpeta de la pestaña Piezas: un creador o, adentro, una grabación suya. */
export interface CarpetaVista {
  /** El id del creador o de la grabación; `sin` para lo que no viene de una grabación. */
  id: string;
  /** El nombre del creador; nulo en una carpeta de grabación, que se nombra con su fecha. */
  creador: string | null;
  /** El día de la grabación, 'AAAA-MM-DD'; nulo en la de un creador y en `sin`. */
  fecha: string | null;
  total: number;
  publicadas: number;
  atrasadas: number;
}

export interface CreadorOpcion {
  id: string;
  nombre: string;
  programa: string | null;
}

export interface OpcionesDeMedia {
  redes: readonly string[];
  tipos: { id: string; nombre: string; parteUtm: string }[];
  programas: { id: string; nombre: string }[];
  /** Los creadores activos, para elegir en el formulario de pieza. */
  creadores: (CreadorOpcion & { slug: string })[];
  /** Solo quien no tiene el alcance limitado puede crear un creador sin programa. */
  conSinPrograma: boolean;
  /** El programa elegido en el selector: prellena el del creador nuevo. */
  programaInicial: string;
  /** `utm_medium` de todo link de contenido: constante del codigo, solo se muestra. */
  medioDeContenido: string;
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
    link: PiezaVista["link"];
  }[];
}
