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

/** Los pasos de la página de una grabación, en orden. */
export const PASOS_DE_GRABACION = ["guiones", "crudo", "cruce", "edicion"] as const;
export type PasoDeGrabacion = (typeof PASOS_DE_GRABACION)[number];

/** El paso que toca. */
export function pasoDeGrabacion({ crudos, guiones }: { crudos: number; guiones: readonly GuionPorConfirmar[] }): PasoDeGrabacion {
  if (guiones.length === 0) return "guiones";
  if (estaConfirmada(guiones)) return "edicion";
  return crudos === 0 ? "crudo" : "cruce";
}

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
