import { and, desc, eq, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { candidatosPorCorreo, closersConCalendly, colgarSueltaEnDeal, darDealAlHost } from "@/lib/calendly/colgar-llamada";
import { closerHost, emparejarLlamada, type CloserDelPrograma } from "@/lib/calendly/emparejar-llamada";
import { conEtapaDelDeal, marcarCitaFallida, reagendarCita } from "@/lib/calendly/eventos-de-cita";
import { cancelarCitasReemplazadas, type CitaACancelar } from "@/lib/calendly/una-cita-activa";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { esChoqueDeCambios, esViolacionUnica } from "@/lib/db/errores";
import { calls, deals, leads, programs } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { abrirDeal } from "@/lib/deals/mover-etapa";
import { ETIQUETA_DE_RESULTADO } from "@/lib/deals/estado-de-llamada";
import { dejarNotaDelSistema } from "@/lib/deals/nota-del-sistema";
import { agendadaSql, estaAgendada, fueCancelada, fueReagendada } from "@/lib/deals/resultados-de-llamada";
import { ErrorDeApp } from "@/lib/errors";
import { fechaHoraEnBogota } from "@/lib/format";
import { avisoDeParecido, buscarParecidos } from "@/lib/leads/parecidos";
import { esquemaCorreoDePersona } from "@/lib/mutations/personas";
import { insertarContactosDeAlta } from "@/lib/ingesta/contactos-de-alta";
import { enviosDeOrigenPorLead } from "@/lib/ingesta/envio-de-origen";
import { normalizarEmail } from "@/lib/ingesta/identidad";
import type { ResultadoDeAviso } from "@/lib/ingesta/recepcion";
import { registrarNovedadCalendly } from "@/lib/notificaciones-calendly/notificaciones";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { idDeFluxi, leerAvisoDeFluxi, leerResumenDeFluxi, traeResumen } from "./aviso";
import { enlaceDeCitaDeFluxi } from "./cita";
import { dejarResumenesDeFluxi } from "./resumen";

/**
 * Lo que un aviso de Fluxi le hace al CRM: su cita, la persona, el deal y el dueño, con las reglas de Calendly
 * (`emparejarLlamada`, `closerHost`, `colgarSueltaEnDeal`, `reagendarCita`, `marcarCitaFallida`). La diferencia: con correo
 * y sin deal abierto, el deal se crea solo.
 *
 * Una cita es una o varias llamadas: cada hora nueva y cada vez que se retoma nace otra, y manda la última. Los avisos
 * llegan repetidos, a la vez o al revés, así que se compara el estado que traen (la hora, si está cancelada) con el de esa
 * llamada, no el nombre del evento. `calls_huella_idx` impide repetir una llamada, y en su `calls.raw` quedan `avisoFluxi`
 * (el instante del último aviso aplicado: uno más viejo no cambia nada), `canceladaEnFluxi` y `correosAvisados`.
 *
 * `lead.qualified` y `lead.disqualified` traen el resumen de la conversación, que queda como nota del deal (`resumen.ts`).
 */

/** Los demás se guardan sin aplicar. */
const EVENTOS_DE_CITA = ["booked", "confirmed", "updated", "rescheduled", "cancelled"].map((evento) => `appointment.${evento}`);
/** Los que retoman una cita cancelada aunque no digan su estado; un `updated` solo la retoma si dice que está confirmada. */
const EVENTOS_QUE_RETOMAN = ["booked", "confirmed", "rescheduled"].map((evento) => `appointment.${evento}`);
const ETAPAS_CERRADAS = ["ganado_completo", "cierre_perdido"] as const;

/** La primera llamada de la cita lleva `fluxi:<cita>`; las siguientes, `fluxi:<cita>:2`, `:3`… */
export const huellaDeCitaDeFluxi = (appointmentId: string, vez = 1) => `fluxi:${appointmentId}${vez > 1 ? `:${vez}` : ""}`;

/** Las llamadas de una cita, con el separador para no confundir la 70 con la 700. */
const esDeLaCita = (appointmentId: string) => {
  const primera = huellaDeCitaDeFluxi(appointmentId);
  return or(eq(calls.huellaFila, primera), sql`starts_with(${calls.huellaFila}, ${`${primera}:`})`);
};

/** Un texto que puede faltar: ausente, vacío o de otro tipo es lo mismo que no traerlo. */
const opcional = z.string().trim().min(1).nullish().catch(null).transform((valor) => valor ?? null);
/** Un correo a medias («ana@») cuenta como no traerlo: la cita queda suelta en vez de crear a una persona con él. */
const correoOpcional = esquemaCorreoDePersona.nullish().catch(null).transform((valor) => valor ?? null);
/** Con zona obligatoria: sin ella, la hora se leería corrida sin que nada falle. */
const instante = z.string().regex(/T.*(Z|[+-]\d{2}:?\d{2})$/i)
  .transform((valor) => new Date(valor))
  .refine((fecha) => !Number.isNaN(fecha.getTime()));

const esquemaDeAviso = z.object({
  event: z.string(),
  occurred_at: instante,
  contact: z.object({ name: opcional, phone: opcional, email: correoOpcional }).nullish().catch(null),
  data: z.object({
    appointment_id: idDeFluxi.refine((valor) => !valor.includes(":")),
    conversation_id: idDeFluxi.nullish().catch(null),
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
  if (prueba) return SIN_APLICAR;
  if (traeResumen(crudo.event)) return aplicarResumen(db, crudo);
  if (!EVENTOS_DE_CITA.includes(crudo.event)) return SIN_APLICAR;

  const lectura = esquemaDeAviso.safeParse(crudo);
  if (!lectura.success) {
    const campos = [...new Set(lectura.error.issues.map((falla) => falla.path.join(".")))];
    return { motivo: "contenido_invalido", error: `Al aviso de la cita le falta o no le sirve: ${campos.join(", ")}.` };
  }

  try {
    const citasACancelar = await aplicarConReintento(db, lectura.data);
    if (citasACancelar === null) return SIN_APLICAR;
    // Solo las de Calendly que esta cita reemplazó: una de Fluxi no tiene su huella y se salta.
    await cancelarCitasReemplazadas(db, citasACancelar);
    return { motivo: "procesado", error: null };
  } catch (e) {
    return fallo(e);
  }
}

function fallo(e: unknown): ResultadoDeAviso {
  console.error("[fluxi] no se pudo aplicar el aviso", e);
  return { motivo: "fallo_ingesta", error: `No se pudo aplicar el aviso: ${e instanceof Error ? e.message : "error desconocido"}` };
}

/** Sin deal todavía no es un error: el resumen espera en su sobre a que la cita llegue o entre a uno. */
async function aplicarResumen(db: Db, crudo: unknown): Promise<ResultadoDeAviso> {
  const aviso = leerResumenDeFluxi(crudo);
  if (!aviso) return { motivo: "contenido_invalido", error: "Al aviso le falta o no le sirve la conversación o el resumen." };
  try {
    const dejado = await enTransaccion(db, (tx) => dejarResumenesDeFluxi(tx, { conversacion: aviso.conversacion }));
    return dejado ? { motivo: "procesado", error: null } : SIN_APLICAR;
  } catch (e) {
    return fallo(e);
  }
}

/** `booked` y `confirmed` llegan casi a la vez: el que pierde el índice único se repite y ya encuentra lo que creó el otro. */
async function aplicarConReintento(db: Db, aviso: AvisoDeCita): Promise<CitaACancelar[] | null> {
  const aplicar = () => enTransaccion(db, async (tx) => {
    const citasACancelar = await aplicarCita(tx, aviso);
    const conversacion = aviso.data.conversation_id;
    // `conversation_id` puede llegar en un aviso posterior al que colgó la llamada.
    if (citasACancelar !== null && conversacion) await dejarResumenesDeFluxi(tx, { conversacion });
    return citasACancelar;
  });
  try {
    return await aplicar();
  } catch (e) {
    const choque = esViolacionUnica(e) || esChoqueDeCambios(e) || (e instanceof ErrorDeApp && e.status === 409);
    if (!choque) throw e;
    return aplicar();
  }
}

/** Las citas que hay que cancelar en Calendly, o `null` si el aviso no cambia nada. */
async function aplicarCita(tx: Db, aviso: AvisoDeCita): Promise<CitaACancelar[] | null> {
  const { occurred_at: ocurridoEn, data: { appointment_id: cita, rule_key: regla, seller_email: vendedor } } = aviso;
  const [programa] = await tx.select({ id: programs.id }).from(programs).where(eq(programs.fluxiRuleKey, regla));
  if (!programa) {
    throw new ErrorDeApp(`Ningún programa tiene el identificador de Fluxi «${regla}». Ponlo en Programa y reprocesa el aviso.`, 422);
  }
  const closers = await closersConCalendly(tx, programa.id);
  const host = closerHost(vendedor, closers);

  // Los avisos de una misma cita van uno tras otro: sin esto, el que espera decidiría sobre una llamada que ya no es la última.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${huellaDeCitaDeFluxi(cita)}, 0))`);
  const [previa] = await tx.select().from(calls).where(and(esDeLaCita(cita), incluyendoAnulados(calls)))
    .orderBy(desc(sql`length(${calls.huellaFila})`), desc(calls.huellaFila)).limit(1).for("no key update");
  const cancela = aviso.event === "appointment.cancelled" || aviso.data.status === "cancelled";

  if (!previa) {
    const llamada = await crearLlamada(tx, programa.id, aviso, closers);
    const citasACancelar = await colgarPorCorreo(tx, llamada, aviso, closers, cancela);
    if (cancela) await cancelar(tx, llamada.id, aviso);
    return citasACancelar;
  }
  if (previa.programId !== programa.id) {
    throw new ErrorDeApp("La cita ya está en otro programa: el identificador de Fluxi cambió de programa.", 422);
  }

  const raw = rawDe(previa);
  const desfase = ocurridoEn.getTime() - new Date(String(raw.avisoFluxi)).getTime();
  const estabaCancelada = raw.canceladaEnFluxi === true;
  // En el mismo instante manda el aviso más fuerte: la cancelación, luego la reagenda, luego los demás.
  if (desfase < 0 || (desfase === 0 && estabaCancelada)) return null;
  const otraHora = previa.fechaAgenda?.getTime() !== aviso.data.starts_at.getTime()
    && (desfase > 0 || aviso.event === "appointment.rescheduled");
  const retoma = EVENTOS_QUE_RETOMAN.includes(aviso.event) || aviso.data.status === "confirmed";
  const hayCitaNueva = !cancela && (estabaCancelada ? retoma : otraHora);

  if (previa.anuladoEn !== null) {
    // Se anota aunque esté anulada: sin esto, retomar la cita a la misma hora no se notaría.
    if (cancela && !estabaCancelada) {
      await editarConRastro(contextoDe(tx, aviso), previa.id, { raw: { ...raw, ...datosDe(aviso), canceladaEnFluxi: true } });
    }
    if (!hayCitaNueva) return null;
    // Una suelta descartada no se puede recuperar: la cita sigue en otra llamada.
    if (previa.dealId === null) {
      return colgarPorCorreo(tx, await crearLlamada(tx, programa.id, aviso, closers, previa), aviso, closers);
    }
    throw new ErrorDeApp(
      `La cita quedó para el ${fechaHoraEnBogota(aviso.data.starts_at)} en Fluxi, pero su llamada está anulada en el CRM. Recupérala y reprocesa el aviso.`,
      422,
    );
  }
  const correo = aviso.contact?.email ?? null;
  const conAvisados = { ...raw, ...await avisarSiElCorreoEsDeOtro(tx, previa, correo) };
  if (hayCitaNueva) return moverCita(tx, { ...previa, raw: conAvisados }, aviso, closers);

  const agendada = estaAgendada(previa.resultado);
  const cambioDeVendedor = agendada && !cancela && vendedor !== null
    && normalizarEmail(vendedor) !== normalizarEmail(previa.calendlyHostEmail);
  // A la llamada que ya tiene resultado solo se le anota el aviso: lo que marcó una persona no se toca.
  await editarConRastro(contextoDe(tx, aviso), previa.id, {
    raw: { ...conAvisados, ...datosDe(aviso) },
    ...(agendada && correo ? { emailLead: correo } : {}),
    ...(cambioDeVendedor ? { calendlyHostEmail: vendedor, closerUserId: host } : {}),
  });
  const llamada = await leerLlamada(tx, previa.id);
  let citasACancelar: CitaACancelar[] = [];
  if (agendada && llamada.dealId === null) {
    citasACancelar = await colgarPorCorreo(tx, llamada, aviso, closers, cancela);
  } else if (cambioDeVendedor && llamada.dealId !== null) {
    const [deal] = await tx.select({ ownerUserId: deals.ownerUserId }).from(deals)
      .where(and(eq(deals.id, llamada.dealId), notInArray(deals.etapa, [...ETAPAS_CERRADAS]), vigente(deals)));
    if (deal) await darDealAlHost(tx, llamada.dealId, llamada.id, deal.ownerUserId, host, llamada.emailLead ?? llamada.id);
  }
  if (cancela && !estabaCancelada) await cancelar(tx, llamada.id, aviso);
  return citasACancelar;
}

type Llamada = typeof calls.$inferSelect;

const rawDe = (llamada: Llamada) => (llamada.raw ?? {}) as Record<string, unknown>;

const contextoDe = (tx: Db, { contact, data }: AvisoDeCita) => ({
  db: tx, tabla: calls, nombreTabla: "calls" as const, actorId: null,
  etiqueta: contact?.email ?? contact?.name ?? huellaDeCitaDeFluxi(data.appointment_id),
});

/** Lo que el aviso no trae se omite: no borra lo que ya se sabía. */
const datosDe = ({ occurred_at: ocurridoEn, contact, data }: AvisoDeCita) => Object.fromEntries(Object.entries({
  nombre: contact?.name,
  telefono: contact?.phone,
  conversacionFluxi: data.conversation_id,
  avisoFluxi: ocurridoEn.toISOString(),
}).filter(([, valor]) => valor != null));

async function leerLlamada(tx: Db, id: string): Promise<Llamada> {
  const [llamada] = await tx.select().from(calls).where(and(eq(calls.id, id), incluyendoAnulados(calls)));
  return llamada;
}

/** Los datos de la primera llamada de la cita, o de la que sigue a `previa`: esa hereda lo que el aviso no trae. */
function datosDeLlamada(aviso: AvisoDeCita, closers: readonly CloserDelPrograma[], previa?: Llamada) {
  const cita = aviso.data.appointment_id;
  const vez = previa ? Number(previa.huellaFila!.slice(huellaDeCitaDeFluxi(cita).length + 1) || 1) + 1 : 1;
  const vendedor = aviso.data.seller_email ?? previa?.calendlyHostEmail ?? null;
  return {
    huellaFila: huellaDeCitaDeFluxi(cita, vez),
    emailLead: aviso.contact?.email ?? previa?.emailLead ?? null,
    fechaAgenda: aviso.data.starts_at,
    calendlyHostEmail: vendedor,
    closerUserId: closerHost(vendedor, closers),
    origen: "fluxi",
    linkCalendly: enlaceDeCitaDeFluxi(cita),
    raw: {
      ...(previa ? rawDe(previa) : {}), ...datosDe(aviso), reservadaEn: aviso.occurred_at.toISOString(), canceladaEnFluxi: false,
    },
  };
}

/** Una llamada suelta de la cita: la primera, o la que sigue a una suelta descartada. */
async function crearLlamada(
  tx: Db,
  programId: string,
  aviso: AvisoDeCita,
  closers: readonly CloserDelPrograma[],
  previa?: Llamada,
): Promise<Llamada> {
  return leerLlamada(tx, await crearConRastro(contextoDe(tx, aviso), {
    dealId: null, programId, resultado: "agendada" as const, ...datosDeLlamada(aviso, closers, previa),
  }));
}

/**
 * El aviso trae otro correo para una cita que ya tiene deal: no se mueve sola. Si ese correo no es de la persona del deal, queda
 * una nota, una sola vez por correo. Devuelve lo que `calls.raw` recuerda para no repetirla.
 */
async function avisarSiElCorreoEsDeOtro(tx: Db, previa: Llamada, correo: string | null): Promise<{ correosAvisados?: string[] }> {
  const avisados = (rawDe(previa).correosAvisados ?? []) as string[];
  if (previa.dealId === null || correo === null || correo === normalizarEmail(previa.emailLead) || avisados.includes(correo)) return {};
  const [deal] = await tx.select({ leadId: deals.leadId }).from(deals).where(and(eq(deals.id, previa.dealId), vigente(deals)));
  const conEseCorreo = await candidatosPorCorreo(tx, previa.programId, correo);
  if (!deal || conEseCorreo.some((candidato) => candidato.leadId === deal.leadId)) return {};
  await dejarNotaDelSistema(
    tx,
    previa.dealId,
    `Fluxi ahora da otro correo para la cita del ${fechaHoraEnBogota(previa.fechaAgenda!)}: ${correo}, que no es de la persona de este deal. La cita se quedó aquí: revisa de quién es.`,
  );
  return { correosAvisados: [...avisados, correo] };
}

/** La cita cambió de hora o se retomó: nace otra llamada en el mismo deal y la anterior queda en el historial con su resultado. */
async function moverCita(
  tx: Db,
  previa: Llamada,
  aviso: AvisoDeCita,
  closers: readonly CloserDelPrograma[],
): Promise<CitaACancelar[]> {
  const nueva = datosDeLlamada(aviso, closers, previa);
  const { callId, citasACancelar } = await reagendarCita(tx, {
    vieja: await conEtapaDelDeal(tx, previa),
    etiqueta: nueva.emailLead ?? contextoDe(tx, aviso).etiqueta,
    claveEvento: nueva.huellaFila,
    nueva,
  });
  return previa.dealId === null ? colgarPorCorreo(tx, await leerLlamada(tx, callId), aviso, closers) : citasACancelar;
}

/** Cancela la cita como lo haría Calendly. Si la llamada ya tenía un resultado, se respeta y el deal lo cuenta en una nota. */
async function cancelar(tx: Db, callId: string, aviso: AvisoDeCita): Promise<void> {
  const llamada = await leerLlamada(tx, callId);
  const { dealId, resultado, fechaAgenda } = llamada;
  await editarConRastro(contextoDe(tx, aviso), callId, { raw: { ...rawDe(llamada), canceladaEnFluxi: true } });
  if (estaAgendada(resultado)) {
    await marcarCitaFallida(tx, await conEtapaDelDeal(tx, llamada), "cancelada", llamada.huellaFila!);
  } else if (dealId !== null && !fueCancelada(resultado) && !fueReagendada(resultado)) {
    await dejarNotaDelSistema(
      tx,
      dealId,
      `Fluxi canceló la cita del ${fechaHoraEnBogota(fechaAgenda!)}, pero la llamada ya estaba marcada como «${ETIQUETA_DE_RESULTADO[resultado]}» y se dejó así.`,
    );
  }
}

/**
 * Cuelga la llamada suelta del deal de su correo, y crea la persona o el deal que falten. Ante la duda queda suelta. Una que
 * llega ya cancelada no entra a un deal con otra cita agendada: la reemplazaría.
 */
async function colgarPorCorreo(
  tx: Db,
  llamada: Llamada,
  aviso: AvisoDeCita,
  closers: readonly CloserDelPrograma[],
  cancela = false,
): Promise<CitaACancelar[]> {
  const { programId, calendlyHostEmail: vendedor } = llamada;
  const correo = normalizarEmail(llamada.emailLead);
  if (!correo) return [];
  const host = closerHost(vendedor, closers);
  const candidatos = await candidatosPorCorreo(tx, programId, correo);
  const decision = emparejarLlamada({ correoInvitado: correo, correoHost: vendedor }, candidatos, closers);

  let dealId: string;
  let personaNueva: string | null = null;
  if (decision.tipo === "colgada") {
    dealId = decision.dealId;
    if (cancela) {
      const [otraCita] = await tx.select({ id: calls.id }).from(calls)
        .where(and(eq(calls.dealId, dealId), agendadaSql(), vigente(calls))).limit(1);
      if (otraCita) return [];
    }
  } else {
    let leadId: string | undefined;
    if (decision.motivo === "sin_deal_abierto") {
      leadId = candidatos.find((c) => c.correos.some((x) => x.confirmado && normalizarEmail(x.valor) === correo))?.leadId;
    } else if (decision.motivo === "sin_lead" && candidatos.length === 0) {
      leadId = personaNueva = await crearPersona(tx, programId, correo, aviso);
    }
    // Varios leads, varios deals o un correo sin confirmar (ADR 0035): lo decide una persona.
    if (!leadId) return [];
    // Quien ya había llenado un formulario conserva su origen (ADR 0060 punto 3); sin ninguno queda nulo, nunca un UTM inventado.
    const submissionOrigenId = (await enviosDeOrigenPorLead(tx, programId, leadId)).get(leadId) ?? null;
    dealId = await abrirDeal(tx, {
      leadId, programId, etapa: "agendado", actor: { tipo: "sistema" }, ownerUserId: host, submissionOrigenId,
    });
    if (personaNueva) await avisarTelefonoRepetido(tx, programId, personaNueva, dealId);
  }

  const [deal] = await tx
    .select({ id: deals.id, programId: deals.programId, etapa: deals.etapa, cohortId: deals.cohortId })
    .from(deals)
    .where(and(eq(deals.id, dealId), vigente(deals)));
  const efecto = await colgarSueltaEnDeal(tx, { ...llamada, host: vendedor }, deal, host, null);
  if (efecto.tipo === "suelta") return [];
  const anteriores = await tx.select({ id: calls.id }).from(calls)
    .where(and(esDeLaCita(aviso.data.appointment_id), ne(calls.id, llamada.id), isNull(calls.dealId), vigente(calls)));
  for (const anterior of anteriores) {
    await editarConRastro(contextoDe(tx, aviso), anterior.id, { dealId, cohortId: deal.cohortId });
  }
  await registrarNovedadCalendly(tx, {
    programId, dealId, callId: llamada.id, tipo: "cita_nueva", claveEvento: llamada.huellaFila!,
  });
  return efecto.citasACancelar;
}

/** El teléfono no une personas (ADR 0035): si ya es de otra del programa, el deal nuevo lo dice para que alguien lo revise. */
async function avisarTelefonoRepetido(tx: Db, programId: string, leadId: string, dealId: string): Promise<void> {
  const conSuTelefono = (await buscarParecidos(tx, { programId, leadId })).filter(({ motivos }) => motivos.includes("telefono"));
  if (conSuTelefono.length === 0) return;
  const quienes = conSuTelefono.map(avisoDeParecido).map(({ nombre, deal }) => `${nombre} (${deal})`).join("; ");
  await dejarNotaDelSistema(tx, dealId, `El teléfono de esta persona ya lo tiene otra del programa: ${quienes}. No se unieron: revisa si es la misma.`);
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
