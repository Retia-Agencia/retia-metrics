import type { motivoNoGrabadoEnum } from "@/lib/db/schema";

/** Las reglas de una grabación, sin la base (solo el tipo): las comparten el servidor y la pantalla. */

export const MOTIVOS_DE_NO_GRABADO = ["falto_tiempo", "no_gusto"] as const satisfies readonly (typeof motivoNoGrabadoEnum.enumValues)[number][];
export type MotivoDeNoGrabado = (typeof MOTIVOS_DE_NO_GRABADO)[number];

export interface GuionPorConfirmar {
  /** Tiene una pieza vigente: se grabó. */
  tienePieza: boolean;
  motivo: MotivoDeNoGrabado | null;
}

export const estaPendiente = (guion: GuionPorConfirmar) => !guion.tienePieza && guion.motivo === null;

/** Confirmada no se guarda: lo está cuando lleva guiones y de cada uno se sabe qué pasó. */
export const estaConfirmada = (guiones: readonly GuionPorConfirmar[]) => guiones.length > 0 && !guiones.some(estaPendiente);

/** Un guion que se puede llevar a otra grabación: nunca se llevó, o en la anterior faltó tiempo. */
export const quedoLibre = (guion: GuionPorConfirmar & { grabacionId: string | null }) =>
  !guion.tienePieza && (guion.grabacionId === null || guion.motivo === "falto_tiempo");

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
