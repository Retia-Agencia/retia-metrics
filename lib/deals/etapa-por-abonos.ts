import { and, eq, sql } from "drizzle-orm";
import { abonos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { vigente } from "@/lib/queries/vigente";
import type { EtapaDeal } from "./etapas";
import { estadoDePagoPorLineas, recalcularDealPorLineas, type Actor, type FilaDeal } from "./lineas";
import { etapaALaQueVuelve, moverEtapa } from "./mover-etapa";

// Encima de mover-etapa y de lineas: devolver la etapa tras anular un abono necesita las dos y ninguna puede importarlo.

/** Recalcula la reversión D15 después de anular, conservando A2 → A1 del motor. */
export async function recalcularEtapaTrasAnularAbono(
  tx: Db,
  deal: FilaDeal,
  { origen = "app", reversionId }: Pick<Actor, "origen" | "reversionId"> = {},
): Promise<EtapaDeal> {
  // Sin flecha de dinero desde Cierre perdido ni A futuro: vuelven al embudo solo por recuperación con motivo (ADR 0143).
  if (deal.anuladoEn || deal.etapa === "cierre_perdido" || deal.etapa === "a_futuro") return deal.etapa;
  const [conteo] = await tx.select({ total: sql<number>`count(*)::int` }).from(abonos)
    .where(and(eq(abonos.dealId, deal.id), vigente(abonos)));
  // La venta sin abono de D15 no debe ocultar A1 al anular el último pago.
  const destino = Number(conteo?.total ?? 0) === 0
    ? null
    : (await estadoDePagoPorLineas(tx, deal.id)).destino;
  const sistema = { tipo: "sistema" } as const;
  let etapa: EtapaDeal = deal.etapa;
  if (destino === null) {
    if (etapa === "ganado_completo") {
      await moverEtapa(tx, { dealId: deal.id, a: "ganado_parcial", actor: sistema, origen, reversionId });
      etapa = "ganado_parcial";
    }
    if (etapa === "ganado_parcial") {
      const previa = await etapaALaQueVuelve(tx, deal.id);
      await moverEtapa(tx, { dealId: deal.id, a: previa, actor: sistema, origen, reversionId });
      etapa = previa;
    }
    await recalcularDealPorLineas(tx, deal.id, { actorId: null, etiqueta: deal.id, origen, reversionId });
    return etapa;
  }
  if (etapa !== destino) {
    await moverEtapa(tx, { dealId: deal.id, a: destino, actor: sistema, origen, reversionId });
    etapa = destino;
  }
  return etapa;
}
