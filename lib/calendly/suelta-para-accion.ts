import { and, eq } from "drizzle-orm";
import { calls, deals, leads } from "@/lib/db/schema";
import { normalizarEmail } from "@/lib/ingesta/identidad";
import { candidatosPorCorreo, COLUMNAS_DE_LA_PERSONA } from "./colgar-llamada";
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
      ...COLUMNAS_DE_LA_PERSONA,
    })
    .from(calls)
    .where(and(eq(calls.id, callId), sueltaPorAsignar(), vigente(calls)));
  const [llamada] = opciones.bloquear ? await consulta.for("update", { of: calls }) : await consulta;
  return llamada ?? null;
}

/**
 * Colgar una llamada de un correo que no es de ningún contacto del lead del deal: la pantalla lo deja pasar (quien cuelga ve
 * los dos correos y decide), así que aquí tampoco se bloquea, pero se dice. «Es de este lead» lo responde el mismo
 * emparejamiento por correo del webhook (`candidatosPorCorreo`: el correo llave y los contactos del lead).
 */
export async function avisoDeCorreoDistinto(db: Db, dealId: string, programId: string, correoDeLaLlamada: string | null): Promise<string | null> {
  const correo = normalizarEmail(correoDeLaLlamada);
  if (!correo) return null;
  const [deal] = await db.select({ leadId: deals.leadId, correoDelLead: leads.emailNormalizado }).from(deals)
    .innerJoin(leads, eq(leads.id, deals.leadId)).where(and(eq(deals.id, dealId), vigente(deals)));
  if (!deal) return null;
  const candidatos = await candidatosPorCorreo(db, programId, correo);
  if (candidatos.some((candidato) => candidato.leadId === deal.leadId)) return null;
  return `El correo de la llamada (${correo}) no es el del lead de este deal (${deal.correoDelLead}) ni uno de sus contactos: confirma que es la misma persona antes de colgarla; si no lo es, se deshace y la llamada vuelve a quedar suelta.`;
}
