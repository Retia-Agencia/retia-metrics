import type { Db } from "@/lib/db/tipos";
import { dealsDeLeads, type DealDeLead } from "@/lib/leads/parecidos";
import type { EtapaDeal } from "./etapas";

/** Las etapas que liberan el cupo, las mismas del indice `deals_uno_abierto_por_lead_y_programa_idx`. */
const CERRADAS: EtapaDeal[] = ["ganado_completo", "cierre_perdido"];

/** El deal abierto (no cerrado, no anulado) del lead en el programa, si lo hay. */
export async function dealAbiertoDe(db: Db, leadId: string, programId: string): Promise<DealDeLead | null> {
  const deal = (await dealsDeLeads(db, programId, [leadId])).get(leadId);
  return deal && !CERRADAS.includes(deal.etapa) ? deal : null;
}
