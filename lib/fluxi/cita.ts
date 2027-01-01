import { ErrorDeApp } from "@/lib/errors";

/**
 * Lo que distingue a una cita de Fluxi de las demás, sin base: la usan el servidor y la pantalla. Su agente la agenda, la
 * mueve y la cancela; el CRM solo registra qué pasó en la llamada.
 */

export const esDeFluxi = (origen: string | null | undefined): boolean => origen === "fluxi";

/** La cita en Fluxi. Recibe el id de la cita, no la huella de la llamada: la huella lleva `:2`, `:3`… al moverse y el enlace no. */
export const enlaceDeCitaDeFluxi = (appointmentId: string): string =>
  `https://app.fluxi.co/chatbot?appointment=fluxi:${encodeURIComponent(appointmentId)}`;

const MENSAJE = {
  mover: "Esta cita es de Fluxi: muévela allá, con «Abrir en Fluxi». El cambio llega solo al CRM.",
  cancelar: "Esta cita es de Fluxi: cancélala allá, con «Abrir en Fluxi». El cambio llega solo al CRM.",
  completar: "La fecha y el closer de esta cita los pone Fluxi: cámbialos allá, con «Abrir en Fluxi». El cambio llega solo al CRM.",
} as const;

export function exigirQueNoSeaDeFluxi(origen: string, accion: keyof typeof MENSAJE): void {
  if (esDeFluxi(origen)) throw new ErrorDeApp(MENSAJE[accion], 409);
}

/** «Cancelada» se marca a mano solo si Fluxi ya canceló la cita: antes de eso seguiría viva allá. */
export function exigirQueFluxiLaHayaCancelado({ origen, raw }: { origen: string; raw: unknown }): void {
  if ((raw as { canceladaEnFluxi?: unknown } | null)?.canceladaEnFluxi !== true) exigirQueNoSeaDeFluxi(origen, "cancelar");
}
