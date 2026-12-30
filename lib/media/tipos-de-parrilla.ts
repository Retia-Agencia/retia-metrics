/** Lo que el servidor le entrega a la parrilla y a «Para publicar hoy» (ticket 326): solo lo que se pinta. */
import type { LinkDeRed } from "@/lib/atribucion/link-de-pieza";
import type { EstadoDeEspacio, LoQueFalta } from "./agenda-de-creador";
import type { EstadoDePieza } from "./estado-de-pieza";
import type { RedDePieza } from "./redes-de-pieza";
import type { ClaseDeContenido } from "./semana";

export interface FiltroDeCreadores {
  creadores: { id: string; nombre: string }[];
  /** Las personas de media que llevan a alguno. */
  encargados: { id: string; nombre: string }[];
  /** La persona que se aplica si la URL no dice nada: quien entra, si lleva a alguno. */
  propio: string | null;
}

export interface PiezaEnParrilla {
  id: string;
  nombre: string;
  tipoId: string;
  tipo: string;
  /** La puso ahí una persona: se le puede quitar el día. */
  aMano: boolean;
}

export interface EspacioVista {
  id: string;
  nombre: string;
  hora: string;
  tipoId: string;
  tipo: string;
  clase: ClaseDeContenido;
  estado: EstadoDeEspacio;
  pieza: PiezaEnParrilla | null;
  /** Primer día en que se puede publicar una pieza en camino, si se sabe. */
  listaEl: string | null;
  falta: LoQueFalta | null;
  /** La pieza de la fila que llena este espacio vacío si se aprueba o se edita a tiempo. */
  espera: { id: string; nombre: string } | null;
}

/** Un espacio sin publicar, de hoy en adelante. `pieza` es la que va ahí ahora. */
export interface DestinoDePieza {
  dia: string;
  espacioId: string;
  hora: string;
  tipo: string;
  clase: ClaseDeContenido;
  pieza: { id: string; nombre: string } | null;
}

export interface FilaDeSemana {
  creadorId: string;
  creador: string;
  /** De lunes a domingo. */
  dias: { dia: string; espacios: EspacioVista[]; sinEspacio: (PiezaEnParrilla & { publicada: boolean; clase: ClaseDeContenido })[] }[];
  /** A dónde se puede mover una pieza suya: los espacios sin publicar de hoy en adelante, esta semana y la que sigue. */
  destinos: DestinoDePieza[];
}

export interface SemanaVista {
  lunes: string;
  filas: FilaDeSemana[];
  /** En el orden de Espacios y normas, que da el color de cada uno. Los inactivos también: un espacio viejo puede tener uno. */
  tipos: { id: string; nombre: string; activo: boolean }[];
  /** Puestas a mano en un día que ya pasó y sin publicar. */
  atrasadas: number;
  filtro: FiltroDeCreadores;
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
  filtro: FiltroDeCreadores;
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
  pieza: (PiezaParaPublicar & { paso: EstadoDePieza | null; link: { ok: true; links: LinkDeRed[] } | { ok: false; motivo: string } }) | null;
}

export interface ParaPublicar {
  /** Puestas a mano en un día que ya pasó, la más vieja primero. */
  atrasadas: (PiezaParaPublicar & { falta: LoQueFalta | null })[];
  hoy: RenglonDeHoy[];
}
