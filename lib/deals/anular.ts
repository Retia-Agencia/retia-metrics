import { eq, and } from "drizzle-orm";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { abonos, calls, deals } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { eventoDeCreacion, deshacerEvento } from "@/lib/deshacer/deshacer";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { reservasQueCancelaLaAnulacion, type CancelacionDeCita } from "@/lib/calendly/una-cita-activa";
import { exigirAbonoVisible, exigirDealVisible, exigirLlamadaVisible } from "./alcance";
import { anularAbono } from "./abonos";
import { anularDeal } from "./anular-deal";
import { anularLlamada } from "./llamadas";
import type { ActorDeDeal } from "./permiso";

type Actor = ActorDeDeal & { operaComoCloser: boolean };
type Opciones = { origen: OrigenOperativo; ahora?: Date };

/**
 * Anula el deal y sus llamadas. Devuelve las reservas de Calendly que quedaron vivas sin registro: quien llama decide si
 * las cancela (`cancelarReservasAnuladas`) después del commit, nunca dentro de la transacción (ADR 0096 punto 6b).
 */
export async function anularDealComo(db: Db, actor: Actor, datos: { dealId: string; motivo?: string | null }, opciones: Opciones): Promise<CancelacionDeCita[]> {
  await exigirDealVisible(db, actor, datos.dealId);
  const reservas = await reservasQueCancelaLaAnulacion(db, { dealId: datos.dealId }, opciones.ahora);
  const evento = await eventoDeCreacion(db, "deals", datos.dealId);
  if (evento) {
    await deshacerEvento(db, actor, { dealId: datos.dealId, evento: { tipo: "cambio", changeLogId: evento }, motivo: datos.motivo ?? undefined }, { origen: opciones.origen });
  } else {
    await anularDeal(db, actor, { dealId: datos.dealId, motivo: datos.motivo ?? undefined }, { origen: opciones.origen });
  }
  return reservas;
}

export async function anularAbonoComo(db: Db, actor: Actor, datos: { abonoId: string; motivo?: string | null }, opciones: Opciones): Promise<{ etapa: typeof deals.$inferSelect.etapa; movioElDeal: boolean }> {
  const visible = await exigirAbonoVisible(db, actor, datos.abonoId);
  const [antes] = await db.select({ etapa: deals.etapa, anuladoEn: abonos.anuladoEn }).from(abonos).innerJoin(deals, eq(deals.id, abonos.dealId))
    .where(and(eq(abonos.id, datos.abonoId), incluyendoAnulados(abonos), incluyendoAnulados(deals)));
  if (!antes) throw new ErrorDeApp("No existe el deal.", 404);
  if (antes.anuladoEn) throw new ErrorDeApp("Ese abono ya está anulado.", 409);
  const evento = await eventoDeCreacion(db, "abonos", datos.abonoId);
  if (!evento) return anularAbono(db, actor, { abonoId: datos.abonoId, motivo: datos.motivo ?? undefined }, opciones);
  await deshacerEvento(db, actor, {
    dealId: visible.dealId,
    evento: { tipo: "cambio", changeLogId: evento },
    motivo: datos.motivo ?? undefined,
  }, opciones);
  const [despues] = await db.select({ etapa: deals.etapa }).from(deals)
    .where(and(eq(deals.id, visible.dealId), vigente(deals)));
  if (!despues) throw new ErrorDeApp("No existe el deal.", 404);
  return { etapa: despues.etapa, movioElDeal: despues.etapa !== antes.etapa };
}

/** Anula una llamada con deal. Como `anularDealComo`, devuelve la reserva de Calendly que quedó viva, si la hay. */
export async function anularLlamadaComo(db: Db, actor: Actor, datos: { callId: string; motivo?: string | null }, opciones: Opciones): Promise<CancelacionDeCita[]> {
  const visible = await exigirLlamadaVisible(db, actor, datos.callId);
  if (visible.dealId == null) throw new ErrorDeApp("La llamada no pertenece a un deal.", 409);
  const reservas = await reservasQueCancelaLaAnulacion(db, { callId: datos.callId }, opciones.ahora);
  const [{ origen }] = await db.select({ origen: calls.origen }).from(calls).where(and(eq(calls.id, datos.callId), incluyendoAnulados(calls)));
  // Una cita de Fluxi no la creó una persona, así que nunca tiene alta que deshacer. Una de Calendly agendada desde el CRM tiene alta propia, pero deshacerla no pregunta por su reserva: se anula directo.
  const evento = origen === "calendly" ? null : await eventoDeCreacion(db, "calls", datos.callId);
  if (evento) {
    await deshacerEvento(db, actor, { dealId: visible.dealId, evento: { tipo: "cambio", changeLogId: evento }, motivo: datos.motivo ?? undefined }, { origen: opciones.origen });
  } else {
    await anularLlamada(db, actor, datos, { origen: opciones.origen, aceptaCitaDeCalendly: true });
  }
  return reservas;
}
