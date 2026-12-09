import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { cancelarCita, eventoParaAgendar, horarioDelEvento, horasDisponibles, reservarCita, type CitaReservada, type HorarioDeEvento } from "@/lib/calendly/escritura";
import { huellaDeCita } from "@/lib/calendly/huella";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { calls, deals, leads } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { fechaHoraEnBogota } from "@/lib/format";
import { vigente } from "@/lib/queries/vigente";
import { instante } from "./llamadas";
import { dejarNotaDelSistema } from "./nota-del-sistema";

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

/**
 * Ticket 530. La reserva en Calendly es un efecto externo: si la escritura del CRM falla después, la
 * transacción no la revierte y el lead queda invitado a una llamada que el CRM no tiene. Quien reserva
 * registra con `alFallar` cómo deshacerla; quien abre la transacción (`compensandoSiFalla`) la corre si
 * esa transacción falla, con la base de afuera, porque la transacción fallida ya no escribe. Devuelve si
 * quedó pendiente.
 */
export type Compensacion = (dbFuera: Db) => Promise<{ pendiente: boolean }>;
export type AlFallar = (compensacion: Compensacion) => void;

/**
 * Corre `escribir` y, si falla, corre una vez cada compensación que registró y relanza el error
 * ORIGINAL: la compensación nunca tapa por qué falló la escritura. La ficha del deal y
 * `confirmar_cambio` del MCP envuelven aquí su transacción.
 */
export async function compensandoSiFalla<T>(
  db: Db,
  escribir: (alFallar: AlFallar) => Promise<T>,
  opciones: { alQuedarPendiente?: () => void } = {},
): Promise<T> {
  const compensaciones: Compensacion[] = [];
  try {
    return await escribir((compensacion) => { compensaciones.push(compensacion); });
  } catch (error) {
    let pendiente = false;
    for (const compensar of compensaciones) {
      try {
        pendiente = (await compensar(db)).pendiente || pendiente;
      } catch (falla) {
        // Ni la cancelación ni la nota se pudieron escribir: el log es el único rastro que queda.
        console.error("[agenda] no se pudo compensar una reserva de Calendly", falla);
        pendiente = true;
      }
    }
    if (pendiente) opciones.alQuedarPendiente?.();
    throw error;
  }
}

/**
 * ¿El CRM sí guardó la cita en este deal? Pasa cuando la escritura respondió error después de su
 * commit, o cuando el webhook de Calendly ya colgó la cita del deal: esa no se cancela. Si la base no
 * contesta se asume que no: lo más probable es que la base sea la que hizo fallar la escritura, y una
 * cancelación de más la reconcilia el webhook de cancelación, mientras que una cita huérfana no la ve nadie.
 */
async function citaGuardadaEnElDeal(db: Db, dealId: string, uuidInvitado: string): Promise<boolean> {
  try {
    const [fila] = await db
      .select({ id: calls.id })
      .from(calls)
      .where(and(eq(calls.dealId, dealId), eq(calls.huellaFila, huellaDeCita(uuidInvitado)), vigente(calls)));
    return fila != null;
  } catch {
    return false;
  }
}

/**
 * Cancela una vez la reserva que el CRM no guardó. Si la cancelación falla, el deal queda con una nota
 * para cancelarla a mano, el mismo rastro que deja la cancelación diferida (`cancelarCitaEnCalendly`).
 */
async function cancelarReservaNoGuardada(
  db: Db,
  reserva: { token: string; dealId: string; cita: CitaReservada; origen: OrigenOperativo },
): Promise<{ pendiente: boolean }> {
  if (await citaGuardadaEnElDeal(db, reserva.dealId, reserva.cita.uuidInvitado)) return { pendiente: false };
  try {
    await cancelarCita(reserva.token, reserva.cita.uriEvento, "No se pudo registrar la cita");
    return { pendiente: false };
  } catch {
    await dejarNotaDelSistema(
      db,
      reserva.dealId,
      `La cita de Calendly del ${fechaHoraEnBogota(reserva.cita.fecha)} quedó reservada pero el CRM no la pudo guardar, y no se pudo cancelar. Cancélala en Calendly antes de agendar de nuevo.`,
      reserva.origen,
    );
    return { pendiente: true };
  }
}

/** Reserva en Calendly y registra con `alFallar` la cancelación por si la escritura del CRM falla después. */
export async function reservarParaDeal(
  db: Db,
  dealId: string,
  fecha: Date,
  opciones: { alFallar: AlFallar; origen?: OrigenOperativo },
): Promise<CitaReservada> {
  const invitado = await invitadoDelDeal(db, dealId);
  const evento = await eventoParaAgendar(db, dealId);
  const cita = await reservarCita(evento.token, {
    eventTypeUri: evento.eventTypeUri,
    startTime: fecha,
    invitado,
    conLocation: evento.conLocation,
    tracking: evento.tracking,
  });
  opciones.alFallar((dbFuera) => cancelarReservaNoGuardada(dbFuera, { token: evento.token, dealId, cita, origen: opciones.origen ?? "app" }));
  return cita;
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
 * Valida la hora y, si es de Calendly, RESERVA la cita (efecto externo: la transacción no la revierte,
 * la cancela la compensación que se registra en `alFallar`). Devuelve lo que `agregarLlamada` y
 * `reagendarLlamada` reciben.
 */
export async function citaElegida(
  db: Db,
  dealId: string,
  horaElegida: HoraElegida,
  opciones: { alFallar: AlFallar; origen?: OrigenOperativo },
): Promise<{ cita: CitaReservada } | { fechaAgenda: Date; linkCalendly?: string }> {
  const elegida = resolverHoraElegida(horaElegida);
  if (horaElegida.tipo === "calendly") return { cita: await reservarParaDeal(db, dealId, elegida.fecha, opciones) };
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
