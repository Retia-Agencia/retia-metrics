import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { eventoParaAgendar, horarioDelEvento, horasDisponibles, reservarCita, type CitaReservada, type HorarioDeEvento } from "@/lib/calendly/escritura";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { huellaDeCita } from "@/lib/calendly/huella";
import { calls, deals, leads } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { fechaHoraEnBogota } from "@/lib/format";
import { esquemaDiaDeCalendario } from "@/lib/rangos";
import { vigente } from "@/lib/queries/vigente";
import { esDeFluxi, exigirQueNoSeaDeFluxi } from "@/lib/fluxi/cita";
import { llamadaYaPudoOcurrir } from "./estado-de-llamada";
import { esquemaLinkDeReunion, instante } from "./llamadas";
import { dejarNotaDelSistema } from "./nota-del-sistema";

/**
 * Cómo se elige la hora de una cita al agendar o reagendar (ticket 386, O3): UNA sola
 * implementación para la ficha del deal y para el MCP. Hay dos caminos y los dos viven aquí:
 *
 * - `calendly`: el CRM reserva la cita por la API de Calendly (`POST /invitees`), a nombre del
 *   lead y con el closer o el round robin del deal. Es un efecto externo.
 * - `manual`: la cita se agendó fuera de Calendly; el CRM solo guarda día, hora y link.
 */

export const esquemaDiaDeAgenda = esquemaDiaDeCalendario;
export const esquemaHoraDeAgenda = z.string().regex(/^\d{2}:\d{2}$/, "La hora debe ser HH:MM.");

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
 * Ticket 530 (Mani, 9-dic). La reserva en Calendly es un efecto externo que la transacción del CRM no revierte, y
 * NO se cancela si la escritura falla después: el webhook de Calendly registra toda reserva y la cuelga de su deal
 * (`registrarLlamadaDeCalendly`, idempotente por la huella), así que el webhook es la fuente de verdad de las
 * citas. Cancelar le mandaría al lead una confirmación y luego una cancelación por una operación que falló.
 * Lo que sí se hace es decir la verdad: quien reserva anota la reserva aceptada con `anotarReserva`, y quien abre
 * la transacción (`avisandoReservaSinRegistrar`) cambia el error por `ReservaSinRegistrar`.
 */
interface ReservaAceptada {
  dealId: string;
  /** La hora pedida: Calendly reserva exactamente esa. */
  fecha: Date;
  /** El invitado de Calendly, nulo si no se alcanzó a leer el cuerpo de la reserva. */
  uuidInvitado: string | null;
  /** Reemplaza una cita agendada: la anterior sigue activa en Calendly hasta que el webhook registre la nueva. */
  reagenda: boolean;
}
export type AnotarReserva = (reserva: ReservaAceptada) => void;

/** El error que ve la persona cuando Calendly aceptó la reserva y el CRM no alcanzó a registrarla. */
export class ReservaSinRegistrar extends ErrorDeApp {
  constructor(readonly fecha: Date) {
    super(
      `La cita sí quedó reservada en Calendly para el ${fechaHoraEnBogota(fecha)} (hora de Bogotá), pero el CRM no alcanzó a registrarla. Se registra sola en unos segundos; no la vuelvas a agendar.`,
      500,
    );
  }
}

/**
 * ¿El CRM sí tiene la cita en el deal? Pasa si la escritura respondió error después de su commit, o si el webhook
 * ya la colgó: entonces la reserva no es el problema y sale el error original. Se pregunta por la huella del
 * invitado; por la fecha solo si el cuerpo de la reserva no se pudo leer y no es una reagenda. En una reagenda sin
 * huella la respuesta es siempre no: la cita vieja sigue agendada tras el rollback y, a la misma hora, la fecha
 * daría un falso sí que esconde la reserva nueva. Si la base no contesta, se asume que no.
 */
async function citaRegistradaEnElDeal(db: Db, reserva: ReservaAceptada): Promise<boolean> {
  if (!reserva.uuidInvitado && reserva.reagenda) return false;
  try {
    const misma = reserva.uuidInvitado
      ? eq(calls.huellaFila, huellaDeCita(reserva.uuidInvitado))
      : and(eq(calls.fechaAgenda, reserva.fecha), eq(calls.resultado, "agendada"));
    const [fila] = await db
      .select({ id: calls.id })
      .from(calls)
      .where(and(eq(calls.dealId, reserva.dealId), misma, vigente(calls)));
    return fila != null;
  } catch {
    return false;
  }
}

/**
 * Corre la escritura que reserva en Calendly. Si falla después de que Calendly aceptó la reserva y el CRM no la
 * tiene, deja una nota en el deal con la base de afuera (la transacción fallida ya no escribe), para que el closer
 * la vea si el webhook nunca llega, y lanza `ReservaSinRegistrar` en vez del error original, que va al log y no a
 * la persona. La ficha del deal y `confirmar_cambio` del MCP envuelven aquí su transacción.
 */
export async function avisandoReservaSinRegistrar<T>(
  db: Db,
  escribir: (anotarReserva: AnotarReserva) => Promise<T>,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<T> {
  const anotada: { reserva?: ReservaAceptada } = {};
  try {
    return await escribir((reserva) => { anotada.reserva = reserva; });
  } catch (error) {
    const reserva = anotada.reserva;
    if (!reserva || await citaRegistradaEnElDeal(db, reserva)) throw error;
    console.error("[agenda] la cita quedó reservada en Calendly y el CRM no la registró", error);
    try {
      await dejarNotaDelSistema(
        db,
        reserva.dealId,
        `La cita de Calendly del ${fechaHoraEnBogota(reserva.fecha)} quedó reservada, pero el CRM no la había registrado cuando falló la escritura. Calendly avisa y se registra sola; si en unos minutos no aparece en el deal, ese aviso no llegó: revisa la cita en Calendly antes de agendar otra.${reserva.reagenda ? " La cita anterior sigue activa en Calendly hasta que ese aviso registre la nueva." : ""}`,
        opciones.origen ?? "app",
      );
    } catch (falla) {
      console.error("[agenda] no se pudo dejar la nota de la reserva sin registrar", falla);
    }
    throw new ReservaSinRegistrar(reserva.fecha);
  }
}

/** Reserva en Calendly y anota la reserva apenas Calendly la acepta, aunque lo que sigue falle. */
export async function reservarParaDeal(
  db: Db,
  dealId: string,
  fecha: Date,
  opciones: { anotarReserva: AnotarReserva; reagenda?: true },
): Promise<CitaReservada> {
  const invitado = await invitadoDelDeal(db, dealId);
  const evento = await eventoParaAgendar(db, dealId);
  return reservarCita(evento.token, {
    eventTypeUri: evento.eventTypeUri,
    startTime: fecha,
    invitado,
    conLocation: evento.conLocation,
    tracking: evento.tracking,
    alAceptar: (uuidInvitado) => opciones.anotarReserva({ dealId, fecha, uuidInvitado, reagenda: opciones.reagenda ?? false }),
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
 * transacción; ver `avisandoReservaSinRegistrar`). Devuelve lo que `agregarLlamada` y `reagendarLlamada` reciben.
 */
export async function citaElegida(
  db: Db,
  dealId: string,
  horaElegida: HoraElegida,
  { anotarReserva, reagendaDe }: { anotarReserva: AnotarReserva; /** La llamada que se mueve, si es una reagenda. */ reagendaDe?: string },
): Promise<{ cita: CitaReservada } | { fechaAgenda: Date; linkCalendly?: string }> {
  const elegida = resolverHoraElegida(horaElegida);
  if (reagendaDe) await exigirCitaQueSeMueveAqui(db, reagendaDe);
  if (horaElegida.tipo === "calendly") {
    return { cita: await reservarParaDeal(db, dealId, elegida.fecha, { anotarReserva, ...(reagendaDe ? { reagenda: true } : {}) }) };
  }
  return { fechaAgenda: elegida.fecha, linkCalendly: elegida.link };
}

/** Mira solo la llamada que se mueve, antes de reservar: mover en Calendly una cita de Fluxi dejaría a la persona con dos citas aunque la escritura se rechace. */
export async function exigirCitaQueSeMueveAqui(db: Db, callId: string): Promise<void> {
  const [llamada] = await db.select({ origen: calls.origen }).from(calls).where(and(eq(calls.id, callId), vigente(calls)));
  if (llamada) exigirQueNoSeaDeFluxi(llamada.origen, "mover");
}

/** Un deal con una cita `agendada` vigente no agenda otra: se reagenda esa. */
export async function exigirSinCitaAgendada(db: Db, dealId: string): Promise<void> {
  const [activa] = await db
    .select({ id: calls.id, fechaAgenda: calls.fechaAgenda, origen: calls.origen })
    .from(calls)
    .where(and(eq(calls.dealId, dealId), eq(calls.resultado, "agendada"), vigente(calls)));
  const comoMoverla = esDeFluxi(activa?.origen) ? "muévela en Fluxi" : "reagéndala";
  if (activa?.fechaAgenda && llamadaYaPudoOcurrir(activa.fechaAgenda, new Date())) {
    throw new ErrorDeApp(`El deal ya tiene una cita agendada (del ${fechaHoraEnBogota(activa.fechaAgenda)}) que ya pasó sin resultado: márcala (realizada, no show o fallida) o ${comoMoverla} antes de agendar otra.`, 409);
  }
  if (activa) throw new ErrorDeApp(`El deal ya tiene una cita agendada${esDeFluxi(activa.origen) ? " en Fluxi: muévela allá" : ""}.`, 409);
}
