import { and, eq } from "drizzle-orm";
import { deals, leads, users } from "@/lib/db/schema";
import { claveCloserSql, etiquetaDeCloserSql } from "@/lib/closers/identidad";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import type { Db } from "@/lib/db/tipos";
import { sumarDias } from "@/lib/dias-habiles";
import { claveDeFiltroDeDeals, delFiltroDeDeals, porClaveDeDeal, type FiltroDeDeals } from "@/lib/queries/metricas-filtros";
import { vigente } from "@/lib/queries/vigente";

/**
 * Los compromisos verbales (ADR 0053): deals vigentes en Compromiso verbal, por su fecha límite de pago.
 *
 * - **Vencido es estrictamente anterior a hoy** (día de Bogotá): el día de la fecha límite aún es plazo. UNA sola definición
 *   (`compromisoVencido`) que usan el Inbox, el Kanban y la lista; ninguna otra vuelve a comparar la fecha.
 * - **Closer es el dueño del deal.** Anulados y perdidos nunca entran (`vigente(deals)`).
 */
/** `vencido` marca lo que ya pasó de plazo: la pantalla y la lista lo pintan en tono de peligro. */
export const TRAMOS_DE_COMPROMISO = [
  { clave: "vencidos", nombre: "Vencidos", vencido: true },
  { clave: "hoy", nombre: "Vencen hoy" },
  { clave: "proximos_7_dias", nombre: "Próximos 7 días" },
  { clave: "mas_adelante", nombre: "Más adelante" },
  { clave: "sin_fecha", nombre: "Sin fecha" },
] as const;
export type TramoDeCompromiso = (typeof TRAMOS_DE_COMPROMISO)[number]["clave"];

export function compromisoVencido(deal: { etapa: string; fechaLimitePago: string | null }, hoy: string): boolean {
  return deal.etapa === "compromiso_verbal" && deal.fechaLimitePago !== null && deal.fechaLimitePago < hoy;
}

export function tramoDeCompromiso(fechaLimitePago: string | null, hoy: string): TramoDeCompromiso {
  if (fechaLimitePago === null) return "sin_fecha";
  if (compromisoVencido({ etapa: "compromiso_verbal", fechaLimitePago }, hoy)) return "vencidos";
  if (fechaLimitePago === hoy) return "hoy";
  return fechaLimitePago <= sumarDias(hoy, 7) ? "proximos_7_dias" : "mas_adelante";
}

export interface DealEnCompromiso {
  dealId: string;
  leadId: string;
  nombreLead: string | null;
  emailLead: string;
  closer: string | null;
  claveCloser: string;
  etapa: string;
  fechaLimitePago: string | null;
}

export type FiltroDeCompromisos = FiltroDeDeals & { claveCloser?: string | null };

/** Una vez por solicitud: la lista, su resumen y su total leen lo mismo. */
export function compromisosVerbales(db: Db, filtro: FiltroDeCompromisos): Promise<DealEnCompromiso[]> {
  return unaVezPorSolicitud(db, claveDe("compromisosVerbales", claveDeFiltroDeDeals(filtro), filtro.claveCloser ?? null), () => db
    .select({
      dealId: deals.id,
      leadId: deals.leadId,
      nombreLead: leads.nombre,
      emailLead: leads.emailNormalizado,
      closer: etiquetaDeCloserSql(),
      claveCloser: claveCloserSql(users.id, users.closerId),
      etapa: deals.etapa,
      fechaLimitePago: deals.fechaLimitePago,
    })
    .from(deals)
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .leftJoin(users, eq(users.id, deals.ownerUserId))
    .where(and(delFiltroDeDeals(filtro, db), porClaveDeDeal(filtro.claveCloser), eq(deals.etapa, "compromiso_verbal"), vigente(deals))));
}
