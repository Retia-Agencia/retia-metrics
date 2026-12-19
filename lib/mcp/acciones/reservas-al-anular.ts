import { z } from "zod";
import { cancelarReservasAnuladas, nombrarReservas, type CancelacionDeCita } from "@/lib/calendly/una-cita-activa";
import type { Db } from "@/lib/db/tipos";
import type { AplicacionAccionMcp, RevisionAccionMcp } from "./tipos";

/**
 * La pregunta de anular_llamada y anular_deal sobre las reservas vivas en Calendly (ADR 0096 punto 6b, ticket 546): sí por
 * defecto. En un lote por `seleccion` va en los argumentos comunes, así se responde una vez.
 */
export const ARGUMENTO_CANCELAR_EN_CALENDLY = z.boolean().default(true)
  .describe("Si la anulación deja citas futuras de Calendly, cancela también sus reservas (sí por defecto). Con false quedan vivas en Calendly.");

export const QUE_HACE_AFUERA_AL_ANULAR =
  "Si anula una cita futura de Calendly y no se dijo que no, cancela también su reserva después de guardar; al lead le llega el correo de cancelación de Calendly y deshacer no la restaura.";

/** Lo que la vista previa dice de Calendly: qué reservas se cancelan y con qué fecha, o cuáles quedan vivas. */
export function revisionDeReservas(
  reservas: readonly CancelacionDeCita[],
  cancelar: boolean,
): { resumen: string | null; fila: Pick<RevisionAccionMcp, "efectoExterno" | "queHaceAfuera" | "aviso"> } {
  if (reservas.length === 0) return { resumen: null, fila: { efectoExterno: false } };
  const cuales = nombrarReservas(reservas);
  const una = reservas.length === 1;
  if (!cancelar) {
    return {
      resumen: `${cuales} ${una ? "sigue viva" : "siguen vivas"} en Calendly`,
      fila: {
        efectoExterno: false,
        aviso: `No cancela ${cuales} en Calendly: el lead puede llegar a una reunión que el CRM ya no tiene. ${una ? "Cancélala" : "Cancélalas"} allá si no va.`,
      },
    };
  }
  return {
    resumen: `cancela en Calendly ${cuales}`,
    fila: {
      efectoExterno: true,
      queHaceAfuera: `Cancela en Calendly ${cuales} después de guardar; al lead le llega el correo de cancelación de Calendly y deshacer no la restaura.`,
    },
  };
}

/** La cancelación corre después del commit (`diferido`), solo si se pidió y hay reservas: una cita pasada no llega aquí. */
export function diferirCancelacion(reservas: readonly CancelacionDeCita[], cancelar: boolean): AplicacionAccionMcp {
  if (!cancelar || reservas.length === 0) return {};
  return {
    diferido: (db: Db) => cancelarReservasAnuladas(db, reservas, { origen: "mcp" }).then((pendiente) => ({ pendiente })),
  };
}
