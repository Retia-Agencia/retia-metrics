import { and, inArray } from "drizzle-orm";
import { citaDeCalendly, type FetchLike } from "@/lib/calendly/cita";
import { tokenDeCalendlyDelPrograma } from "@/lib/calendly/escritura";
import { uuidDeHuella } from "@/lib/calendly/huella";
import { calls } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { incluyendoAnulados } from "@/lib/queries/vigente";
import { pideRevisarSuReserva, razonParaNoRecuperar, type EstadoDeReserva, type ReservasDeCitas } from "./anulacion";
import type { EntradaDeshacerEvento } from "./deshacer";
import { esAnulacion, gruposQueVuelven, leerEventosDelDeal } from "./grupos";

async function estadoDeLaReserva(db: Db, llamada: typeof calls.$inferSelect, fetch?: FetchLike): Promise<EstadoDeReserva> {
  try {
    const cita = await citaDeCalendly({
      token: await tokenDeCalendlyDelPrograma(db, llamada.programId),
      correo: llamada.emailLead ?? "",
      uuidInvitado: uuidDeHuella(llamada.huellaFila)!,
      fetch,
      // Si el correo no casa, se busca alrededor de cuando se agendó: una cita vieja queda fuera de las recientes de hoy.
      ahora: llamada.createdAt,
    });
    if (!cita) return "sin_respuesta";
    return cita.cancelada ? "cancelada" : "vigente";
  } catch {
    // Calendly caído o desconectado no impide recuperar: quien deshace recibe el aviso de que no se comprobó.
    return "sin_respuesta";
  }
}

/**
 * Las reservas de Calendly de las citas que volverían al deshacer esta anulación. Solo lee, y se llama ANTES de abrir la
 * transacción de `deshacerEvento`: adentro no hay red. Vacío si el evento no es una anulación con citas de Calendly sin resultado.
 */
export async function reservasDeLoQueVuelve(
  db: Db,
  { dealId, evento }: Pick<EntradaDeshacerEvento, "dealId" | "evento">,
  opciones: { fetch?: FetchLike } = {},
): Promise<ReservasDeCitas> {
  if (evento.tipo !== "cambio") return new Map();
  const eventos = await leerEventosDelDeal(db, dealId);
  const grupo = eventos?.grupos.find((filas) => filas.some((fila) => fila.id === evento.changeLogId));
  if (!eventos || !grupo || !esAnulacion(grupo) || razonParaNoRecuperar(eventos, grupo)) return new Map();
  const ids = gruposQueVuelven(eventos, grupo).filter((otro) => otro[0].tabla === "calls").map((otro) => otro[0].registroId!);
  if (ids.length === 0) return new Map();
  const llamadas = await db.select().from(calls).where(and(inArray(calls.id, ids), incluyendoAnulados(calls)));
  return new Map(await Promise.all(llamadas.filter(pideRevisarSuReserva)
    .map(async (llamada) => [llamada.id, await estadoDeLaReserva(db, llamada, opciones.fetch)] as const)));
}
