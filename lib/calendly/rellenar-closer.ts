import { and, eq, gt, inArray, isNotNull, isNull, notInArray, or, sql } from "drizzle-orm";
import { calls, deals, programs } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { editarConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { agendadaSql, estaAgendada } from "@/lib/deals/resultados-de-llamada";
import { vigente } from "@/lib/queries/vigente";
import { ORIGENES_DE_SUELTA_ASIGNABLE } from "./suelta";
import { titularAnteriorDeCuenta } from "./cuentas";
import { closerHost } from "./emparejar-llamada";
import { closersConCalendly, darDealAlHost } from "./colgar-llamada";

/** Etapas en las que un deal ya no recibe el deal de una cita (ADR 0037, ADR 0038). */
const ETAPAS_CERRADAS: EtapaDeal[] = ["ganado_completo", "cierre_perdido"];

/**
 * El unico escritor del closer de una llamada: pone `closer_user_id` con rastro. Lo
 * reusan el relleno masivo y la asignacion de una cuenta de Calendly a una membresia,
 * para que haya una sola forma de escribir ese campo.
 */
async function escribirCloserDeLlamada(
  tx: Db,
  llamada: { callId: string; etiqueta: string | null },
  userId: string,
  actorId: string | null,
  origen?: OrigenOperativo,
): Promise<void> {
  await editarConRastro(
    {
      db: tx,
      tabla: calls,
      nombreTabla: "calls",
      actorId,
      etiqueta: llamada.etiqueta ?? llamada.callId,
      origen,
    },
    llamada.callId,
    { closerUserId: userId },
  );
}

/** Lo que cambia de manos al vincular una cuenta. */
export interface LoQuePasaAlHost { citas: number; deals: number }

export interface LlamadaSinCloserQueNoCasa {
  callId: string;
  programa: string;
  hostEmail: string;
}

interface LlamadaAtribuible {
  callId: string;
  programId: string;
  etiqueta: string | null;
  dealId: string | null;
  resultado: typeof calls.$inferSelect.resultado;
}

async function atribuirLlamadaAlHost(
  tx: Db,
  fila: LlamadaAtribuible,
  userId: string,
  actorId: string | null,
  origen?: OrigenOperativo,
): Promise<boolean> {
  await escribirCloserDeLlamada(tx, fila, userId, actorId, origen);
  if (!estaAgendada(fila.resultado) || fila.dealId === null) return false;

  const [deal] = await tx
    .select({ id: deals.id, ownerUserId: deals.ownerUserId })
    .from(deals)
    .where(
      and(
        eq(deals.id, fila.dealId),
        eq(deals.programId, fila.programId),
        notInArray(deals.etapa, ETAPAS_CERRADAS),
        vigente(deals),
      ),
    );
  if (!deal || deal.ownerUserId === userId) return false;
  await darDealAlHost(tx, deal.id, fila.callId, deal.ownerUserId, userId, fila.etiqueta ?? deal.id, { origen });
  return true;
}

export async function rellenarCloserDeLlamadas(
  db: Db,
  opciones: { aplicar: boolean; actorId: string },
): Promise<{ casan: number; dealsReasignados: number; noCasan: LlamadaSinCloserQueNoCasa[] }> {
  return db.transaction(async (tx) => {
    const filas = await tx
      .select({
        callId: calls.id,
        programId: calls.programId,
        programa: programs.slug,
        hostEmail: calls.calendlyHostEmail,
        etiqueta: calls.emailLead,
        dealId: calls.dealId,
        resultado: calls.resultado,
      })
      .from(calls)
      .innerJoin(programs, eq(programs.id, calls.programId))
      .where(
        and(
          inArray(calls.origen, ORIGENES_DE_SUELTA_ASIGNABLE),
          isNull(calls.closerUserId),
          isNotNull(calls.calendlyHostEmail),
          vigente(calls),
        ),
      );
    const closersPorPrograma = new Map<string, Awaited<ReturnType<typeof closersConCalendly>>>();
    for (const programId of new Set(filas.map((fila) => fila.programId))) {
      closersPorPrograma.set(programId, await closersConCalendly(tx, programId));
    }

    const noCasan: LlamadaSinCloserQueNoCasa[] = [];
    let casan = 0;
    let dealsReasignados = 0;
    for (const fila of filas) {
      const host = closerHost(fila.hostEmail, closersPorPrograma.get(fila.programId) ?? []);
      if (host === null) {
        noCasan.push({ callId: fila.callId, programa: fila.programa, hostEmail: fila.hostEmail! });
        continue;
      }
      casan += 1;
      if (opciones.aplicar) {
        if (await atribuirLlamadaAlHost(tx, fila, host, opciones.actorId)) dealsReasignados += 1;
      }
    }
    return { casan, dealsReasignados, noCasan };
  });
}

/**
 * Al vincular una cuenta de Calendly a una membresia (ADR 0049, ADR 0074), las citas que
 * esa host ya hospedaba quedaban sin closer porque en su momento no habia a quien atribuir.
 * Esta funcion las repara dentro de la MISMA transaccion del guardado:
 *
 *  - Toda llamada vigente de ESE programa con origen Calendly o Fluxi, sin closer y cuyo
 *    `calendly_host_email` es el correo recien vinculado pasa a tener `closer_user_id` = el
 *    dueño de la membresia, con rastro (reusa el escritor comun).
 *  - Si ademas la cita sigue agendada y cuelga de un deal ABIERTO, el deal pasa a la host como
 *    si la cita acabara de entrar: `darDealAlHost` deja al dueño anterior como setter.
 *  - Si la cuenta era de otro closer, sus citas FUTURAS sin resultado también pasan, con su deal:
 *    las va a tomar quien ahora tiene la cuenta. Las pasadas y las que alguien reasignó a mano a un
 *    tercero no se tocan.
 *
 * Siempre acotada por `programId` (los programas no se cruzan) y toda lectura de `calls` y
 * `deals` pasa por `vigente(...)`. Devuelve cuántas citas y cuántos deals pasaron.
 */
export async function asignarLlamadasDelHost(
  tx: Db,
  datos: { programId: string; correo: string; userId: string; actorId: string; origen?: OrigenOperativo },
): Promise<LoQuePasaAlHost> {
  const correo = datos.correo.toLowerCase();
  const anterior = await titularAnteriorDeCuenta(tx, datos.programId, correo);
  const filas = await tx
    .select({
      callId: calls.id,
      etiqueta: calls.emailLead,
      dealId: calls.dealId,
      resultado: calls.resultado,
      programId: calls.programId,
    })
    .from(calls)
    .where(
      and(
        eq(calls.programId, datos.programId),
        inArray(calls.origen, ORIGENES_DE_SUELTA_ASIGNABLE),
        anterior === null || anterior === datos.userId
          ? isNull(calls.closerUserId)
          : or(
              isNull(calls.closerUserId),
              and(eq(calls.closerUserId, anterior), agendadaSql(), gt(calls.fechaAgenda, new Date())),
            ),
        eq(sql`lower(${calls.calendlyHostEmail})`, correo),
        vigente(calls),
      ),
    );

  let dealsQuePasan = 0;
  for (const fila of filas) {
    if (await atribuirLlamadaAlHost(tx, fila, datos.userId, datos.actorId, datos.origen)) dealsQuePasan += 1;
  }
  return { citas: filas.length, deals: dealsQuePasan };
}

/**
 * Las citas de una cuenta que vincularla podría mover, con su closer y el dueño de su deal: si cambian después de una vista
 * previa, lo que se confirmaría ya no es lo que se vio.
 */
export async function citasMoviblesDeCuenta(db: Db, programId: string, correo: string) {
  return db
    .select({ id: calls.id, closer: calls.closerUserId, resultado: calls.resultado, dueno: deals.ownerUserId, etapa: deals.etapa })
    .from(calls)
    .leftJoin(deals, and(eq(deals.id, calls.dealId), vigente(deals)))
    .where(
      and(
        eq(calls.programId, programId),
        inArray(calls.origen, ORIGENES_DE_SUELTA_ASIGNABLE),
        eq(sql`lower(${calls.calendlyHostEmail})`, correo.toLowerCase()),
        or(isNull(calls.closerUserId), and(agendadaSql(), gt(calls.fechaAgenda, new Date()))),
        vigente(calls),
      ),
    )
    .orderBy(calls.id);
}
