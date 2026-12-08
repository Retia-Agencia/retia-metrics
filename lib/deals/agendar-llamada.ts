import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { eventoParaAgendar, horarioDelEvento, horasDisponibles, reservarCita, type CitaReservada, type HorarioDeEvento } from "@/lib/calendly/escritura";
import { calls, deals, leads } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { vigente } from "@/lib/queries/vigente";
import { instante } from "./llamadas";

/**
 * Cómo se elige la hora de una cita al agendar o reagendar (ticket 386, O3): UNA sola
 * implementación para la ficha del deal y para el MCP. Hay dos caminos y los dos viven aquí:
 *
 * - `calendly`: el CRM reserva la cita por la API de Calendly (`POST /invitees`), a nombre del
 *   lead y con el closer o el round robin del deal. Es un efecto externo.
 * - `manual`: la cita se agendó fuera de Calendly; el CRM solo guarda día, hora y link.
 */

export const esquemaDiaDeAgenda = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe ser YYYY-MM-DD.");
export const esquemaHoraDeAgenda = z.string().regex(/^\d{2}:\d{2}$/, "La hora debe ser HH:MM.");

export const esquemaLinkDeReunion = z.string().url("El link de la reunión no es una URL válida.");

export const esquemaHoraElegida = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("calendly"), fecha: z.date({ message: "La fecha de la cita no es válida." }) }),
  z.object({
    tipo: z.literal("manual"),
    dia: esquemaDiaDeAgenda,
    hora: esquemaHoraDeAgenda,
    link: esquemaLinkDeReunion,
  }),
]);
export type HoraElegida = z.infer<typeof esquemaHoraElegida>;

/** El instante de la cita y, si es manual, su link. Una cita en el pasado se rechaza. */
export function resolverHoraElegida(elegida: HoraElegida): { fecha: Date; link?: string } {
  const fecha = elegida.tipo === "calendly" ? elegida.fecha : instante(elegida.dia, elegida.hora);
  if (fecha.getTime() <= Date.now()) throw new ErrorDeApp("La fecha de la cita tiene que estar en el futuro.", 400);
  return elegida.tipo === "manual" ? { fecha, link: elegida.link } : { fecha };
}

/** A nombre de quién se reserva en Calendly: el lead del deal, con su correo. */
export async function invitadoDelDeal(db: Db, dealId: string): Promise<{ nombre: string; correo: string }> {
  const [invitado] = await db
    .select({ nombre: leads.nombre, correo: leads.emailNormalizado })
    .from(deals)
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .where(and(eq(deals.id, dealId), vigente(deals)));
  if (!invitado?.correo) throw new ErrorDeApp("El lead no tiene correo para reservar en Calendly.", 422);
  return { nombre: invitado.nombre ?? invitado.correo, correo: invitado.correo };
}

export async function reservarParaDeal(db: Db, dealId: string, fecha: Date): Promise<CitaReservada> {
  const invitado = await invitadoDelDeal(db, dealId);
  const evento = await eventoParaAgendar(db, dealId);
  return reservarCita(evento.token, {
    eventTypeUri: evento.eventTypeUri,
    startTime: fecha,
    invitado,
    conLocation: evento.conLocation,
    tracking: evento.tracking,
  });
}

/**
 * Las horas libres para agendar la llamada de un deal (lectura, no reserva nada): el evento del closer
 * dueño, o el round robin del programa si el deal aún está en setteo, y su horario semanal. La pantalla
 * (`horasDisponiblesAccion`) y el MCP (`horas_disponibles`) llaman esta misma función.
 */
export async function horasLibresDelDeal(
  db: Db,
  dealId: string,
  desde: Date,
  hasta: Date,
): Promise<{ horas: Date[]; etiqueta: string; horario: HorarioDeEvento | null }> {
  const evento = await eventoParaAgendar(db, dealId);
  const [horas, horario] = await Promise.all([
    horasDisponibles(evento.token, evento.eventTypeUri, desde, hasta),
    horarioDelEvento(evento.token, evento.eventTypeUri),
  ]);
  return { horas, etiqueta: evento.etiqueta, horario };
}

/**
 * Valida la hora y, si es de Calendly, RESERVA la cita (efecto externo, no se revierte con la
 * transacción). Devuelve lo que `agregarLlamada` y `reagendarLlamada` reciben.
 */
export async function citaElegida(
  db: Db,
  dealId: string,
  horaElegida: HoraElegida,
): Promise<{ cita: CitaReservada } | { fechaAgenda: Date; linkCalendly?: string }> {
  const elegida = resolverHoraElegida(horaElegida);
  if (horaElegida.tipo === "calendly") return { cita: await reservarParaDeal(db, dealId, elegida.fecha) };
  return { fechaAgenda: elegida.fecha, linkCalendly: elegida.link };
}

/** Un deal con una cita `agendada` vigente no agenda otra: se reagenda esa. */
export async function exigirSinCitaAgendada(db: Db, dealId: string): Promise<void> {
  const [activa] = await db
    .select({ id: calls.id })
    .from(calls)
    .where(and(eq(calls.dealId, dealId), eq(calls.resultado, "agendada"), vigente(calls)));
  if (activa) throw new ErrorDeApp("El deal ya tiene una cita agendada.", 409);
}
