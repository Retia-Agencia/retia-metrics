import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { dealsDeLeads, duenoYEtapa, type DealDeLead } from "@/lib/leads/parecidos";
import type { EtapaDeal } from "./etapas";

/** Las etapas que liberan el cupo, las mismas del indice `deals_uno_abierto_por_lead_y_programa_idx`. */
const CERRADAS: EtapaDeal[] = ["ganado_completo", "cierre_perdido"];

export const ocupaElCupo = (etapa: EtapaDeal): boolean => !CERRADAS.includes(etapa);

/** El deal abierto (no cerrado, no anulado) del lead en el programa, si lo hay. */
export async function dealAbiertoDe(db: Db, leadId: string, programId: string): Promise<DealDeLead | null> {
  const deal = (await dealsDeLeads(db, programId, [leadId])).get(leadId);
  return deal && ocupaElCupo(deal.etapa) ? deal : null;
}

/** Conflicto que las pantallas convierten en un enlace real al deal que bloquea. */
export class OtroDealAbierto extends ErrorDeApp {
  readonly dealId: string;
  constructor(otro: DealDeLead, porQue: string) {
    super(`Este lead ya tiene otro deal abierto en el programa (${duenoYEtapa(otro)}): ${porQue} Cierra o anula el otro deal primero.`, 409);
    this.dealId = otro.dealId;
  }
}

/** Antes de que un deal cerrado o anulado vuelva a estar abierto: el índice de la base lo rechazaría con un error crudo. */
export async function exigirSinOtroDealAbierto(tx: Db, deal: { leadId: string; programId: string }, porQue: string): Promise<void> {
  const otro = await dealAbiertoDe(tx, deal.leadId, deal.programId);
  if (otro) throw new OtroDealAbierto(otro, porQue);
}
