/** Lo que el servidor le entrega a Media › Edición y a la cola del editor (ticket 580). Todo llega calculado y en orden. */

/** De una pieza, solo lo que hace falta para editarla: es todo lo que un editor puede ver. */
export interface PiezaParaEditar {
  id: string;
  nombre: string;
  creador: string;
  guion: string | null;
  crudo: { url: string; desdeSeg: number | null; hastaSeg: number | null } | null;
  /** El link de Frame. En una pieza que volvió por corrección es el de la entrega anterior. */
  editadoUrl: string | null;
  /** Lo que se pidió en la última corrección. */
  notaDeCorreccion: string | null;
}

export interface MiColaVista {
  /** Las primeras de la cola que caben en lo que le falta por entregar hoy. */
  tocanHoy: PiezaParaEditar[];
  siguen: PiezaParaEditar[];
  /** Entregadas y sin aprobar: todavía puede cambiar el link. */
  enRevision: PiezaParaEditar[];
}

export interface PiezaEnEdicion extends PiezaParaEditar {
  tipo: string;
  /** Día de publicación, 'AAAA-MM-DD'. */
  fecha: string | null;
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
  /** Grabadas y sin enviar, de un tipo que se edita. */
  porEnviar: PiezaEnEdicion[];
  /** Una por editor con algo en la cola, en el orden en que las va a editar. */
  colas: { editorId: string; editor: string; piezas: PiezaEnEdicion[] }[];
  porAprobar: (PiezaEnEdicion & { editor: string })[];
  capacidades: CapacidadVista[];
  /** Los usuarios activos con rol editor. */
  editores: { id: string; nombre: string }[];
  /** Los creadores activos que ve quien mira. */
  creadores: { id: string; nombre: string }[];
  /** El creador del filtro de la URL, ya validado. */
  creadorId: string | null;
}
