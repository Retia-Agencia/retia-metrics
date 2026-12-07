import { and, eq } from "drizzle-orm";
import { calls } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { vigente } from "@/lib/queries/vigente";
import { sueltaPorAsignar } from "./suelta";

/**
 * Lo que una acción del MCP necesita saber de una llamada SUELTA (sin deal, de Calendly, vigente) para ubicarla
 * en su programa y detectar que cambió entre la vista previa y el sí. Una sola lectura: la misma condición que
 * `descartarLlamadaSuelta` y `crearDealDesdeSuelta` (`sueltaPorAsignar` y vigencia), para que una cita ya
 * asignada o anulada responda como inexistente en los dos lados.
 */
export async function leerSueltaParaAccion(db: Db, callId: string, opciones: { bloquear?: true } = {}) {
  const consulta = db
    .select({
      programId: calls.programId,
      emailLead: calls.emailLead,
      fechaAgenda: calls.fechaAgenda,
      host: calls.calendlyHostEmail,
      closerUserId: calls.closerUserId,
      dealId: calls.dealId,
      anuladoEn: calls.anuladoEn,
    })
    .from(calls)
    .where(and(eq(calls.id, callId), sueltaPorAsignar(), vigente(calls)));
  const [llamada] = opciones.bloquear ? await consulta.for("update", { of: calls }) : await consulta;
  return llamada ?? null;
}
