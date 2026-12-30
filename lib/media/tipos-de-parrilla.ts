/** Lo que el servidor le entrega a la parrilla y a «Para publicar hoy» (ticket 326): solo lo que se pinta. */
import type { LinkDeRed } from "@/lib/atribucion/link-de-pieza";
import type { EstadoDeEspacio, LoQueFalta } from "./agenda-de-creador";
import type { EstadoDePieza, LoQueSigue } from "./estado-de-pieza";
import type { RedDePieza } from "./redes-de-pieza";
import type { ClaseDeContenido } from "./semana";

export interface FiltroDeCreadores {
  creadores: { id: string; nombre: string }[];
  /** Las personas de media que llevan a alguno. */
  encargados: { id: string; nombre: string }[];
  /** La persona que se aplica si la URL no dice nada: quien entra, si lleva a alguno. */
  propio: string | null;
}

/** Los creadores de la parrilla y cuáles se están viendo. */
export interface QuienesSeVen {
  creadores: { id: string; nombre: string }[];
  /** El id de uno, o cuáles. `otros`: los de otra persona, por un enlace guardado. */
  viendo: "todos" | "mios" | "otros" | (string & {});
  /** El primero de los que se ven. */
  primero: string | null;
  /** Quien entra lleva a algunos, pero no a todos. */
  hayMios: boolean;
}

export interface PiezaEnParrilla {
  id: string;
  nombre: string;
  miniaturaUrl: string | null;
  clase: ClaseDeContenido;
  /** Nulo: todavía no tiene ningún hecho. */
  paso: EstadoDePieza | null;
  /** Sin su día, la parrilla le busca otro espacio. Falso si quedaría sin ninguno. */
  vuelveALaFila: boolean;
}

export interface EspacioVista {
  id: string;
  hora: string;
  tipo: string;
  clase: ClaseDeContenido;
  estado: EstadoDeEspacio;
  pieza: PiezaEnParrilla | null;
  falta: LoQueFalta | null;
  /** La pieza de la fila que llena este espacio vacío si se aprueba o se edita a tiempo. */
  espera: PiezaEnParrilla | null;
}

export interface FilaDeSemana {
  creadorId: string;
  creador: string;
  /** Tiene uno que rige o que viene. */
  conHorario: boolean;
  /** De lunes a domingo. */
  dias: { dia: string; espacios: EspacioVista[]; sinEspacio: (PiezaEnParrilla & Pick<EspacioVista, "estado" | "falta">)[] }[];
}

export interface SemanaVista {
  lunes: string;
  quienes: QuienesSeVen;
  /** Al mover un video, solo la de su creador. */
  filas: FilaDeSemana[];
  /** El video al que se le está escogiendo otro espacio. */
  moviendo: (PiezaEnParrilla & { conDia: boolean }) | null;
}

export interface MesVista {
  /** 'AAAA-MM' */
  mes: string;
  creadores: { id: string; nombre: string }[];
  dias: {
    dia: string;
    /** Por creador, en el orden de `creadores`: cómo va cada espacio y, al final, lo que se publicó sin espacio. */
    estados: EstadoDeEspacio[][];
  }[];
  cierre: CierreDeCreador[];
  quienes: QuienesSeVen;
}

export interface CierreDeCreador {
  creadorId: string;
  creador: string;
  /** Las mismas que da la lista de Piezas con ese creador, ese mes y «Publicado». */
  publicadas: number;
  /** Los que pedía la parrilla en todo el mes, sin los que sube el creador. */
  espacios: number;
  /** De días que ya pasaron. */
  noSalieron: number;
}

export interface PiezaParaPublicar {
  id: string;
  nombre: string;
  /** Cómo empieza su guion: hace de miniatura. */
  inicio: string | null;
  creador: string;
  tipo: string;
  redes: RedDePieza[];
  editadoUrl: string | null;
  dia: string;
  espacioId: string | null;
  /** Su botón principal. Nulo: ya se publicó. */
  sigue: LoQueSigue | null;
}

/** Lo que toca hoy, por hora. */
export interface RenglonDeHoy {
  clave: string;
  creador: string;
  /** Nula: tiene fecha de hoy, pero ningún espacio. */
  hora: string | null;
  tipo: string;
  estado: EstadoDeEspacio;
  falta: LoQueFalta | null;
  pieza: (PiezaParaPublicar & { link: { ok: true; links: LinkDeRed[] } | { ok: false; motivo: string } }) | null;
}

export interface ParaPublicar {
  /** Puestas a mano en un día que ya pasó, la más vieja primero. */
  atrasadas: (PiezaParaPublicar & Pick<PiezaEnParrilla, "vuelveALaFila">)[];
  hoy: RenglonDeHoy[];
  /** De las dos listas, las que solo les falta salir. */
  porPublicar: number;
}
