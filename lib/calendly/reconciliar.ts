import { and, eq, inArray, lte, notInArray, sql } from "drizzle-orm";
import { calls, deals, leadContactos, leads, sources, submissions } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { tokenCalendly } from "@/lib/integraciones";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { normalizarEmail } from "@/lib/ingesta/identidad";
import { resolverCitaDeEnvio } from "./resolver-cita";
import { huellaDeCita, uuidDeHuella, uuidDeHuellaSql } from "./huella";
import { sueltaPorAsignar } from "./suelta";
import {
  candidatosPorCorreo,
  closersConCalendly,
  colgarSueltaEnDeal,
  dealDelEnvioConLaCita,
  efectoSobreElDeal,
  registrarLlamadaDeCalendly,
} from "./colgar-llamada";
import { closerHost, emparejarLlamada } from "./emparejar-llamada";

/** ponytail: una cita suelta durante un dia completo ya es una falla operativa, no una carrera normal. */
export const HORAS_PARA_ALERTAR_CITA_SUELTA = 24;
const ETAPAS_POR_REPARAR = ["registrado", "calificado", "potencial"] as const;

export interface ResumenReconciliacionCalendly {
  sueltas: number;
  colgadas: number;
  dealsReparados: number;
  dudas: number;
  sinLlamada: number;
  fallidas: number;
  fallas: { cita: string; motivo: string }[];
}

export interface AlarmasCalendly {
  llamadasSueltasViejas: number;
  dealsConCitaSinLlamada: number;
}

/** Lectura pura para Salud, agrupada para todos los programas. */
export async function alarmasCalendlyDe(
  db: Db,
  programIds: string[],
  ahora: Date = new Date(),
): Promise<Map<string, AlarmasCalendly>> {
  const resultado = new Map(programIds.map((programId) => [programId, {
    llamadasSueltasViejas: 0,
    dealsConCitaSinLlamada: 0,
  }]));
  if (programIds.length === 0) return resultado;
  const limite = new Date(ahora.getTime() - HORAS_PARA_ALERTAR_CITA_SUELTA * 3_600_000);
  const llamadasSueltas = await db
    .select({
      programId: calls.programId,
      n: sql<number>`count(*)::int`,
    })
    .from(calls)
    .where(and(
      inArray(calls.programId, programIds),
      sueltaPorAsignar(),
      eq(calls.resultado, "agendada"),
      lte(calls.createdAt, limite),
      vigente(calls),
    ))
    .groupBy(calls.programId);
  for (const fila of llamadasSueltas) resultado.get(fila.programId)!.llamadasSueltasViejas = Number(fila.n);

  const respuestaDealsSinLlamada = await db.execute(sql`
    select "deals"."program_id" as "programId", count(distinct "deals"."id")::int as "n"
    from "deals"
    where "deals"."program_id" = any(${sql.param(programIds)}::uuid[])
      and "deals"."etapa" = any(${sql.param([...ETAPAS_POR_REPARAR])}::etapa_deal[])
      and ${vigente(deals)}
      and exists (
        select 1
        from "submissions"
        inner join "sources" on "sources"."id" = "submissions"."source_id"
        where "submissions"."lead_id" = "deals"."lead_id"
          and "sources"."program_id" = "deals"."program_id"
          and "submissions"."calendly_invitado_uuid" is not null
          and not exists (
            select 1
            from "calls"
            where "calls"."deal_id" = "deals"."id"
              and ${uuidDeHuellaSql(calls.huellaFila)} = "submissions"."calendly_invitado_uuid"
              -- Una cita anulada tiene llamada: alguien decidió sobre ella y la reconciliación ya no la toca (546).
              and ${incluyendoAnulados(calls)}
          )
      )
    group by "deals"."program_id"
  `);
  const dealsSinLlamada = (Array.isArray(respuestaDealsSinLlamada)
    ? respuestaDealsSinLlamada
    : respuestaDealsSinLlamada.rows) as { programId: string; n: number }[];
  for (const fila of dealsSinLlamada) resultado.get(fila.programId)!.dealsConCitaSinLlamada = Number(fila.n);
  return resultado;
}

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };
const enTransaccion = <T>(db: Db, fn: (tx: Db) => Promise<T>) =>
  (db as unknown as Transaccion).transaction(fn);

/**
 * Unico barrido que reconcilia formulario y Calendly (ticket 363). Primero manda el UUID
 * del invitado; solo sin esa prueba cae al correo confirmado. Nombre y telefono nunca
 * asignan. Se puede acotar a los leads que acaba de tocar la ingesta; el cron no acota.
 */
export async function reconciliarCalendly(
  db: Db,
  programId: string,
  opciones: { leadIds?: readonly string[]; reparar?: boolean } = {},
): Promise<ResumenReconciliacionCalendly> {
  const alcance = opciones.leadIds ? new Set(opciones.leadIds) : null;
  const resumen: ResumenReconciliacionCalendly = {
    sueltas: 0, colgadas: 0, dealsReparados: 0, dudas: 0, sinLlamada: 0, fallidas: 0, fallas: [],
  };
  const registrarFalla = (cita: string, error: unknown) => {
    const motivo = error instanceof Error ? error.message : "Error desconocido al reconciliar la cita.";
    resumen.fallidas++;
    resumen.fallas.push({ cita, motivo });
  };
  const sueltas = await db
    .select({
      id: calls.id,
      programId: calls.programId,
      emailLead: calls.emailLead,
      host: calls.calendlyHostEmail,
      closerUserId: calls.closerUserId,
      fechaAgenda: calls.fechaAgenda,
      huella: calls.huellaFila,
    })
    .from(calls)
    .where(and(eq(calls.programId, programId), sueltaPorAsignar(), eq(calls.resultado, "agendada"), vigente(calls)));
  resumen.sueltas = sueltas.length;
  const closers = await closersConCalendly(db, programId);

  for (const llamada of sueltas) {
    try {
    const uuid = uuidDeHuella(llamada.huella);
    const exacto = uuid ? await dealDelEnvioConLaCita(db, programId, uuid) : null;
    let dealId: string | null = exacto && (!alcance || alcance.has(exacto.leadId)) ? exacto.dealId : null;
    if (uuid && !exacto) {
      const posibles = await db
        .selectDistinct({ id: deals.id })
        .from(submissions)
        .innerJoin(sources, and(eq(sources.id, submissions.sourceId), eq(sources.programId, programId)))
        .innerJoin(deals, and(eq(deals.leadId, submissions.leadId), eq(deals.programId, programId)))
        .where(and(
          // La misma forma usada por dealDelEnvioConLaCita; aqui solo contamos la duda.
          eq(submissions.calendlyInvitadoUuid, uuid),
          notInArray(deals.etapa, ["ganado_completo", "cierre_perdido"]),
          vigente(deals),
        ));
      if (posibles.length > 1) resumen.dudas++;
    }
    if (!dealId && !uuid) {
      const correo = normalizarEmail(llamada.emailLead);
      if (correo) {
        const decision = emparejarLlamada(
          { correoInvitado: correo, correoHost: llamada.host },
          await candidatosPorCorreo(db, programId, correo),
          closers,
        );
        if (decision.tipo === "colgada" && (!alcance || alcance.has(decision.leadId))) dealId = decision.dealId;
      }
    }
    if (!dealId) continue;
    const [deal] = await db
      .select({ id: deals.id, programId: deals.programId, etapa: deals.etapa, cohortId: deals.cohortId })
      .from(deals)
      .where(and(eq(deals.id, dealId), vigente(deals)));
    if (!deal) continue;
    const resultado = await enTransaccion(db, async (tx) => {
      return colgarSueltaEnDeal(tx, llamada, deal, closerHost(llamada.host, closers), null);
    });
    if (resultado.tipo === "suelta") {
      registrarFalla(uuid ?? llamada.id, resultado.motivo);
      continue;
    }
    resumen.colgadas++;
    } catch (error) {
      registrarFalla(uuidDeHuella(llamada.huella) ?? llamada.id, error);
    }
  }

  // ponytail: la reparacion de deals lee todos los envios y puede llamar a Calendly; el webhook la omite (reparar: false) y la corren la ingesta (acotada) y el cron.
  if (opciones.reparar === false) return resumen;

  // ponytail: la columna generada calendly_invitado_uuid toma un solo uuid por envio (el primero de respuestas::text, orden de almacenamiento de jsonb); un envio con dos links /invitees/ distintos (agenda y reagenda en campos distintos) solo repara el primero. Hoy no existe ninguno (paridad 8-dic: 1.585 citas, 0 envios con dos uuid) y es la misma definicion de dealDelEnvioConLaCita y alarmasCalendlyDe. Si aparece, extraer todos los uuid en SQL con jsonb_path_query.
  // El uuid y el link salen en SQL: la columna generada evita bajar `respuestas` completa.
  const filtroAlcance = alcance && alcance.size > 0
    ? sql`and "s"."lead_id" = any(${sql.param([...alcance])}::uuid[])`
    : sql``;
  const respuestaEnvios = await db.execute(sql`
    select "s"."lead_id" as "leadId",
      "s"."calendly_invitado_uuid" as "uuid",
      "s"."fecha_envio" as "fechaEnvio",
      (
        select e #>> '{}'
        from jsonb_path_query("s"."respuestas", 'strict $.**') e
        where jsonb_typeof(e) = 'string'
          and strpos(e #>> '{}', '/invitees/' || "s"."calendly_invitado_uuid") > 0
        limit 1
      ) as "link"
    from "submissions" "s"
    inner join "sources" on "sources"."id" = "s"."source_id"
    where "sources"."program_id" = ${programId}::uuid
      and "s"."calendly_invitado_uuid" is not null
      ${filtroAlcance}
  `);
  const envios = (Array.isArray(respuestaEnvios) ? respuestaEnvios : respuestaEnvios.rows) as {
    leadId: string | null; uuid: string; fechaEnvio: string | null; link: string;
  }[];
  const porUuid = new Map<string, { link: string; fechaEnvio: string | null; leadIds: Set<string> }>();
  for (const envio of envios) {
    if (!envio.leadId) continue;
    const actual = porUuid.get(envio.uuid) ?? { link: envio.link, fechaEnvio: envio.fechaEnvio, leadIds: new Set<string>() };
    actual.leadIds.add(envio.leadId);
    porUuid.set(envio.uuid, actual);
  }
  const token = porUuid.size > 0 ? await tokenCalendly(db, programId) : null;
  for (const [uuid, cita] of porUuid) {
    try {
    const candidatas = await db
      .select({ id: deals.id, leadId: deals.leadId, cohortId: deals.cohortId, etapa: deals.etapa, email: leads.emailNormalizado })
      .from(deals)
      .innerJoin(leads, eq(leads.id, deals.leadId))
      .where(and(
        eq(deals.programId, programId),
        inArray(deals.leadId, [...cita.leadIds]),
        notInArray(deals.etapa, ["ganado_completo", "cierre_perdido"]),
        vigente(deals),
      ));
    if (candidatas.length !== 1) {
      if (candidatas.length > 1) resumen.dudas++;
      continue;
    }
    const deal = candidatas[0];
    if (!ETAPAS_POR_REPARAR.includes(deal.etapa as typeof ETAPAS_POR_REPARAR[number])) continue;
    const [conLaHuella] = await db
      .select({ id: calls.id, dealId: calls.dealId, fechaAgenda: calls.fechaAgenda, host: calls.calendlyHostEmail, resultado: calls.resultado, anuladoEn: calls.anuladoEn })
      .from(calls)
      .where(and(eq(calls.programId, programId), eq(calls.huellaFila, huellaDeCita(uuid)), incluyendoAnulados(calls)));
    // Una cita anulada sigue siendo esa cita: no se vuelve a registrar ni mueve el deal (546).
    if (conLaHuella?.anuladoEn) continue;
    const llamada = conLaHuella?.resultado === "agendada" ? conLaHuella : undefined;
    if (llamada?.dealId === deal.id) {
      const efecto = await efectoSobreElDeal(db, deal.id, llamada.id, closerHost(llamada.host, closers), deal.email, llamada.fechaAgenda);
      if (efecto.movioAAgendado) resumen.dealsReparados++;
      continue;
    }
    if (llamada) continue;
    resumen.sinLlamada++;
    if (!token) continue;
    // Tras corregir el correo de la persona, la cita sigue en Calendly con el viejo, que quedó como contacto (546).
    const contactos = await db.select({ valor: leadContactos.valor }).from(leadContactos)
      .where(and(eq(leadContactos.leadId, deal.leadId), eq(leadContactos.tipo, "correo")));
    const resuelta = await resolverCitaDeEnvio({
      token,
      correo: deal.email,
      otrosCorreos: contactos.map((contacto) => contacto.valor),
      linkAgenda: cita.link,
    });
    if (resuelta.estado !== "vigente") continue;
    const registrada = await registrarLlamadaDeCalendly(db, programId, {
      uuidInvitado: resuelta.uuidInvitado,
      inicio: resuelta.inicio,
      correoInvitado: deal.email,
      correoHost: resuelta.correoHost ?? null,
      // La agenda va dentro del formulario: la cita se reservó a más tardar cuando se envió.
      reservadaEn: cita.fechaEnvio && new Date(cita.fechaEnvio).toISOString(),
    });
    if (registrada.tipo === "colgada") resumen.dealsReparados++;
    else if (registrada.tipo === "suelta") registrarFalla(uuid, registrada.motivo);
    } catch (error) {
      registrarFalla(uuid, error);
    }
  }
  return resumen;
}
