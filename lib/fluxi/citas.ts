import { and, eq, notInArray } from "drizzle-orm";
import { z } from "zod";
import { candidatosPorCorreo, closersConCalendly, colgarSueltaEnDeal, darDealAlHost } from "@/lib/calendly/colgar-llamada";
import { closerHost, emparejarLlamada, type CloserDelPrograma } from "@/lib/calendly/emparejar-llamada";
import { cancelarCitasReemplazadas, type CitaACancelar } from "@/lib/calendly/una-cita-activa";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { esChoqueDeCambios, esViolacionUnica } from "@/lib/db/errores";
import { calls, deals, leads, programs } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { abrirDeal } from "@/lib/deals/mover-etapa";
import { estaAgendada } from "@/lib/deals/resultados-de-llamada";
import { ErrorDeApp } from "@/lib/errors";
import { insertarContactosDeAlta } from "@/lib/ingesta/contactos-de-alta";
import { normalizarEmail } from "@/lib/ingesta/identidad";
import type { ResultadoDeAviso } from "@/lib/ingesta/recepcion";
import { registrarNovedadCalendly } from "@/lib/notificaciones-calendly/notificaciones";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { leerAvisoDeFluxi } from "./aviso";

/**
 * Lo que un aviso de Fluxi le hace al CRM (592): su cita, la persona, el deal y el dueño, con las reglas de Calendly
 * (`emparejarLlamada`, `closerHost`, `colgarSueltaEnDeal`). La diferencia: con correo y sin deal abierto, el deal se crea solo.
 *
 * Los avisos llegan repetidos, a la vez o al revés. Una cita es una llamada porque lo impide `calls_huella_idx`, no una
 * lectura previa; y `avisoFluxi`, en `calls.raw`, guarda el instante del último aplicado para que uno viejo no lo pise.
 */

/** Los demás se guardan sin aplicar. */
const EVENTOS_DE_CITA = ["appointment.booked", "appointment.confirmed", "appointment.updated"];
const ETAPAS_CERRADAS = ["ganado_completo", "cierre_perdido"] as const;

export const huellaDeCitaDeFluxi = (appointmentId: string) => `fluxi:${appointmentId}`;

/** Un texto que puede faltar: ausente, vacío o de otro tipo es lo mismo que no traerlo. */
const opcional = z.string().trim().min(1).nullish().catch(null).transform((valor) => valor ?? null);
const id = z.union([z.number().int(), z.string().trim().min(1)]).transform(String);
/** Con zona obligatoria: sin ella, la hora se leería corrida sin que nada falle. */
const instante = z.string().regex(/T.*(Z|[+-]\d{2}:?\d{2})$/i)
  .transform((valor) => new Date(valor))
  .refine((fecha) => !Number.isNaN(fecha.getTime()));

const esquemaDeAviso = z.object({
  occurred_at: instante,
  contact: z.object({ name: opcional, phone: opcional, email: opcional }).nullish().catch(null),
  data: z.object({
    appointment_id: id,
    conversation_id: id.nullish().catch(null),
    starts_at: instante,
    status: opcional,
    rule_key: z.string().trim().min(1),
    seller_email: opcional,
  }),
});

type AvisoDeCita = z.output<typeof esquemaDeAviso>;

const SIN_APLICAR: ResultadoDeAviso = { motivo: "recibido_sin_aplicar", error: null };

/** Aplica un aviso con firma buena. No lanza: un fallo deshace todo lo del aviso y vuelve como error, para reprocesarlo. */
export async function aplicarAvisoDeFluxi(db: Db, cuerpo: string): Promise<ResultadoDeAviso> {
  const { prueba, error } = leerAvisoDeFluxi(cuerpo);
  if (error !== null) return { motivo: "contenido_invalido", error };
  const crudo = JSON.parse(cuerpo) as { event: string };
  if (prueba || !EVENTOS_DE_CITA.includes(crudo.event)) return SIN_APLICAR;

  const lectura = esquemaDeAviso.safeParse(crudo);
  if (!lectura.success) {
    const campos = [...new Set(lectura.error.issues.map((falla) => falla.path.join(".")))];
    return { motivo: "contenido_invalido", error: `Al aviso de la cita le falta o no le sirve: ${campos.join(", ")}.` };
  }
  if (lectura.data.data.status === "cancelled") return SIN_APLICAR;

  try {
    const citasACancelar = await aplicarConReintento(db, lectura.data);
    if (citasACancelar === null) return SIN_APLICAR;
    // Solo las de Calendly que esta cita reemplazó: una de Fluxi no tiene su huella y se salta.
    await cancelarCitasReemplazadas(db, citasACancelar);
    return { motivo: "procesado", error: null };
  } catch (e) {
    console.error("[fluxi] no se pudo aplicar el aviso", e);
    return { motivo: "fallo_ingesta", error: `No se pudo aplicar el aviso: ${e instanceof Error ? e.message : "error desconocido"}` };
  }
}

/** `booked` y `confirmed` llegan casi a la vez: el que pierde el índice único se repite y ya encuentra lo que creó el otro. */
async function aplicarConReintento(db: Db, aviso: AvisoDeCita): Promise<CitaACancelar[] | null> {
  const aplicar = () => enTransaccion(db, (tx) => aplicarCita(tx, aviso));
  try {
    return await aplicar();
  } catch (e) {
    const choque = esViolacionUnica(e) || esChoqueDeCambios(e) || (e instanceof ErrorDeApp && e.status === 409);
    if (!choque) throw e;
    return aplicar();
  }
}

/** Las citas que hay que cancelar en Calendly, o `null` si el aviso no cambia nada: viejo, o de una cita que ya no está agendada. */
async function aplicarCita(tx: Db, aviso: AvisoDeCita): Promise<CitaACancelar[] | null> {
  const { rule_key: regla, seller_email: vendedor } = aviso.data;
  const [programa] = await tx.select({ id: programs.id }).from(programs).where(eq(programs.fluxiRuleKey, regla));
  if (!programa) {
    throw new ErrorDeApp(`Ningún programa tiene el identificador de Fluxi «${regla}». Ponlo en Programa y reprocesa el aviso.`, 422);
  }
  const closers = await closersConCalendly(tx, programa.id);
  const host = closerHost(vendedor, closers);
  const cita = await guardarLlamada(tx, programa.id, aviso, host);
  if (cita === null) return null;

  const { llamada, cambioDeVendedor } = cita;
  if (llamada.dealId === null) return colgarPorCorreo(tx, llamada, aviso, closers);
  if (cambioDeVendedor) {
    const [deal] = await tx.select({ ownerUserId: deals.ownerUserId }).from(deals)
      .where(and(eq(deals.id, llamada.dealId), notInArray(deals.etapa, [...ETAPAS_CERRADAS]), vigente(deals)));
    if (deal) await darDealAlHost(tx, llamada.dealId, llamada.id, deal.ownerUserId, host, llamada.emailLead ?? llamada.id);
  }
  return [];
}

type Llamada = typeof calls.$inferSelect;

/** La llamada de la cita, creada suelta o puesta al día. `null` si el aviso no la toca. */
async function guardarLlamada(
  tx: Db,
  programId: string,
  { occurred_at: ocurridoEn, contact, data }: AvisoDeCita,
  host: string | null,
): Promise<{ llamada: Llamada; cambioDeVendedor: boolean } | null> {
  const huella = huellaDeCitaDeFluxi(data.appointment_id);
  const correo = normalizarEmail(contact?.email);
  // Lo que el aviso no trae se omite: no borra lo que ya se sabía.
  const datos = Object.fromEntries(Object.entries({
    nombre: contact?.name,
    telefono: contact?.phone,
    conversacionFluxi: data.conversation_id,
    avisoFluxi: ocurridoEn.toISOString(),
  }).filter(([, valor]) => valor != null));
  const contexto = { db: tx, tabla: calls, nombreTabla: "calls" as const, actorId: null, etiqueta: correo ?? contact?.name ?? huella };
  const leer = async (donde: ReturnType<typeof eq>) =>
    (await tx.select().from(calls).where(and(donde, incluyendoAnulados(calls))).for("no key update")).at(0);

  const previa = await leer(eq(calls.huellaFila, huella));
  if (!previa) {
    const callId = await crearConRastro(contexto, {
      dealId: null,
      programId,
      emailLead: correo,
      fechaAgenda: data.starts_at,
      calendlyHostEmail: data.seller_email,
      closerUserId: host,
      resultado: "agendada" as const,
      origen: "fluxi",
      huellaFila: huella,
      raw: { ...datos, reservadaEn: ocurridoEn.toISOString() },
    });
    return { llamada: (await leer(eq(calls.id, callId)))!, cambioDeVendedor: false };
  }
  if (previa.programId !== programId) {
    throw new ErrorDeApp("La cita ya está en otro programa: el identificador de Fluxi cambió de programa.", 422);
  }
  const raw = (previa.raw ?? {}) as Record<string, unknown>;
  const esViejo = typeof raw.avisoFluxi === "string" && ocurridoEn < new Date(raw.avisoFluxi);
  if (previa.anuladoEn !== null || !estaAgendada(previa.resultado) || esViejo) return null;

  const cambioDeVendedor = data.seller_email !== null
    && normalizarEmail(data.seller_email) !== normalizarEmail(previa.calendlyHostEmail);
  await editarConRastro(contexto, previa.id, {
    fechaAgenda: data.starts_at,
    raw: { ...raw, ...datos },
    ...(correo ? { emailLead: correo } : {}),
    ...(cambioDeVendedor ? { calendlyHostEmail: data.seller_email, closerUserId: host } : {}),
  });
  return { llamada: (await leer(eq(calls.id, previa.id)))!, cambioDeVendedor };
}

/** Cuelga la llamada suelta del deal de su correo, y crea la persona o el deal que falten. Ante la duda queda suelta. */
async function colgarPorCorreo(
  tx: Db,
  llamada: Llamada,
  aviso: AvisoDeCita,
  closers: readonly CloserDelPrograma[],
): Promise<CitaACancelar[]> {
  const { programId, calendlyHostEmail: vendedor } = llamada;
  const correo = normalizarEmail(llamada.emailLead);
  if (!correo) return [];
  const host = closerHost(vendedor, closers);
  const candidatos = await candidatosPorCorreo(tx, programId, correo);
  const decision = emparejarLlamada({ correoInvitado: correo, correoHost: vendedor }, candidatos, closers);

  let dealId: string;
  if (decision.tipo === "colgada") {
    dealId = decision.dealId;
  } else {
    let leadId: string | undefined;
    if (decision.motivo === "sin_deal_abierto") {
      leadId = candidatos.find((c) => c.correos.some((x) => x.confirmado && normalizarEmail(x.valor) === correo))?.leadId;
    } else if (decision.motivo === "sin_lead" && candidatos.length === 0) {
      leadId = await crearPersona(tx, programId, correo, aviso);
    }
    // Varios leads, varios deals o un correo sin confirmar (ADR 0035): lo decide una persona.
    if (!leadId) return [];
    dealId = await abrirDeal(tx, { leadId, programId, etapa: "agendado", actor: { tipo: "sistema" }, ownerUserId: host });
  }

  const [deal] = await tx
    .select({ id: deals.id, programId: deals.programId, etapa: deals.etapa, cohortId: deals.cohortId })
    .from(deals)
    .where(and(eq(deals.id, dealId), vigente(deals)));
  const efecto = await colgarSueltaEnDeal(tx, { ...llamada, host: vendedor }, deal, host, null);
  if (efecto.tipo === "suelta") return [];
  await registrarNovedadCalendly(tx, {
    programId, dealId, callId: llamada.id, tipo: "cita_nueva", claveEvento: llamada.huellaFila!,
  });
  return efecto.citasACancelar;
}

/** Sin envío de formulario ni aplicación contada: nunca llenó uno. */
async function crearPersona(tx: Db, programId: string, correo: string, { contact }: AvisoDeCita): Promise<string> {
  const nombre = contact?.name ?? null;
  const telefono = contact?.phone ?? null;
  const leadId = await crearConRastro(
    { db: tx, tabla: leads, nombreTabla: "leads", actorId: null, etiqueta: nombre ?? correo },
    { programId, emailNormalizado: correo, nombre, telefono, entrada: "crm" as const, numAplicaciones: 0 },
  );
  await insertarContactosDeAlta(tx, { leadId, programId, correo, telefono });
  return leadId;
}
