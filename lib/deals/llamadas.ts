import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { esquemaDiaDeCalendario } from "@/lib/rangos";
import { motivoDeLaLista, exigirTextoDelMotivo } from "@/lib/deals/motivo-con-texto";
import { calls, deals, leads } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { esquemaUrlHttps } from "@/lib/enlaces/guardados";
import { fechaHoraEnBogota, instanteDeBogota } from "@/lib/format";
import { trabajaLeads, type Rol } from "@/lib/auth/roles";
import { crearConRastro, editarConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { dejarNotaDelActor } from "./nota-del-sistema";
import type { FetchLike } from "@/lib/calendly/cita";
import { type CitaReservada } from "@/lib/calendly/escritura";
import { adoptarSueltaDeCita, huellaDeCita } from "@/lib/calendly/colgar-llamada";
import {
  cancelarCitaEnCalendly,
  cancelarCitasReemplazadas,
  esCancelacionDeCitaActiva,
  reemplazarCitasAnteriores,
  type CancelacionDeCita,
  type CitaACancelar,
} from "@/lib/calendly/una-cita-activa";
import { hechosDeLlamadas, moverEtapa, RESULTADOS_FALLIDOS } from "./mover-etapa";
import { puedeTrabajarDeal } from "./permiso";
import { NOMBRE_DE_ETAPA, transicionPendiente, unaCitaMueveAAgendado, type EtapaDeal } from "./etapas";
import { agendaDeOrigen, ETIQUETA_DE_RESULTADO, porQueAunNoOcurrio } from "./estado-de-llamada";
import { ORIGENES_DE_SUELTA_ASIGNABLE } from "@/lib/calendly/suelta";
import { exigirQueNoSeaDeFluxi } from "@/lib/fluxi/cita";
import { estaAgendada, fueCancelada } from "./resultados-de-llamada";

/**
 * Agregar una llamada NATIVA a un deal, y completar la `agendada` que el sistema dejó
 * sin fecha (ticket 057, ADR 0037, ADR 0015, ADR 0049, decisión del 24-sep "un deal,
 * muchas llamadas").
 *
 * Una llamada es trabajo sobre una OPORTUNIDAD concreta (ADR 0037, enmienda al 0010):
 * cuelga del deal, no de la persona. Por eso una llamada nativa **no puede existir sin
 * deal** —la única Call sin deal es la suelta que trae Calendly y no se pudo colgar
 * sin duda (ADR 0049), que no nace aquí sino en el emparejador del ticket 096—.
 *
 * ## Quién puede
 *
 * Registrar una llamada es trabajar el lead: lo hace quien `trabajaLeads` (closer o
 * developer, ADR 0025 — nunca `rol === "closer"` a mano, o el developer queda afuera).
 * Un gerente administra pero no registra (ADR 0003), así que no puede. Y además tiene
 * que ser el DUEÑO del deal: reclamar un deal sin dueño es el ticket 070, fuera de
 * alcance, así que aquí un deal sin dueño se rechaza con un mensaje que lo dice.
 *
 * ## Toda escritura de `calls` pasa por `crearConRastro`/`editarConRastro`
 *
 * (ADR 0042, guardián `tests/rastro-operativo.test.ts`): la fila y su `change_log` en
 * la misma operación, y el actor sale de la sesión, nunca del input. La lectura del
 * deal y de la llamada pasa por `vigente(...)`/`incluyendoAnulados(...)` de
 * `lib/queries/vigente.ts` (ADR 0026, guardián `tests/vigencia-centralizada.test.ts`).
 *
 * ## La etapa nunca se escribe aquí
 *
 * El único camino para mover `deals.etapa` es `moverEtapa()` (ADR 0037 punto 4). Al
 * agregar una llamada, si el deal está en una etapa que avanza a Agendado, se llama a
 * `moverEtapa()`; la etapa jamás se toca a mano.
 */

/** El actor que registra: siempre una persona (sale de la sesión), con su rol de vista. */
export interface ActorDeLlamada {
  userId: string;
  rol: Rol;
  operaComoCloser: boolean;
}

/**
 * Anula una llamada del CRM con deal. Una cita de Calendly se anula solo si quien llama ya decidió qué pasa con su reserva
 * (`aceptaCitaDeCalendly`, ticket 546): queda anulada con su huella, así el webhook no la vuelve a crear. Una de Fluxi igual,
 * y su cita sigue viva allá: el CRM no la cancela (592). Sin ese permiso
 * (deshacer el registro) se rechaza como antes, para que nadie deje la reserva viva sin que se le pregunte.
 */
export async function anularLlamada(
  db: Db,
  actor: ActorDeLlamada,
  datos: { callId: string; motivo?: string | null },
  contexto: { reversionId?: string; permisoValidado?: true; origen?: OrigenOperativo; aceptaCitaDeCalendly?: true } = {},
): Promise<void> {
  return normalizando(async () => (db as unknown as Transaccion).transaction(async (tx) => {
    const [llamada] = await tx.select().from(calls)
      .where(and(eq(calls.id, datos.callId), incluyendoAnulados(calls)));
    if (!llamada) throw new ErrorDeApp("No existe la llamada.", 404);
    const citaAceptada = ORIGENES_DE_SUELTA_ASIGNABLE.includes(llamada.origen) && contexto.aceptaCitaDeCalendly;
    if (llamada.origen !== "crm" && !citaAceptada) {
      const agenda = agendaDeOrigen(llamada.origen);
      throw new ErrorDeApp(`Esta llamada viene de ${agenda} y no se anula desde aquí: se cancela la cita en ${agenda} o, si no se hizo, se marca como fallida.`, 409);
    }
    if (llamada.dealId == null) throw new ErrorDeApp("Esta llamada no tiene deal: no se anula por este camino.", 409);
    const [deal] = await tx.select().from(deals)
      .where(and(eq(deals.id, llamada.dealId), incluyendoAnulados(deals)));
    if (!deal) throw new ErrorDeApp("No existe el deal.", 404);
    if (!contexto?.permisoValidado && !puedeTrabajarDeal(actor, deal)) throw new ErrorDeApp("No puedes anular esta llamada.", 403);
    if (llamada.anuladoEn) throw new ErrorDeApp("La llamada ya está anulada.", 409);
    await editarConRastro(
      { db: tx, tabla: calls, nombreTabla: "calls", actorId: actor.userId, etiqueta: llamada.emailLead ?? llamada.id, reversionId: contexto.reversionId, operacionId: crypto.randomUUID(), origen: contexto.origen ?? "app" },
      llamada.id,
      { anuladoEn: new Date(), anuladoPor: actor.userId, motivoAnulacion: datos.motivo?.trim() || null },
    );
    await reagendaSiQuedoSinCita(tx, deal, contexto.origen ?? "app");
  }));
}

/**
 * Un Agendado que se queda sin cita en pie porque se anuló la suya necesita otra: el sistema le pone Re-agenda (PR1), igual
 * que a una llamada fallida, y la bandeja lo muestra en «Re-agenda sin fecha» (Mani, ticket 554 hallazgo 15). Deshacer la
 * anulación lo quita (`quitarReagendaDeLaAnulacion`). Si le queda otra cita, o ya tiene un pendiente, no cambia nada.
 */
async function reagendaSiQuedoSinCita(tx: Db, deal: typeof deals.$inferSelect, origen: OrigenOperativo): Promise<void> {
  if (deal.etapa !== "agendado" || deal.pendiente != null || deal.anuladoEn != null) return;
  const llamadas = await tx.select({ resultado: calls.resultado, fechaAgenda: calls.fechaAgenda }).from(calls)
    .where(and(eq(calls.dealId, deal.id), vigente(calls)))
    .orderBy(desc(calls.createdAt));
  const hechos = hechosDeLlamadas(llamadas);
  if (hechos.tieneLlamadaConFecha || !hechos.llamadaFallida) return;
  await moverEtapa(tx, { dealId: deal.id, a: "agendado", pendiente: "reagenda", actor: { tipo: "sistema" }, origen });
}

/** `unaCitaMueveAAgendado` es la única regla para el efecto de una cita nueva. */

type Transaccion = {
  transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T>;
};

function exigirQueLaLlamadaYaPudoOcurrir(fechaAgenda: Date | null, ahora: Date): void {
  const mensaje = porQueAunNoOcurrio(fechaAgenda, ahora);
  if (mensaje != null) throw new ErrorDeApp(mensaje, 409);
}

export const esquemaLinkDeReunion = esquemaUrlHttps("El link de la reunión no es una URL válida.");

/**
 * Datos de una llamada nativa que se agrega a un deal. La fecha de agenda es un
 * INSTANTE (`timestamptz`), no un día de calendario: quien la arma la construye en
 * Bogotá (`-05:00`), nunca con `new Date(a, m, d)` ni `toISOString().slice(0, 10)`.
 */
const esquemaAgregarLlamada = z.object({
  dealId: z.string().uuid("El deal no es válido."),
  fechaAgenda: z.date({ message: "Falta la fecha de la cita." }),
  linkCalendly: esquemaLinkDeReunion.optional(),
  notas: z.string().trim().min(1).optional(),
});

export type DatosAgregarLlamada = z.input<typeof esquemaAgregarLlamada>;
export type DatosAgregarCita = { dealId: string; cita: CitaReservada; notas?: string };

/** Lo que dejó `agregarLlamada`: el id de la llamada y si el deal se movió a Agendado. */
export interface LlamadaAgregada {
  callId: string;
  /** `true` si el deal pasó a Agendado (`unaCitaMueveAAgendado`); `false` si no cambió. */
  movioAAgendado: boolean;
}

/**
 * Agrega una llamada nativa a un deal vigente y abierto, con el actor como dueño de la
 * llamada (`closer_user_id`), y —según la etapa del deal— la mueve a Agendado.
 *
 * La llamada nace con `deal_id`, `program_id` y `cohort_id` HEREDADOS del deal (no los
 * pasa el llamador: el deal es la frontera, ADR 0043), `resultado = "agendada"` y
 * `origen = "crm"`. La fecha de agenda es lo que satisface el requisito
 * `llamada_con_fecha` de las flechas a Agendado, así que se escribe ANTES de mover, en
 * la misma transacción del motor cuando corresponde.
 */
export async function agregarLlamada(
  db: Db,
  actor: ActorDeLlamada,
  datos: DatosAgregarLlamada | DatosAgregarCita,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<LlamadaAgregada> {
  const escrito = await agregarLlamadaSinCalendly(db, actor, datos, opciones);
  await cancelarCitasReemplazadas(db, escrito.citasACancelar, opciones);
  return { callId: escrito.callId, movioAAgendado: escrito.movioAAgendado };
}

/**
 * Lo mismo que `agregarLlamada` sin la cancelación posterior en Calendly: devuelve las citas
 * que quedaron reemplazadas para que quien llama las cancele DESPUÉS de confirmar su
 * transacción (el MCP las cancela en su paso diferido, como `marcarFallidaSinCalendly`).
 */
export async function agregarLlamadaSinCalendly(
  db: Db,
  actor: ActorDeLlamada,
  datos: DatosAgregarLlamada | DatosAgregarCita,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<LlamadaAgregada & { citasACancelar: CitaACancelar[] }> {
  const origen = opciones.origen ?? "app";
  return normalizando(async () => {
    const reservado = "cita" in datos ? datos.cita : null;
    const { dealId, fechaAgenda, linkCalendly, notas } = reservado
      ? { dealId: datos.dealId, fechaAgenda: reservado.fecha, linkCalendly: reservado.joinUrl ?? undefined, notas: datos.notas }
      : esquemaAgregarLlamada.parse(datos);

    exigirQueTrabajeLeads(actor);

    // Una transaccion: la llamada y el movimiento a Agendado van juntos o no va
    // ninguno. Sin ella, un rechazo del motor dejaria la llamada creada y el deal
    // en su etapa vieja. `moverEtapa` abre la suya adentro (savepoint), igual que
    // cuando la llama la ingesta.
    const escrito = await (db as unknown as Transaccion).transaction(async (db) => {
      const { deal, emailLead } = await dealAbiertoDelActor(db, dealId, actor);

      if (reservado) {
        const existente = await adoptarSueltaDeCita(db, deal.programId, reservado.uuidInvitado, { id: deal.id, cohortId: deal.cohortId });
        if (existente.estado !== "no_existe") {
          if (unaCitaMueveAAgendado(deal.etapa, deal.pendiente)) {
            await moverEtapa(db, {
              dealId: deal.id,
              a: "agendado",
              actor: { tipo: "usuario", userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser },
              origen,
            });
          }
          const citasACancelar = await reemplazarCitasAnteriores(db, { dealId: deal.id, callIdNueva: existente.callId, origen });
          return { callId: existente.callId, movioAAgendado: unaCitaMueveAAgendado(deal.etapa, deal.pendiente), citasACancelar };
        }
      }

      const callId = await crearConRastro(
        {
          db,
          tabla: calls,
          nombreTabla: "calls",
          actorId: actor.userId,
          etiqueta: emailLead ?? deal.id,
          origen,
        },
        {
          dealId: deal.id,
          programId: deal.programId,
          cohortId: deal.cohortId,
          emailLead,
          closerUserId: actor.userId,
          fechaAgenda,
          linkCalendly: linkCalendly ?? null,
          calendlyHostEmail: reservado?.hostEmail ?? null,
          ...(reservado ? { huellaFila: huellaDeCita(reservado.uuidInvitado), origen: "calendly" } : { origen: "crm" }),
          resultado: "agendada" as const,
          notas: notas ?? null,
        },
      );
      const citasACancelar = reservado
        ? await reemplazarCitasAnteriores(db, { dealId: deal.id, callIdNueva: callId, origen })
        : [];

      // La etapa nunca se escribe aquí: el motor ve la llamada recién creada en la misma transacción.
      if (unaCitaMueveAAgendado(deal.etapa, deal.pendiente)) {
        await moverEtapa(db, {
          dealId: deal.id,
          a: "agendado",
          actor: { tipo: "usuario", userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser },
          origen,
        });
        return { callId, movioAAgendado: true, citasACancelar };
      }

      // Si la regla no mueve, la llamada queda registrada sin inventar una transición.
      return { callId, movioAAgendado: false, citasACancelar };
    });
    return escrito;
  });
}

/**
 * Datos para completar la `agendada` que el sistema dejó sin fecha (la que crea la
 * regla de Calendly, ADR 0049, con `closer_user_id` nulo). El dueño del deal le pone la
 * fecha y el link, y queda como su `closer_user_id`, todo por `editarConRastro` para
 * que el `change_log` registre quién lo hizo.
 */
const esquemaCompletarAgendada = z.object({
  callId: z.string().uuid("La llamada no es válida."),
  fechaAgenda: z.date({ message: "Falta la fecha de la cita." }),
  linkCalendly: esquemaLinkDeReunion.optional(),
});

export type DatosCompletarAgendada = z.input<typeof esquemaCompletarAgendada>;

const vacioAUndefined = (valor: unknown) =>
  typeof valor === "string" && valor.trim() === "" ? undefined : valor;
export const esquemaCompletar = z.object({
  callId: z.string().uuid("Llamada inválida."),
  dia: esquemaDiaDeCalendario,
  hora: z.string().regex(/^\d{2}:\d{2}$/, "La hora debe ser HH:MM."),
  linkCalendly: z.preprocess(
    vacioAUndefined,
    esquemaLinkDeReunion.optional(),
  ),
});
export type EntradaCompletarAgendada = z.input<typeof esquemaCompletar>;

export function instante(dia: string, hora: string): Date {
  const valor = instanteDeBogota(dia, hora);
  if (!valor) throw new ErrorDeApp("La fecha y la hora de la cita no son válidas.", 400);
  return valor;
}

/**
 * Completa una llamada `agendada` SIN closer (la que crea el sistema, ADR 0049): el
 * dueño del deal escribe fecha y link, y queda como `closer_user_id`. Por
 * `editarConRastro`, así el `change_log` guarda quién la completó.
 *
 * Solo se completa una llamada que:
 *  - está vigente (no anulada),
 *  - tiene `resultado = "agendada"`,
 *  - todavía no tiene `closer_user_id` (una ya reclamada no se re-completa aquí),
 *  - cuelga de un deal vigente y abierto del que el actor es dueño.
 */
export async function completarAgendada(
  db: Db,
  actor: ActorDeLlamada,
  datos: DatosCompletarAgendada,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<void> {
  return normalizando(async () => {
    const { callId, fechaAgenda, linkCalendly } =
      esquemaCompletarAgendada.parse(datos);

    exigirQueTrabajeLeads(actor);

    return (db as unknown as Transaccion).transaction(async (tx) => {
      const [call] = await tx.select().from(calls).where(and(eq(calls.id, callId), vigente(calls)));
      if (!call) throw new ErrorDeApp("No existe la llamada, o está anulada.", 404);
      if (call.resultado !== "agendada") throw new ErrorDeApp("Solo se completa una llamada agendada.", 409);
      if (call.closerUserId != null) throw new ErrorDeApp("Esta llamada ya tiene closer: no se vuelve a completar.", 409);
      if (call.dealId == null) throw new ErrorDeApp("La llamada está suelta: asígnala a un deal antes de completarla.", 409);
      exigirQueNoSeaDeFluxi(call.origen, "completar");

      const { deal } = await dealAbiertoDelActor(tx, call.dealId, actor);
      await editarConRastro(
        { db: tx, tabla: calls, nombreTabla: "calls", actorId: actor.userId, etiqueta: call.emailLead ?? call.id, origen: opciones.origen ?? "app" },
        call.id,
        { fechaAgenda, closerUserId: actor.userId, ...(linkCalendly !== undefined ? { linkCalendly } : {}) },
      );

      if (unaCitaMueveAAgendado(deal.etapa, deal.pendiente)) {
        await moverEtapa(tx, {
          dealId: deal.id,
          a: "agendado",
          actor: { tipo: "usuario", userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser },
          origen: opciones.origen,
        });
      }
    });
  });
}

// ─────────────────────────────────────────── 058 · pegar el Grain = sucedió

/**
 * Datos para pegar el link de Grain a una llamada (ticket 058). El link es lo único
 * que teclea el closer: el `show`, la fecha y el movimiento a Atendido salen de él.
 *
 * El link se valida SOLO como URL https: el ticket dice explícito que NO se
 * comprueba que sea de Grain de verdad, porque una reja que rechace un link válido de
 * otra herramienta cuesta más de lo que protege.
 */
const esquemaPegarGrain = z.object({
  callId: z.string().uuid("La llamada no es válida."),
  linkGrain: esquemaUrlHttps("El link de la grabación no es una URL válida."),
});

export type DatosPegarGrain = z.input<typeof esquemaPegarGrain>;

/** Lo que dejó `pegarGrain`: si el deal se movió a Atendido, y su etapa final. */
export interface GrainPegado {
  /** `true` si el deal pasó a Atendido; `false` si ya estaba ahí o más adelante. */
  movioAAtendido: boolean;
  etapa: EtapaDeal;
}

/**
 * Pegar el link de Grain **es** decir que la llamada sucedió (ticket 058, ADR 0037):
 * en una sola operación escribe `link_grain`, pone `resultado = "show"`, llena
 * `fecha_llamada` SOLO si estaba vacía (no la pisa), y mueve el deal a **Atendido**
 * por `moverEtapa()` si la tabla lo permite desde la etapa actual.
 *
 * ## Qué transición se usa, y de qué etapa
 *
 * Atendido se alcanza desde Agendado por E8. Exige `llamada_sucedio`, y `resultado = "show"` lo cumple
 * (`ocurrio` en `resultados-de-llamada.ts`). Al pegar Grain el movimiento lo
 * toma `{ tipo: "sistema" }`: el enlace es el hecho que el CRM observa. A mano, el
 * closer puede dar por atendida la ultima llamada vigente con fecha sin inventar Grain.
 *
 * Si el deal no está en Agendado (por ejemplo Atendido o Compromiso Verbal) **no se mueve**:
 * se escribe el Grain y el `show` igual, y `movioAAtendido` sale `false`.
 *
 * ## Todo en UNA transacción
 *
 * La escritura de la llamada y el movimiento van juntos o nada: si el motor rechaza el
 * movimiento, la escritura del Grain se deshace con él.
 */
export async function pegarGrain(
  db: Db,
  actor: ActorDeLlamada,
  datos: DatosPegarGrain,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<GrainPegado> {
  return normalizando(async () => {
    const { callId, linkGrain } = esquemaPegarGrain.parse(datos);

    exigirQueTrabajeLeads(actor);

    // Pegar el Grain escribe el `link_grain` ADEMÁS de marcar el show: el cuerpo común
    // (resultado show, fecha si estaba vacía, movimiento a Atendido) vive en
    // `marcarComoShow`; aquí solo se le suma el campo del enlace.
    return (db as unknown as Transaccion).transaction(async (db) => {
      const { call, deal } = await llamadaVigenteDeDealCompletable(db, callId, actor);
      return marcarComoShow(db, actor, call, deal, { linkGrain }, "Se pegó el link de Grain", opciones.origen ?? "app");
    });
  });
}

// ─────────────────────────────────────────── 177 · "Show" en un clic (sin Grain)

/** Datos para marcar una llamada como show en un clic (ticket 177): solo la llamada. */
const esquemaMarcarShow = z.object({
  callId: z.string().uuid("La llamada no es válida."),
});

export type DatosMarcarShow = z.input<typeof esquemaMarcarShow>;

export const esquemaMarcarConfirmacion = z.object({
  callId: z.string().uuid("La llamada no es válida."),
  confirmacion: z.enum(["confirmada"]).nullable(),
});

export type DatosMarcarConfirmacion = z.input<typeof esquemaMarcarConfirmacion>;

/** Marca, cambia o limpia la confirmación sin alterar el resultado ni la etapa del deal. */
export async function marcarConfirmacion(
  db: Db,
  actor: ActorDeLlamada,
  datos: DatosMarcarConfirmacion,
  contexto: { reversionId?: string; origen?: OrigenOperativo } = {},
): Promise<void> {
  return normalizando(async () => {
    const { callId, confirmacion } = esquemaMarcarConfirmacion.parse(datos);
    exigirQueTrabajeLeads(actor);
    const { call } = await llamadaVigenteDeDealCorregible(db, callId, actor);
    if (!estaAgendada(call.resultado)) {
      throw new ErrorDeApp("La llamada ya tiene resultado: la confirmación solo aplica a citas agendadas.", 409);
    }
    if (call.confirmacion === confirmacion) return;
    await editarConRastro(
      {
        db,
        tabla: calls,
        nombreTabla: "calls",
        actorId: actor.userId,
        etiqueta: call.emailLead ?? call.id,
        reversionId: contexto.reversionId,
        origen: contexto.origen ?? "app",
      },
      call.id,
      { confirmacion, confirmacionEn: confirmacion == null ? null : new Date() },
    );
  });
}

/** Confirma las citas agendadas visibles de un programa; una omisión no frena el resto. */
export async function marcarConfirmacionMasiva(
  db: Db,
  actor: ActorDeLlamada,
  programId: string,
  callIds: string[],
): Promise<{ marcadas: number; omitidas: number }> {
  let marcadas = 0;
  let omitidas = 0;
  for (const callId of callIds) {
    try {
      const [call] = await db.select({ programId: calls.programId, resultado: calls.resultado })
        .from(calls)
        .where(and(eq(calls.id, callId), vigente(calls)));
      if (!call || call.programId !== programId || call.resultado !== "agendada") {
        omitidas += 1;
        continue;
      }
      await marcarConfirmacion(db, actor, { callId, confirmacion: "confirmada" });
      marcadas += 1;
    } catch {
      omitidas += 1;
    }
  }
  return { marcadas, omitidas };
}

export const RESULTADOS_CORREGIBLES = ["show", "no_show", "cancelada"] as const;

export const esquemaCorregirResultado = z.object({
  callId: z.string().uuid("La llamada no es válida."),
  resultado: z.enum(RESULTADOS_CORREGIBLES, {
    message: "El resultado tiene que ser show, no_show o cancelada.",
  }),
  motivo: z.string().trim().min(3, "Explica el motivo en al menos 3 caracteres.").max(500),
  motivoReagendaId: z.string().uuid("El motivo de re-agenda no es válido.").optional(),
});

export type DatosCorregirResultado = z.input<typeof esquemaCorregirResultado>;

/** Corrige un resultado resuelto con rastro, nota y el movimiento mínimo del motor. */
export async function corregirResultado(
  db: Db,
  actor: ActorDeLlamada,
  datos: DatosCorregirResultado,
  contexto: { reversionId?: string; origen?: OrigenOperativo } = {},
): Promise<{ etapa: EtapaDeal }> {
  return normalizando(async () => {
    const { callId, resultado, motivo, motivoReagendaId } = esquemaCorregirResultado.parse(datos);
    exigirQueTrabajeLeads(actor);

    return (db as unknown as Transaccion).transaction(async (tx) => {
      const { call, deal } = await llamadaVigenteDeDealCorregible(tx, callId, actor);
      if (!(RESULTADOS_CORREGIBLES as readonly string[]).includes(call.resultado)) {
        throw new ErrorDeApp("Solo se corrige una llamada con resultado Show, No show o Cancelada.", 409);
      }
      if (call.resultado === resultado) {
        throw new ErrorDeApp("El resultado nuevo es igual al actual.", 409);
      }
      // Volver a «Cancelada» sí se puede si Fluxi la canceló: es deshacer una corrección.
      if (fueCancelada(resultado) && (call.raw as { canceladaEnFluxi?: unknown } | null)?.canceladaEnFluxi !== true) {
        exigirQueNoSeaDeFluxi(call.origen, "cancelar");
      }

      await editarConRastro(
        {
          db: tx,
          tabla: calls,
          nombreTabla: "calls",
          actorId: actor.userId,
          etiqueta: call.emailLead ?? call.id,
          reversionId: contexto.reversionId,
          origen: contexto.origen ?? "app",
        },
        call.id,
        {
          resultado,
          ...(resultado === "show" && call.fechaLlamada == null && call.fechaAgenda != null
            ? { fechaLlamada: call.fechaAgenda }
            : {}),
        },
      );

      const antes = call.resultado as (typeof RESULTADOS_CORREGIBLES)[number];
      await dejarNotaDelActor(
        tx,
        deal.id,
        actor.userId,
        `Corrigió el resultado de la llamada${call.fechaAgenda ? ` del ${fechaHoraEnBogota(call.fechaAgenda)}` : ""}: ${ETIQUETA_DE_RESULTADO[antes]} → ${ETIQUETA_DE_RESULTADO[resultado]}. Motivo: ${motivo}`,
        contexto.reversionId,
        contexto.origen ?? "app",
      );

      if (antes === "show" && resultado !== "show" && deal.etapa === "atendido") {
        const hecho = await moverEtapa(tx, {
          dealId: deal.id,
          a: "atendido",
          pendiente: "reagenda",
          actor: { tipo: "usuario", userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser },
          ...(motivoReagendaId !== undefined ? { motivoId: motivoReagendaId } : {}),
          reversionId: contexto.reversionId,
          origen: contexto.origen ?? "app",
        });
        return { etapa: hecho.a };
      }

      if (antes !== "show" && resultado === "show"
        && (deal.etapa === "agendado" || (deal.etapa === "atendido" && deal.pendiente === "reagenda"))) {
        const hecho = await moverEtapa(tx, {
          dealId: deal.id,
          a: "atendido",
          actor: { tipo: "sistema" },
          reversionId: contexto.reversionId,
          origen: contexto.origen ?? "app",
        });
        return { etapa: hecho.a };
      }

      return { etapa: deal.etapa };
    });
  });
}

/**
 * Marcar una llamada como **show** en un clic (ticket 177, decisión de Mani del 3-oct),
 * sin pegar el link de Grain. Hermana de `pegarGrain`: mismo molde (transacción,
 * `llamadaVigenteDeDealCompletable`, `editarConRastro`), misma regla de `fecha_llamada` (se
 * llena solo si estaba vacía) y el mismo movimiento a **Atendido** por `moverEtapa()` si
 * el deal está en Agendado.
 *
 * El Grain deja de ser requisito para decir "la llamada sucedió": `resultado = "show"`
 * cumple `llamada_sucedio` (`ocurrio`). Una llamada show sin Grain no
 * bloquea ningún movimiento; su falta de link sale como alerta amarilla, nunca como reja.
 *
 * Si la llamada ya tiene un resultado (no sigue `agendada`), se rechaza con 409: "marcar
 * show" es la salida de una cita pendiente, no un re-marcado de una llamada ya resuelta
 * (quien pega el Grain sobre una ya atendida usa `pegarGrain`, que solo suma el link).
 */
export async function marcarShow(
  db: Db,
  actor: ActorDeLlamada,
  datos: DatosMarcarShow,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<GrainPegado> {
  return normalizando(async () => {
    const { callId } = esquemaMarcarShow.parse(datos);

    exigirQueTrabajeLeads(actor);

    return (db as unknown as Transaccion).transaction(async (db) => {
      const { call, deal } = await llamadaVigenteDeDealCompletable(db, callId, actor);
      if (call.resultado !== "agendada") {
        throw new ErrorDeApp("Solo se marca como show una llamada agendada.", 409);
      }
      return marcarComoShow(db, actor, call, deal, {}, "Se marcó el resultado de la llamada (show)", opciones.origen ?? "app");
    });
  });
}

/**
 * El cuerpo COMÚN de `pegarGrain` y `marcarShow` (ticket 058, 177): sobre una llamada
 * vigente de un deal del actor, en cualquier etapa (ya leídos por el llamador), escribe
 * `resultado = "show"`, llena `fecha_llamada` SOLO si estaba vacía, y mueve el deal a
 * **Atendido** por `moverEtapa()` solo si está en Agendado. El
 * movimiento lo toma el SISTEMA: el hecho (la llamada sucedió) lo observa el CRM.
 *
 * `extra` suma lo que diferencia a cada llamador: `pegarGrain` pasa `{ linkGrain }` y
 * `marcarShow` no pasa nada. Debe correr DENTRO de una transacción (la abren sus dos
 * llamadores): la escritura de la llamada y el movimiento van juntos o nada.
 */
async function marcarComoShow(
  db: Db,
  actor: ActorDeLlamada,
  call: typeof calls.$inferSelect,
  deal: FilaDeal,
  extra: { linkGrain?: string },
  hecho: string,
  origen: OrigenOperativo,
): Promise<GrainPegado> {
  const ahora = new Date();
  exigirQueLaLlamadaYaPudoOcurrir(call.fechaAgenda, ahora);
  const fechaLlamada = call.fechaAgenda!;

  await editarConRastro(
    {
      db,
      tabla: calls,
      nombreTabla: "calls",
      actorId: actor.userId,
      etiqueta: call.emailLead ?? call.id,
      origen,
    },
    call.id,
    {
      ...(extra.linkGrain !== undefined ? { linkGrain: extra.linkGrain } : {}),
      resultado: "show" as const,
      ...(call.fechaLlamada == null ? { fechaLlamada } : {}),
    },
  );

  if (deal.etapa === "ganado_completo" || deal.etapa === "cierre_perdido") {
    await dejarNotaDelActor(db, deal.id, actor.userId, `${hecho} con el deal en ${NOMBRE_DE_ETAPA[deal.etapa]}.`, undefined, origen);
    return { movioAAtendido: false, etapa: deal.etapa };
  }

  // Solo la cita de un deal Agendado lo lleva a Atendido (E8). Las otras flechas a Atendido son
  // retrocesos (RETRO, A1) o limpian un pendiente (E14): el resultado de una cita no las toma.
  if (deal.etapa === "agendado") {
    const hecho = await moverEtapa(db, {
      dealId: deal.id,
      a: "atendido",
      actor: { tipo: "sistema" },
      origen,
    });
    return { movioAAtendido: true, etapa: hecho.a };
  }

  return { movioAAtendido: false, etapa: deal.etapa };
}

// ─────────────────────────────────────────── 177 · Reagendar: cierra la cita vieja

/**
 * Datos para reagendar una cita (ticket 177): la llamada vieja que se cierra y los datos
 * de la nueva, iguales a los de `agregarLlamada`.
 */
const esquemaReagendar = z.object({
  callId: z.string().uuid("La llamada no es válida."),
  fechaAgenda: z.date({ message: "Falta la fecha de la cita." }),
  motivoId: z.string().uuid("El motivo no es válido.").optional(),
  linkCalendly: esquemaLinkDeReunion.optional(),
  notas: z.string().trim().min(1).optional(),
});

export type DatosReagendar = z.input<typeof esquemaReagendar>;
export type DatosReagendarCita = Omit<DatosReagendar, "fechaAgenda" | "linkCalendly"> & { cita: CitaReservada };

export type NuevaCitaDeReagenda = Pick<
  typeof calls.$inferInsert,
  "closerUserId" | "fechaAgenda" | "huellaFila" | "origen" | "calendlyHostEmail" | "linkCalendly" | "raw" | "notas" | "emailLead"
>;

/**
 * Parte una cita al reagendarla: la fila anterior conserva su fecha y nace otra con
 * la fecha nueva. Es el escritor compartido de esta transición para CRM y Calendly;
 * la adopción de una cita suelta marca la anterior directamente porque no crea otra fila.
 */
export async function partirCitaPorReagenda(
  tx: Db,
  entrada: {
    vieja: typeof calls.$inferSelect;
    nueva: NuevaCitaDeReagenda;
    actorId: string | null;
    etiqueta: string;
    motivoId?: string;
    origen?: OrigenOperativo;
  },
): Promise<string> {
  const { vieja, nueva, actorId, etiqueta, motivoId, origen } = entrada;
  if (vieja.resultado === "agendada") {
    await editarConRastro(
      { db: tx, tabla: calls, nombreTabla: "calls", actorId, etiqueta, origen },
      vieja.id,
      { resultado: "reagendada" as const, ...(motivoId ? { motivoId } : {}) },
    );
  }

  return crearConRastro(
    { db: tx, tabla: calls, nombreTabla: "calls", actorId, etiqueta, origen },
    {
      dealId: vieja.dealId,
      programId: vieja.programId,
      emailLead: vieja.emailLead,
      ...nueva,
      resultado: "agendada" as const,
    },
  );
}

/**
 * Reagendar una cita en un solo acto (ticket 177): marca la cita vieja `reagendada` y
 * crea la nueva, TODO en la misma transacción. Antes esto era "agregar una llamada" y
 * dejaba la vieja `agendada` sin resultado para siempre, saliendo en "Llamadas que ya
 * pasaron sin resultado" del Inbox (176). Calendly ya cierra la vieja (ADR 0049,
 * `eventos-de-cita.ts`); esto hace lo mismo desde la ficha.
 *
 * Solo se reagenda una llamada que sigue `agendada`: una que ya tiene resultado se
 * rechaza con 409 (ya se resolvió con un show, un no-show o una cancelación). La cita
 * nueva nace y mueve el deal con los MISMOS helpers que `agregarLlamada` —no se copia la
 * lógica—: `dealAbiertoDelActor`, `unaCitaMueveAAgendado` y `moverEtapa`.
 */
export async function reagendarLlamada(
  db: Db,
  actor: ActorDeLlamada,
  datos: DatosReagendar | DatosReagendarCita,
  comentarioDelMotivo?: string,
  opciones: { fetch?: FetchLike; ahora?: Date; origen?: OrigenOperativo } = {},
): Promise<LlamadaAgregada & { cancelacionPendiente: boolean }> {
  const escrito = await reagendarLlamadaSinCalendly(db, actor, datos, comentarioDelMotivo, opciones);
  // También al elegir una hora manual hay que liberar la cita vieja en Calendly. Lo único
  // que se omite en ese camino es reservar la nueva (`POST /invitees`).
  const cancelacionPendiente = await cancelarCitaEnCalendly(db, escrito.dealId, escrito.vieja, "Reagendada", opciones);
  return { callId: escrito.callId, movioAAgendado: escrito.movioAAgendado, cancelacionPendiente };
}

/**
 * Lo mismo que `reagendarLlamada` sin cancelar la cita vieja en Calendly: devuelve la cita
 * vieja para que quien llama la cancele DESPUÉS de confirmar su transacción (el MCP, en su
 * paso diferido, como `marcarFallidaSinCalendly`).
 */
export async function reagendarLlamadaSinCalendly(
  db: Db,
  actor: ActorDeLlamada,
  datos: DatosReagendar | DatosReagendarCita,
  comentarioDelMotivo?: string,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<LlamadaAgregada & { dealId: string; vieja: typeof calls.$inferSelect }> {
  const origen = opciones.origen ?? "app";
  return normalizando(async () => {
    const reservado = "cita" in datos ? datos.cita : null;
    const parsed = reservado
      ? { callId: datos.callId, motivoId: datos.motivoId, notas: datos.notas, fechaAgenda: reservado.fecha, linkCalendly: reservado.joinUrl ?? undefined }
      : esquemaReagendar.parse(datos);
    const { callId, fechaAgenda, motivoId, linkCalendly, notas } = parsed;

    exigirQueTrabajeLeads(actor);

    const escrito = await (db as unknown as Transaccion).transaction(async (db) => {
      // La cita vieja y su deal, con las mismas rejas que las demás mutaciones de llamada.
      const { call: vieja, deal } = await llamadaVigenteDeDealAbierto(db, callId, actor);
      if (vieja.resultado === "reagendada") {
        // Pasa cuando la cita ya se movió en su agenda: el webhook la cerró y creó la nueva mientras la ficha seguía abierta.
        throw new ErrorDeApp(`Esta cita ya quedó reagendada, por ejemplo desde ${agendaDeOrigen(vieja.origen)}. Recarga la página: la cita nueva ya está en el deal.`, 409);
      }
      if (vieja.resultado !== "agendada") {
        throw new ErrorDeApp("Solo se reagenda una llamada agendada.", 409);
      }
      exigirQueNoSeaDeFluxi(vieja.origen, "mover");

      if (motivoId) {
        await exigirTextoDelMotivo(db, motivoId, "reagenda", comentarioDelMotivo ?? notas);
      }

      if (reservado) {
        const existente = await adoptarSueltaDeCita(db, deal.programId, reservado.uuidInvitado, { id: deal.id, cohortId: deal.cohortId });
        if (existente.estado !== "no_existe") {
          await editarConRastro(
            { db, tabla: calls, nombreTabla: "calls", actorId: actor.userId, etiqueta: vieja.emailLead ?? vieja.id, origen },
            vieja.id,
            { resultado: "reagendada" as const, ...(motivoId ? { motivoId } : {}) },
          );
          if (unaCitaMueveAAgendado(deal.etapa, deal.pendiente)) {
            await moverEtapa(db, {
              dealId: deal.id,
              a: "agendado",
              actor: { tipo: "usuario", userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser },
              origen,
            });
          }
          return { callId: existente.callId, movioAAgendado: unaCitaMueveAAgendado(deal.etapa, deal.pendiente), vieja, dealId: deal.id };
        }
      }

      // La nueva cita nace exactamente como en `agregarLlamada`: heredando del deal,
      // `agendada`, `origen = "crm"`, y moviendo a Agendado si la regla lo pide.
      const callId2 = await partirCitaPorReagenda(db, {
        vieja,
        actorId: actor.userId,
        etiqueta: vieja.emailLead ?? deal.id,
        motivoId,
        origen,
        nueva: {
          closerUserId: actor.userId,
          fechaAgenda,
          linkCalendly: linkCalendly ?? null,
          calendlyHostEmail: reservado?.hostEmail ?? null,
          ...(reservado ? { huellaFila: huellaDeCita(reservado.uuidInvitado), origen: "calendly" } : { origen: "crm" }),
          notas: notas ?? null,
        },
      });

      if (unaCitaMueveAAgendado(deal.etapa, deal.pendiente)) {
        await moverEtapa(db, {
          dealId: deal.id,
          a: "agendado",
          actor: { tipo: "usuario", userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser },
          origen,
        });
        return { callId: callId2, movioAAgendado: true, vieja, dealId: deal.id };
      }

      return { callId: callId2, movioAAgendado: false, vieja, dealId: deal.id };
    });
    return escrito;
  });
}

// ─────────────────────────────── 059 · no_show / cancelada → pendiente Re-agenda

/**
 * Los dos resultados de una llamada fallida (ADR 0015). **Siguen siendo distintos**
 * —aviso antes (`cancelada`) no es lo mismo que no apareció (`no_show`)—: que disparen
 * el mismo pendiente Re-agenda no los fusiona.
 *
 * La lista es UNA y vive en `lib/deals/mover-etapa.ts` (el motor la lee para el hecho
 * `llamada_fallida`); aquí se re-exporta para no romper a quien la importa desde este
 * módulo (la server action de acciones de deal). Estuvo copiada en los dos y hoy eran
 * iguales (hallazgo A3 del ticket 114).
 */
export { RESULTADOS_FALLIDOS };

/**
 * Datos para marcar una llamada como fallida (ticket 059).
 */
const esquemaMarcarFallida = z.object({
  callId: z.string().uuid("La llamada no es válida."),
  resultado: z.enum(RESULTADOS_FALLIDOS, {
    message: "El resultado tiene que ser no_show o cancelada.",
  }),
  motivoId: z.string().uuid("El motivo no es válido.").optional(),
});

export type DatosMarcarFallida = z.input<typeof esquemaMarcarFallida>;

/** Lo que dejó `marcarFallida`: la etapa final del deal tras el movimiento. */
export interface LlamadaFallida {
  etapa: EtapaDeal;
  cancelacionPendiente?: boolean;
}

export interface LlamadaFallidaSinCalendly {
  etapa: EtapaDeal;
  cancelacion: CancelacionDeCita | null;
}

/**
 * Marca una llamada como `no_show` o `cancelada` y pone Re-agenda mediante PR1,
 * sin cambiar la etapa Agendado. En una etapa sin flecha a Re-agenda solo escribe el
 * resultado, y solo sobre una cita que sigue `agendada`.
 *
 * En las dos, el requisito de dato es `llamada_fallida`, que mira la ÚLTIMA llamada del
 * deal (`mover-etapa.ts`); por eso el `resultado` se escribe ANTES de mover, en la
 * misma transacción. Desde cualquier otra etapa la tabla no tiene flecha a Re-agenda:
 * se rechaza por el motor (no se inventa transición) tras haber escrito el resultado
 * dentro de la transacción, que entonces se deshace entera.
 */
export async function marcarFallida(
  db: Db,
  actor: ActorDeLlamada,
  datos: DatosMarcarFallida,
  opciones: { fetch?: FetchLike; ahora?: Date; origen?: OrigenOperativo } = {},
): Promise<LlamadaFallida> {
  const escrito = await marcarFallidaSinCalendly(db, actor, datos, opciones);
  const cancelacionPendiente = await ejecutarCancelacionDeCita(db, escrito.cancelacion, opciones);
  return { etapa: escrito.etapa, cancelacionPendiente };
}

export async function ejecutarCancelacionDeCita(
  db: Db,
  cancelacion: CancelacionDeCita | null,
  opciones: { fetch?: FetchLike; ahora?: Date; origen?: OrigenOperativo } = {},
): Promise<boolean> {
  if (!cancelacion) return false;
  return cancelarCitaEnCalendly(db, cancelacion.dealId, cancelacion.llamada, "Cancelada", opciones);
}

export async function marcarFallidaSinCalendly(
  db: Db,
  actor: ActorDeLlamada,
  datos: DatosMarcarFallida,
  opciones: { ahora?: Date; origen?: OrigenOperativo } = {},
): Promise<LlamadaFallidaSinCalendly> {
  return normalizando(async () => {
    const { callId, resultado, motivoId } = esquemaMarcarFallida.parse(datos);

    exigirQueTrabajeLeads(actor);

    const escrito = await (db as unknown as Transaccion).transaction(async (db) => {
      const { call, deal } = await llamadaVigenteDeDealCompletable(db, callId, actor);
      if (fueCancelada(resultado)) exigirQueNoSeaDeFluxi(call.origen, "cancelar");
      const flecha = transicionPendiente(deal.etapa, "reagenda");
      if (!flecha && !estaAgendada(call.resultado)) {
        throw new ErrorDeApp(`Con el deal en ${NOMBRE_DE_ETAPA[deal.etapa]} solo se marca una llamada que sigue agendada. Si el resultado quedó mal, usa Corregir resultado.`, 409);
      }
      if (flecha && motivoId) await motivoDeLaLista(db, motivoId, "reagenda");

      // El resultado se escribe ANTES de mover: `llamada_fallida` mira la última llamada
      // vigente del deal, así que el motor tiene que verlo ya escrito. Ambos van en la
      // misma transacción: si el movimiento se rechaza, el resultado se deshace.
      await editarConRastro(
        {
          db,
          tabla: calls,
          nombreTabla: "calls",
          actorId: actor.userId,
          etiqueta: call.emailLead ?? call.id,
          origen: opciones.origen ?? "app",
        },
        call.id,
        { resultado },
      );

      // Sin flecha a Re-agenda el resultado se guarda solo: el deal ya avanzó, se cerró o espera, y la cita no lo devuelve.
      if (!flecha) {
        await dejarNotaDelActor(
          db,
          deal.id,
          actor.userId,
          `Se marcó el resultado de la llamada (${resultado}) con el deal en ${NOMBRE_DE_ETAPA[deal.etapa]}.`,
          undefined,
          opciones.origen ?? "app",
        );
        return { etapa: deal.etapa, call: { ...call, resultado }, dealId: deal.id };
      }

      // La flecha a Re-agenda decide quién la toma: desde Agendado es del sistema (PR1, el
      // resultado de la llamada es el hecho), desde Atendido es del closer con motivo (PR2).
      const hecho = await moverEtapa(db, {
        dealId: deal.id,
        a: deal.etapa,
        pendiente: "reagenda",
        actor: flecha.quien === "sistema"
          ? { tipo: "sistema" }
          : { tipo: "usuario", userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser },
        ...(motivoId !== undefined ? { motivoId } : {}),
        origen: opciones.origen ?? "app",
      });

      return { etapa: hecho.a, call: { ...call, resultado }, dealId: deal.id };
    });
    const ahora = opciones.ahora ?? new Date();
    const cancelacion = esCancelacionDeCitaActiva(escrito.call, ahora)
      ? { dealId: escrito.dealId, llamada: escrito.call }
      : null;
    return { etapa: escrito.etapa, cancelacion };
  });
}

/**
 * Lee una llamada VIGENTE (no anulada) y el deal ABIERTO del que cuelga, exigiendo que
 * el actor pueda trabajarlo (dueño, o `esAdministrador` — el developer pasa por ahí,
 * igual que en `dealAbiertoDelActor`). La usan las mutaciones que operan sobre una
 * llamada existente (058, 059): comparten el mismo cuerpo de rejas.
 *
 * Una llamada anulada no cuenta en ninguna métrica (ADR 0026) y no se toca; una suelta
 * (sin `deal_id`) tampoco se opera aquí (se asigna primero, ADR 0049).
 */
async function llamadaVigenteDeDealAbierto(
  db: Db,
  callId: string,
  actor: ActorDeLlamada,
): Promise<{ call: typeof calls.$inferSelect; deal: FilaDeal }> {
  const [call] = await db
    .select()
    .from(calls)
    .where(and(eq(calls.id, callId), vigente(calls)));
  if (!call) throw new ErrorDeApp("No existe la llamada, o está anulada.", 404);
  if (call.dealId == null) {
    throw new ErrorDeApp(
      "La llamada está suelta: asígnala a un deal antes de operarla.",
      409,
    );
  }
  const { deal } = await dealAbiertoDelActor(db, call.dealId, actor);
  return { call, deal };
}

/** La variante para decir qué pasó con una cita: vale en cualquier etapa, también con el deal cerrado. */
async function llamadaVigenteDeDealCompletable(
  db: Db,
  callId: string,
  actor: ActorDeLlamada,
): Promise<{ call: typeof calls.$inferSelect; deal: FilaDeal }> {
  const [call] = await db
    .select()
    .from(calls)
    .where(and(eq(calls.id, callId), vigente(calls)));
  if (!call) throw new ErrorDeApp("No existe la llamada, o está anulada.", 404);
  if (call.dealId == null) {
    throw new ErrorDeApp(
      "La llamada está suelta: asígnala a un deal antes de operarla.",
      409,
    );
  }
  const { deal } = await dealDelActor(db, call.dealId, actor, true);
  return { call, deal };
}

/** Un resultado se corrige en cualquier etapa: corregirlo no mueve un deal que ya avanzó. */
async function llamadaVigenteDeDealCorregible(
  db: Db,
  callId: string,
  actor: ActorDeLlamada,
): Promise<{ call: typeof calls.$inferSelect; deal: FilaDeal }> {
  const [call] = await db
    .select()
    .from(calls)
    .where(and(eq(calls.id, callId), vigente(calls)));
  if (!call) throw new ErrorDeApp("No existe la llamada, o está anulada.", 404);
  if (call.dealId == null) {
    throw new ErrorDeApp("La llamada está suelta: asígnala a un deal antes de operarla.", 409);
  }
  const [deal] = await db
    .select()
    .from(deals)
    .where(and(eq(deals.id, call.dealId), incluyendoAnulados(deals)));
  if (!deal) throw new ErrorDeApp("No existe el deal.", 404);
  if (deal.anuladoEn) {
    throw new ErrorDeApp("El deal está anulado: no cuenta en ninguna métrica.", 409);
  }
  if (!puedeTrabajarDeal(actor, deal)) {
    throw new ErrorDeApp("Solo el dueño del deal puede corregir sus llamadas.", 403);
  }
  return { call, deal };
}

/**
 * Registrar una llamada es trabajar el lead: lo hace quien `trabajaLeads` (closer o
 * developer, ADR 0025). Un gerente administra pero no registra (ADR 0003). Nunca se
 * pregunta `rol === "closer"` a mano, o el developer quedaría afuera.
 */
function exigirQueTrabajeLeads(actor: ActorDeLlamada): void {
  if (!trabajaLeads(actor)) {
    throw new ErrorDeApp("Solo un closer registra llamadas de un deal.", 403);
  }
}

/** El deal, tal como sale de la base (con la marca de anulación), con el correo de su lead. */
type FilaDeal = typeof deals.$inferSelect;
interface DealDelActor {
  deal: FilaDeal;
  /** El correo normalizado del lead del deal, para la etiqueta del rastro y `calls.email_lead`. */
  emailLead: string | null;
}

/**
 * Lee el deal por su id y exige que cuente y que el actor pueda trabajarlo:
 *  - existe (`incluyendoAnulados` para verlo aunque esté anulado y dar el mensaje justo),
 *  - no está anulado (un deal anulado no cuenta en ninguna métrica, ADR 0038),
 *  - está abierto (no `ganado_completo` ni `cierre_perdido`), salvo con `permiteCerrado`: un deal cerrado no
 *    recibe llamadas nuevas, pero sí el resultado de las que ya tiene,
 *  - tiene dueño y es el actor —salvo que el actor administre (ADR 0025)—. Un deal sin
 *    dueño no se toca aquí: reclamarlo es el ticket 070.
 *
 * Se lee con `incluyendoAnulados` a propósito: es "dame la fila que voy a tocar" por
 * clave primaria, no una métrica. Si un deal anulado se puede tocar o no es una regla
 * de este módulo (no: se rechaza abajo), no de la lectura, y escribirlo con su nombre
 * deja la decisión en el grep.
 */
async function dealAbiertoDelActor(
  db: Db,
  dealId: string,
  actor: ActorDeLlamada,
): Promise<DealDelActor> {
  return dealDelActor(db, dealId, actor, false);
}

async function dealDelActor(
  db: Db,
  dealId: string,
  actor: ActorDeLlamada,
  permiteCerrado: boolean,
): Promise<DealDelActor> {
  const [fila] = await db
    .select({ deal: deals, emailLead: leads.emailNormalizado })
    .from(deals)
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  if (!fila) throw new ErrorDeApp("No existe el deal.", 404);
  const { deal, emailLead } = fila;
  if (deal.anuladoEn) {
    throw new ErrorDeApp(
      "El deal está anulado: no cuenta en ninguna métrica y no se le agregan llamadas.",
      409,
    );
  }
  if (!permiteCerrado && (deal.etapa === "ganado_completo" || deal.etapa === "cierre_perdido")) {
    throw new ErrorDeApp(
      "El deal está cerrado: no se le agregan llamadas nuevas.",
      409,
    );
  }
  if (!puedeTrabajarDeal(actor, deal)) {
    if (deal.ownerUserId == null) {
      throw new ErrorDeApp(
        "Este deal no tiene dueño: reclámalo antes de registrar una llamada.",
        409,
      );
    }
    throw new ErrorDeApp(
      "Solo el dueño del deal puede registrar sus llamadas.",
      403,
    );
  }
  return { deal, emailLead };
}

/** El deal al que cuelga una llamada VIGENTE, o `null` si no existe, está anulada o está suelta. */
export async function dealIdDeLlamadaVigente(db: Db, callId: string): Promise<string | null> {
  const [llamada] = await db.select({ dealId: calls.dealId }).from(calls).where(and(eq(calls.id, callId), vigente(calls)));
  return llamada?.dealId ?? null;
}
