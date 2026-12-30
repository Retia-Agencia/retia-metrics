import type { CupoDeHoy, TurnoEnCola } from "./capacidad-de-edicion";
import type { CrudoDePieza } from "./crudo-de-pieza";

/** Lo que el servidor le entrega a Media › Edición y a la cola del editor (ticket 580). Todo llega calculado y en orden. */

/** Un video de la cola en una línea. */
export interface RenglonDeMiCola {
  id: string;
  nombre: string;
  creador: string;
  /** Cómo empieza su guion: hace de miniatura. */
  inicio: string | null;
  porCorregir: boolean;
}

/** De una pieza, solo lo que hace falta para editarla: es todo lo que un editor puede ver. */
export interface PiezaParaEditar extends RenglonDeMiCola {
  guion: string | null;
  crudo: CrudoDePieza | null;
  /** El link de Frame. En una pieza que volvió por corrección es el de la entrega anterior. */
  editadoUrl: string | null;
  /** Lo que se pidió en la última corrección. */
  notaDeCorreccion: string | null;
}

/** `por-editar`: está en su cola. `en-revision`: lo entregó y todavía puede cambiar el link. */
export type PasoDelEditor = "por-editar" | "en-revision" | "aprobado";

export interface MiColaVista {
  /** El primero de la cola. */
  ahora: PiezaParaEditar | null;
  hoy: RenglonDeMiCola[];
  despues: RenglonDeMiCola[];
  /** Lo que espera aprobación y lo que entregó hoy, aunque ya esté aprobado. */
  entregados: (RenglonDeMiCola & { paso: PasoDelEditor })[];
  /** Cuántos de la cola caben en lo que le falta por entregar hoy. */
  tocanHoy: number;
  enCola: number;
  /** El de `?pieza=`, solo si es suyo. */
  abierto: (PiezaParaEditar & { paso: PasoDelEditor }) | null;
}

/** Un video en las columnas de Media › Edición. */
export interface TarjetaDeEdicion extends RenglonDeMiCola {
  creadorId: string;
  tipo: string;
  /** Día de publicación, 'AAAA-MM-DD'. */
  fecha: string | null;
  editadoUrl: string | null;
  editor: { id: string; nombre: string } | null;
  /** Su puesto en la cola de su editor; nulo fuera de ella. `abre`: es el primero de su grupo. */
  puesto: { turno: TurnoEnCola; abre: boolean; subeCon: string | null; bajaCon: string | null } | null;
}

/** Las claves de las dos columnas que no son de un editor. */
export const POR_ENVIAR = "por-enviar";
export const POR_APROBAR = "por-aprobar";

export interface ColumnaDeEdicion {
  /** `POR_ENVIAR`, `POR_APROBAR` o el id del editor. */
  clave: string;
  titulo: string;
  /** Solo en la de un editor. */
  cupo: CupoDeHoy | null;
  /** La primera página. */
  tarjetas: TarjetaDeEdicion[];
  cantidad: number;
  /** Cambia si cambia cualquier video de la columna, también uno que no llegó en la primera página. */
  huella: string;
}

export interface CapacidadVista {
  editorId: string;
  editor: string;
  creadorId: string;
  creador: string;
  /** Lo que rige hoy; nulo si todavía no empieza. */
  hoy: { videosPorDia: number; diasQueEdita: number[]; rigeDesde: string } | null;
  /** Los cambios que vienen, del más cercano al más lejano. */
  cambios: { videosPorDia: number; diasQueEdita: number[]; rigeDesde: string }[];
}

export interface EdicionVista {
  /**
   * Por enviar (primero lo que se publica antes), una por editor activo, tenga o no videos, y por quien ya no lo es y dejó
   * videos en su cola, y Por aprobar (primero lo que lleva más tiempo esperando).
   */
  columnas: ColumnaDeEdicion[];
  /** Los usuarios activos con rol editor. */
  editores: { id: string; nombre: string }[];
  /** De cada creador a la vista, quiénes le editan: ver `quienesEditan`. */
  susEditores: Record<string, string[]>;
  /** Los creadores activos que ve quien mira. */
  creadores: { id: string; nombre: string }[];
  /** El creador del filtro de la URL, ya validado. */
  creadorId: string | null;
}
