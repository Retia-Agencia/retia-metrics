/** Las reglas de una grabación, sin la base: las comparten el servidor y la pantalla. */

export interface GuionPorConfirmar {
  /** Tiene una pieza vigente: se grabó. */
  tienePieza: boolean;
  /** Por qué no se grabó, en palabras de media. Solo se lee. */
  motivo: string | null;
}

export const estaPendiente = (guion: GuionPorConfirmar) => !guion.tienePieza && guion.motivo === null;

/** Confirmada no se guarda: lo está cuando lleva guiones y de cada uno se sabe qué pasó. */
export const estaConfirmada = (guiones: readonly GuionPorConfirmar[]) => guiones.length > 0 && !guiones.some(estaPendiente);

/** Un guion que se puede llevar a otra grabación: nunca se llevó, o no se grabó y se dejó para volver a proponerlo (ADR 0166). */
export const quedoLibre = (guion: GuionPorConfirmar & { grabacionId: string | null; volverAProponer: boolean }) =>
  !guion.tienePieza && (guion.grabacionId === null || (guion.motivo !== null && guion.volverAProponer));

/** En el orden en que piden trabajo de media. */
export const ESTADOS_DE_GRABACION = ["por_confirmar", "falta_carpeta", "agendada", "confirmada"] as const;
export type EstadoDeGrabacion = (typeof ESTADOS_DE_GRABACION)[number];

export function estadoDeGrabacion(
  grabacion: { fecha: string; crudos: number; guiones: readonly GuionPorConfirmar[] },
  hoy: string,
): EstadoDeGrabacion {
  if (estaConfirmada(grabacion.guiones)) return "confirmada";
  if (grabacion.crudos > 0) return "por_confirmar";
  return grabacion.fecha < hoy ? "falta_carpeta" : "agendada";
}
