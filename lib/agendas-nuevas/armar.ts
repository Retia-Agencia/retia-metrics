import { and, asc, eq, exists, gt, gte, inArray, isNotNull, lt, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { reservaDeLlamada } from "@/lib/calendly/colgar-llamada";
import { ORIGENES_DE_SUELTA_ASIGNABLE } from "@/lib/calendly/suelta";
import { agendadaSql } from "@/lib/deals/resultados-de-llamada";
import { calls, changeLog, deals, leads, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { enlaceDeDeal } from "@/lib/nav";
import { vigente } from "@/lib/queries/vigente";
import type { RespuestaAgendasNuevas } from "./contrato";
import { textoDeAgendaNueva } from "./texto";

/**
 * Las agendas de Calendly y de Fluxi que acaban de entrar (ticket 553), para que un closer llame mientras la persona está caliente.
 *
 * Una llamada se avisa si es de Calendly o de Fluxi, vigente, sigue agendada para el futuro, de un programa activo, y entró al CRM
 * y se reservó (según su agenda) en la ventana. La doble condición evita que un backfill o una reconciliación tardía
 * anuncie una reserva vieja. Se excluye la agenda que una persona creó en el CRM: ese closer ya tiene al lead al
 * teléfono. Una llamada suelta (sin deal) también se avisa y toma nombre y celular de `calls.raw`.
 */

const VENTANA_MS = 30 * 60 * 1000;

export async function agendasNuevas(
  db: Db,
  e: { origen: string; ahora?: Date; closerId?: string },
): Promise<RespuestaAgendasNuevas> {
  const ahora = e.ahora ?? new Date();
  const desde = new Date(ahora.getTime() - VENTANA_MS);
  const anterior = alias(calls, "anterior");
  const closerDeLaLlamada = alias(users, "closer_llamada");
  const closerDelDeal = alias(users, "closer_deal");

  const filas = await db
    .select({
      llamadaId: calls.id,
      dealId: deals.id,
      programa: programs.nombre,
      slug: programs.slug,
      fechaAgenda: calls.fechaAgenda,
      nombreLead: leads.nombre,
      telefonoLead: leads.telefono,
      nombreRaw: sql<string | null>`${calls.raw}->>'nombre'`,
      telefonoRaw: sql<string | null>`${calls.raw}->>'telefono'`,
      closerLlamada: closerDeLaLlamada.nombre,
      closerDeal: closerDelDeal.nombre,
      reagendo: exists(
        db.select({ uno: sql`1` }).from(anterior).where(and(
          eq(anterior.dealId, calls.dealId),
          ne(anterior.id, calls.id),
          vigente(calls),
          vigente(anterior),
          lt(anterior.createdAt, calls.createdAt),
        )),
      ),
    })
    .from(calls)
    .innerJoin(programs, eq(programs.id, calls.programId))
    .leftJoin(deals, and(eq(deals.id, calls.dealId), vigente(deals)))
    .leftJoin(leads, eq(leads.id, deals.leadId))
    .leftJoin(closerDeLaLlamada, eq(closerDeLaLlamada.id, calls.closerUserId))
    .leftJoin(closerDelDeal, eq(closerDelDeal.id, deals.ownerUserId))
    .where(and(
      inArray(calls.origen, ORIGENES_DE_SUELTA_ASIGNABLE),
      vigente(calls),
      agendadaSql(),
      isNotNull(calls.fechaAgenda),
      gt(calls.fechaAgenda, ahora),
      eq(programs.activo, true),
      gte(calls.createdAt, desde),
      gte(reservaDeLlamada, sql.param(desde, calls.createdAt)),
      // El closer de la llamada es el mismo del texto: el de la llamada y, si no tiene, el dueño del deal.
      e.closerId ? sql`coalesce(${calls.closerUserId}, ${deals.ownerUserId}) = ${e.closerId}` : undefined,
      sql`not exists (
        select 1 from ${changeLog}
        where ${changeLog.tabla} = 'calls' and ${changeLog.registroId} = ${calls.id}
          and ${changeLog.campo} = 'fechaAgenda' and ${changeLog.userId} is not null
      )`,
    ))
    .orderBy(asc(calls.createdAt), asc(calls.id));

  return {
    avisos: filas.map((fila) => ({
      llamadaId: fila.llamadaId,
      texto: textoDeAgendaNueva({
        programa: fila.programa,
        nombre: fila.nombreLead ?? fila.nombreRaw,
        telefono: fila.telefonoLead ?? fila.telefonoRaw,
        // `fechaAgenda` es no nula por el `isNotNull` del where.
        fechaAgenda: fila.fechaAgenda as Date,
        closer: fila.closerLlamada ?? fila.closerDeal,
        reagendo: fila.reagendo === true,
        enlace: fila.dealId ? enlaceDeDeal(e.origen, fila.slug, fila.dealId) : null,
      }),
    })),
  };
}
