import { and, desc, eq, gt, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { calls, changeLog, deals } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { editarConRastro } from "@/lib/crm/rastro";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { moverEtapa, MovimientoRechazado } from "@/lib/deals/mover-etapa";
import { NOMBRE_DE_PENDIENTE, type EtapaDeal, type PendienteDeal } from "@/lib/deals/etapas";
import { dejarNotaDelSistema } from "@/lib/deals/nota-del-sistema";
import { fechaHoraEnBogota } from "@/lib/format";
import { normalizarEmail } from "@/lib/ingesta/identidad";
import { camposDeInvitadoCalendly, rawDelInvitado, type EventoDeCalendly } from "./evento-webhook";
import { closerHost } from "./emparejar-llamada";
import { conjuntoDeEventosDelPrograma, eventoEsDelPrograma } from "./pertenencia";
import { registrarNovedadCalendly } from "@/lib/notificaciones-calendly/notificaciones";
import { partirCitaPorReagenda, type NuevaCitaDeReagenda } from "@/lib/deals/llamadas";
import { agendaDeOrigen } from "@/lib/deals/estado-de-llamada";
import type { CitaACancelar } from "./una-cita-activa";
import {
  closersConCalendly,
  efectoSobreElDeal,
  huellaDeCita,
  registrarLlamadaDeCalendly,
  type LlamadaRegistrada,
} from "./colgar-llamada";

/**
 * Lo que un evento de Calendly le hace a la llamada y al deal (ticket 096, A5: webhook).
 * La ruta verifica y lee; aqui se escribe. Todo con el actor SISTEMA, por el rastro (ADR
 * 0042) y por `moverEtapa()`: nunca la etapa a mano.
 *
 * | Evento                                   | Llamada                         | Deal                              |
 * | ---------------------------------------- | ------------------------------- | --------------------------------- |
 * | `invitee.created`                        | la registra el escritor         | colgada/suelta (emparejador)      |
 * | `invitee.created` con `old_invitee`      | conserva la vieja y crea otra llamada | a Agendado si `unaCitaMueveAAgendado` |
 * | `invitee.canceled` (sin reagenda)        | `cancelada` si seguia `agendada`| Agendado + Re-agenda (PR1)        |
 * | `invitee.canceled` de una reagenda       | nada: la cita nueva la procesa  | nada                              |
 * | `invitee_no_show.created`                | `no_show` si seguia `agendada`  | Agendado + Re-agenda (PR1)        |
 * | `invitee_no_show.deleted`                | vuelve a `agendada`             | Agendado, sin pendiente (E7)      |
 *
 * **Idempotente:** Calendly reintenta. Cada rama mira la huella antes de escribir, asi que
 * repetir un evento no escribe nada. **Fuera de orden:** la reagenda funciona en los dos
 * ordenes: la mitad cancelada nunca escribe y la cita nueva parte la fila anterior. Un
 * evento sobre una cita que el CRM no conoce se guarda en el sobre y no
 * inventa nada.
 *
 * El motor manda: si al deal le falta un requisito (p. ej. la llamada cancelada no es la
 * ultima del deal, porque ya hay otra agendada), el movimiento se rechaza, la llamada queda
 * marcada y el rechazo se devuelve para que la entrega lo diga.
 */

export type EfectoDeEvento =
  | { tipo: "registrada"; llamada: LlamadaRegistrada; citasACancelar: CitaACancelar[] }
  | { tipo: "reagendada"; callId: string; movioAAgendado: boolean; citasACancelar: CitaACancelar[]; rechazo?: string }
  | { tipo: "marcada"; callId: string; resultado: "cancelada" | "no_show" | "agendada"; etapa: EtapaDeal | null; rechazo?: string }
  /** El evento no cambia nada: repetido, la mitad vieja de una reagenda, o ya estaba asi. */
  | { tipo: "sin_cambio"; motivo: string }
  /** La cita no es de ninguna llamada del CRM: no se inventa. */
  | { tipo: "desconocida"; uuidInvitado: string }
  /** Org compartida: la cita es de un evento que no es del programa (ADR 0098). No se escribe. */
  | { tipo: "otro_programa"; eventType: string | null }
  | { tipo: "ignorado"; evento: string };

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };
const enTransaccion = <T>(db: Db, fn: (tx: Db) => Promise<T>) =>
  (db as unknown as Transaccion).transaction(fn);

/** Aplica un evento ya leido y verificado al programa de la URL. */
export async function aplicarEventoDeCalendly(
  db: Db,
  programId: string,
  evento: EventoDeCalendly,
): Promise<EfectoDeEvento> {
  switch (evento.tipo) {
    case "ignorado":
      return { tipo: "ignorado", evento: evento.evento };
    case "agendada":
      if (evento.uuidAnterior) {
        const reagenda = await reagendar(db, programId, evento, evento.uuidAnterior);
        if (reagenda) return reagenda;
      }
      // Org compartida (ADR 0098): una cita de un evento que no es del programa no crea
      // llamada. Pero lo que el CRM YA conoce va antes del filtro: una huella que ya existe
      // (reintento, o la registro el 052) o una reagenda cuyo `old_invitee` es una llamada
      // del programa se procesan como siempre, aunque su evento no este en el conjunto.
      if (!(await citaConocida(db, programId, evento)) && !(await citaEsDelPrograma(db, programId, evento.eventType))) {
        return { tipo: "otro_programa", eventType: evento.eventType };
      }
      const llamada = await registrarLlamadaDeCalendly(db, programId, {
          uuidInvitado: evento.uuidInvitado,
          inicio: evento.inicio,
          correoInvitado: evento.correoInvitado,
          correoHost: evento.correoHost,
          linkCalendly: evento.joinUrl,
          ...camposDeInvitadoCalendly(evento),
          claveEvento: evento.claveEvento,
        });
      return {
        tipo: "registrada",
        llamada,
        citasACancelar: llamada.tipo === "colgada" ? llamada.citasACancelar : [],
      };
    case "cancelada":
      if (evento.reagendada) {
        return { tipo: "sin_cambio", motivo: "Es la mitad vieja de una reagenda: la procesa la cita nueva." };
      }
      return marcarFallida(db, programId, evento.uuidInvitado, "cancelada", evento.claveEvento);
    case "no_show":
      return marcarFallida(db, programId, evento.uuidInvitado, "no_show", evento.claveEvento);
    case "no_show_retirado":
      return retirarNoShow(db, programId, evento.uuidInvitado, evento.claveEvento);
  }
}

/**
 * ¿El CRM ya conoce esta cita? Una huella `calendly:<uuid>` que ya existe (reintento, o la
 * creo el 052) o una reagenda cuyo `old_invitee` apunta a una llamada del programa. En esos
 * casos la cita se procesa como siempre, aunque su evento no este en el conjunto (ADR 0098
 * punto 3). `incluyendoAnulados` para la existencia: una cita registrada y anulada sigue
 * siendo esa cita.
 */
async function citaConocida(
  db: Db,
  programId: string,
  evento: Extract<EventoDeCalendly, { tipo: "agendada" }>,
): Promise<boolean> {
  const huellas = [huellaDeCita(evento.uuidInvitado)];
  if (evento.uuidAnterior) huellas.push(huellaDeCita(evento.uuidAnterior));
  const [fila] = await db
    .select({ id: calls.id })
    .from(calls)
    .where(and(eq(calls.programId, programId), inArray(calls.huellaFila, huellas), incluyendoAnulados(calls)))
    .limit(1);
  return Boolean(fila);
}

/** ¿El evento de la cita es del programa? Lee el conjunto y pregunta (ADR 0098). */
async function citaEsDelPrograma(db: Db, programId: string, eventType: string | null): Promise<boolean> {
  const conjunto = await conjuntoDeEventosDelPrograma(db, programId);
  return eventoEsDelPrograma({ eventType, ...conjunto });
}

/** La llamada VIGENTE de una cita, con la etapa de su deal (si tiene uno vigente). */
async function llamadaDeLaCita(tx: Db, programId: string, uuidInvitado: string) {
  const [fila] = await tx
    .select({
      llamada: calls,
    })
    .from(calls)
    .where(and(eq(calls.programId, programId), eq(calls.huellaFila, huellaDeCita(uuidInvitado)), vigente(calls)));
  return fila ? conEtapaDelDeal(tx, fila.llamada) : null;
}

type LlamadaConEtapa = typeof calls.$inferSelect & { etapa: EtapaDeal | null; pendiente: PendienteDeal | null };

/** La llamada con la etapa de su deal vigente, como la piden `reagendarCita` y `marcarCitaFallida`. */
export async function conEtapaDelDeal(tx: Db, llamada: typeof calls.$inferSelect): Promise<LlamadaConEtapa> {
  if (!llamada.dealId) return { ...llamada, etapa: null, pendiente: null };
  const [deal] = await tx
    .select({ etapa: deals.etapa, pendiente: deals.pendiente })
    .from(deals)
    .where(and(eq(deals.id, llamada.dealId), vigente(deals)));
  return { ...llamada, etapa: deal?.etapa ?? null, pendiente: deal?.pendiente ?? null };
}

/**
 * Una REAGENDA conserva la cita anterior en su fecha y crea otra para la fecha nueva.
 * Devuelve `null` si no hay llamada vieja, y entonces la nueva se registra normalmente.
 */
async function reagendar(
  db: Db,
  programId: string,
  cita: Extract<EventoDeCalendly, { tipo: "agendada" }>,
  uuidAnterior: string,
): Promise<EfectoDeEvento | null> {
  return enTransaccion(db, async (tx) => {
    // Repetido: la cita nueva ya tiene su llamada (esta u otra entrega la movio antes).
    const [yaEsta] = await tx
      .select({ id: calls.id })
      .from(calls)
      // `incluyendoAnulados`: una cita registrada y anulada sigue siendo esa cita.
      .where(
        and(
          eq(calls.programId, programId),
          eq(calls.huellaFila, huellaDeCita(cita.uuidInvitado)),
          incluyendoAnulados(calls),
        ),
      );
    if (yaEsta) return { tipo: "sin_cambio", motivo: "La reagenda ya estaba registrada." } as const;

    const vieja = await llamadaDeLaCita(tx, programId, uuidAnterior);
    if (!vieja) return null;

    const etiqueta = vieja.emailLead ?? normalizarEmail(cita.correoInvitado) ?? vieja.id;
    const host = closerHost(cita.correoHost, await closersConCalendly(tx, programId));
    return reagendarCita(tx, {
      vieja,
      etiqueta,
      claveEvento: cita.claveEvento,
      nueva: {
        huellaFila: huellaDeCita(cita.uuidInvitado),
        fechaAgenda: cita.inicio,
        calendlyHostEmail: cita.correoHost,
        closerUserId: host,
        linkCalendly: cita.joinUrl,
        origen: "calendly",
        raw: rawDelInvitado(cita),
        notas: null,
      },
    });
  });
}

/** Lo que una reagenda le hace a la llamada y al deal, venga de Calendly o de Fluxi (592). Corre en la transacción de quien llama. */
export async function reagendarCita(
  tx: Db,
  { vieja, nueva, etiqueta, claveEvento }: {
    vieja: LlamadaConEtapa;
    nueva: NuevaCitaDeReagenda & { fechaAgenda: Date; closerUserId: string | null };
    etiqueta: string;
    claveEvento: string;
  },
): Promise<Extract<EfectoDeEvento, { tipo: "reagendada" }>> {
  let llamadaAAdoptar = vieja;
  if (["reagendada", "no_show", "cancelada"].includes(vieja.resultado) && vieja.dealId) {
    const [marcaDeReagenda] = await tx
      .select({ detectadoEn: changeLog.detectadoEn })
      .from(changeLog)
      .where(and(
        eq(changeLog.tabla, "calls"),
        eq(changeLog.registroId, vieja.id),
        eq(changeLog.campo, "resultado"),
        eq(changeLog.valorNuevo, vieja.resultado),
      ))
      .orderBy(desc(changeLog.detectadoEn))
      .limit(1);
    if (marcaDeReagenda) {
      const [crm] = await tx
        .select({
          llamada: calls,
          etapa: deals.etapa,
          pendiente: deals.pendiente,
        })
        .from(calls)
        .innerJoin(deals, and(eq(deals.id, calls.dealId), vigente(deals)))
        .where(and(
          eq(calls.dealId, vieja.dealId),
          eq(calls.origen, "crm"),
          eq(calls.resultado, "agendada"),
          isNull(calls.huellaFila),
          // `now()` es estable dentro de la transacción de la reagenda CRM: la marca y
          // la llamada sucesora pueden compartir timestamp aunque la creación ocurra después.
          gte(calls.createdAt, marcaDeReagenda.detectadoEn),
          vigente(calls),
        ))
        .orderBy(desc(calls.createdAt))
        .limit(1);
      if (crm) llamadaAAdoptar = { ...crm.llamada, etapa: crm.etapa, pendiente: crm.pendiente };
    }
  }

  const callId = await partirCitaPorReagenda(tx, {
    vieja: llamadaAAdoptar,
    actorId: null,
    etiqueta,
    nueva,
  });

  if (llamadaAAdoptar.dealId) {
    await registrarNovedadCalendly(tx, {
      programId: vieja.programId,
      dealId: llamadaAAdoptar.dealId,
      callId,
      tipo: "cita_reagendada",
      claveEvento,
    });
  }

  if (!llamadaAAdoptar.dealId || llamadaAAdoptar.etapa === null || llamadaAAdoptar.etapa === "ganado_completo" || llamadaAAdoptar.etapa === "cierre_perdido") {
    return { tipo: "reagendada", callId, movioAAgendado: false, citasACancelar: [] };
  }
  const efecto = await efectoSobreElDeal(tx, llamadaAAdoptar.dealId, callId, nueva.closerUserId, etiqueta, nueva.fechaAgenda);
  return {
    tipo: "reagendada",
    callId,
    movioAAgendado: efecto.movioAAgendado,
    citasACancelar: efecto.citasACancelar,
    rechazo: efecto.rechazo,
  };
}

/**
 * Cancelada o no-show: la llamada `agendada` pasa a ese resultado y, si el deal esta en
 * Agendado, el sistema le pone Re-agenda (PR1). Una llamada que ya no esta `agendada`
 * (ocurrio, ya fallo) no se pisa: Grain o el closer ya dijeron algo mas fuerte.
 */
async function marcarFallida(
  db: Db,
  programId: string,
  uuidInvitado: string,
  resultado: "cancelada" | "no_show",
  claveEvento: string,
): Promise<EfectoDeEvento> {
  return enTransaccion(db, async (tx) => {
    const llamada = await llamadaDeLaCita(tx, programId, uuidInvitado);
    if (!llamada) return { tipo: "desconocida", uuidInvitado } as const;
    if (llamada.resultado !== "agendada") {
      return { tipo: "sin_cambio", motivo: `La llamada ya estaba en ${llamada.resultado}.` } as const;
    }
    return marcarCitaFallida(tx, llamada, resultado, claveEvento);
  });
}

/** Lo que una cancelación o un no-show le hace a una llamada `agendada` y a su deal, venga de Calendly o de Fluxi (592). */
export async function marcarCitaFallida(
  tx: Db,
  llamada: LlamadaConEtapa,
  resultado: "cancelada" | "no_show",
  claveEvento: string,
): Promise<EfectoDeEvento> {
  await editarConRastro(
    { db: tx, tabla: calls, nombreTabla: "calls", actorId: null, etiqueta: llamada.emailLead ?? llamada.id },
    llamada.id,
    { resultado },
  );
  if (llamada.dealId) {
    await registrarNovedadCalendly(tx, {
      programId: llamada.programId,
      dealId: llamada.dealId,
      callId: llamada.id,
      tipo: resultado === "cancelada" ? "cita_cancelada" : "cita_no_show",
      claveEvento,
    });
  }
  return moverDealDeLaLlamada(tx, llamada, "agendado", "reagenda", resultado);
}

/** Calendly retira un no-show: la llamada vuelve a `agendada` y el deal de Re-agenda a Agendado. */
async function retirarNoShow(db: Db, programId: string, uuidInvitado: string, claveEvento: string): Promise<EfectoDeEvento> {
  return enTransaccion(db, async (tx) => {
    const llamada = await llamadaDeLaCita(tx, programId, uuidInvitado);
    if (!llamada) return { tipo: "desconocida", uuidInvitado } as const;
    if (llamada.resultado !== "no_show") {
      return { tipo: "sin_cambio", motivo: `La llamada está en ${llamada.resultado}, no en no_show.` } as const;
    }
    if (llamada.dealId) {
      const [posterior] = await tx
        .select({ id: calls.id })
        .from(calls)
        .where(and(
          eq(calls.dealId, llamada.dealId),
          gt(calls.createdAt, llamada.createdAt),
          isNotNull(calls.fechaAgenda),
          vigente(calls),
        ))
        .limit(1);
      if (posterior) {
        return { tipo: "sin_cambio", motivo: "El deal ya tiene una cita vigente posterior." } as const;
      }
    }
    await editarConRastro(
      { db: tx, tabla: calls, nombreTabla: "calls", actorId: null, etiqueta: llamada.emailLead ?? llamada.id },
      llamada.id,
      { resultado: "agendada" },
    );
    if (llamada.dealId) {
      await registrarNovedadCalendly(tx, {
        programId,
        dealId: llamada.dealId,
        callId: llamada.id,
        tipo: "cita_no_show_corregida",
        claveEvento,
      });
    }
    return moverDealDeLaLlamada(tx, llamada, "agendado", null, "agendada", "reagenda");
  });
}

/** Mueve el deal de la llamada `de → a` por el motor, solo si esta en `de`. */
async function moverDealDeLaLlamada(
  tx: Db,
  llamada: LlamadaConEtapa,
  de: EtapaDeal,
  pendienteA: PendienteDeal | null,
  resultado: "cancelada" | "no_show" | "agendada",
  pendienteEsperado?: PendienteDeal,
): Promise<EfectoDeEvento> {
  if (!llamada.dealId || llamada.etapa !== de || (pendienteEsperado && llamada.pendiente !== pendienteEsperado)) {
    return { tipo: "marcada", callId: llamada.id, resultado, etapa: llamada.etapa };
  }
  try {
    const hecho = await moverEtapa(tx, { dealId: llamada.dealId, a: de, pendiente: pendienteA, actor: { tipo: "sistema" } });
    const fecha = llamada.fechaAgenda ? fechaHoraEnBogota(llamada.fechaAgenda) : "una fecha desconocida";
    const texto = resultado === "agendada"
      ? `Llegó una cita nueva para el ${fecha}: se limpió el pendiente ${NOMBRE_DE_PENDIENTE.reagenda}.`
      : `${agendaDeOrigen(llamada.origen)} marcó la cita del ${fecha} como ${resultado === "no_show" ? "no asistió" : "cancelada"}: queda el pendiente ${NOMBRE_DE_PENDIENTE.reagenda}.`;
    await dejarNotaDelSistema(tx, llamada.dealId, texto);
    return { tipo: "marcada", callId: llamada.id, resultado, etapa: hecho.a };
  } catch (e) {
    // El motor dice que falta algo (p. ej. hay otra llamada mas reciente): la llamada
    // queda marcada y el deal no se mueve.
    if (e instanceof MovimientoRechazado) {
      return { tipo: "marcada", callId: llamada.id, resultado, etapa: llamada.etapa, rechazo: e.message };
    }
    throw e;
  }
}
