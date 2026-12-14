import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { abonos, dealLineas, deals, skus, type ComisionSoltada } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { editarConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { ErrorDeApp } from "@/lib/errors";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { esEtapaVendida } from "./etapas";
import { esLineaVendida } from "./linea-vendida";

export interface ActorDeComisionDeLinea {
  actorId: string | null;
  etiqueta: string;
  origen?: OrigenOperativo;
  reversionId?: string;
}

/** Congela en cada línea vendida el porcentaje vigente de su SKU. */
export async function congelarComisionDeLineas(
  tx: Db,
  dealId: string,
  actor: ActorDeComisionDeLinea,
): Promise<void> {
  const [deal] = await tx.select({ etapa: deals.etapa, cortesia: deals.cortesia })
    .from(deals)
    .where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  if (!deal) throw new ErrorDeApp("No existe el deal.", 404);

  const filas = await tx.select({
    lineaId: dealLineas.id,
    cuentaComoCupo: skus.cuentaComoCupo,
    porcentajeDelSku: skus.comisionPorcentaje,
    congelado: dealLineas.comisionPorcentaje,
    abonosVigentes: sql<number>`count(${abonos.id})::int`,
  }).from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .leftJoin(abonos, and(eq(abonos.lineaId, dealLineas.id), vigente(abonos)))
    .where(and(eq(dealLineas.dealId, dealId), vigente(dealLineas)))
    .groupBy(dealLineas.id, dealLineas.comisionPorcentaje, skus.cuentaComoCupo, skus.comisionPorcentaje)
    .orderBy(asc(dealLineas.asignadaEn), asc(dealLineas.id));

  const abonosVigentesDelDeal = filas.reduce((total, fila) => total + Number(fila.abonosVigentes), 0);
  for (const fila of filas) {
    if (fila.congelado !== null || fila.porcentajeDelSku === null || !esLineaVendida({
      etapa: deal.etapa,
      cortesia: deal.cortesia,
      cuentaComoCupo: fila.cuentaComoCupo,
      abonosVigentes: Number(fila.abonosVigentes),
      abonosVigentesDelDeal,
    })) continue;
    await editarConRastro(
      {
        db: tx, tabla: dealLineas, nombreTabla: "deal_lineas", actorId: actor.actorId,
        etiqueta: actor.etiqueta, origen: actor.origen ?? "app", reversionId: actor.reversionId,
      },
      fila.lineaId,
      { comisionPorcentaje: fila.porcentajeDelSku },
    );
  }
}

/**
 * Suelta el % congelado cuando anular un abono deja al deal sin venta (sin abonos vigentes y fuera de Abonado o Completo):
 * esa venta no existió y el pago real siguiente congela el % de ese día. Guarda en el abono anulado lo que soltó, por línea
 * y con su SKU, para que recuperarlo lo devuelva. Solo lo llama la anulación del abono: un deal que sale de la venta por un
 * movimiento de etapa y vuelve conserva su % (ADR 0137, enmienda del 20-nov).
 */
export async function soltarComisionDeLineas(
  tx: Db, dealId: string, anulacion: { abonoId: string; operacionId: string }, actor: ActorDeComisionDeLinea,
): Promise<void> {
  const [deal] = await tx.select({ etapa: deals.etapa }).from(deals).where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  if (!deal || esEtapaVendida(deal.etapa)) return;
  const [pagos] = await tx.select({ total: sql<number>`count(*)::int` }).from(abonos).where(and(eq(abonos.dealId, dealId), vigente(abonos)));
  if (Number(pagos?.total ?? 0) > 0) return;
  const congeladas = await tx.select({ id: dealLineas.id, skuId: dealLineas.skuId, pct: dealLineas.comisionPorcentaje }).from(dealLineas)
    .where(and(eq(dealLineas.dealId, dealId), vigente(dealLineas), isNotNull(dealLineas.comisionPorcentaje)))
    .orderBy(asc(dealLineas.asignadaEn), asc(dealLineas.id));
  if (congeladas.length === 0) return;
  const rastro = {
    db: tx, actorId: actor.actorId, etiqueta: actor.etiqueta, origen: actor.origen ?? "app", reversionId: actor.reversionId,
  } as const;
  const soltada: ComisionSoltada = {};
  for (const { id, skuId, pct } of congeladas) {
    soltada[id] = { pct: pct!, skuId };
    await editarConRastro({ ...rastro, tabla: dealLineas, nombreTabla: "deal_lineas" }, id, { comisionPorcentaje: null });
  }
  // Con la operación de la anulación: es parte de ese evento y deshacerlo lo lee como tal (`grupos.ts`).
  await editarConRastro(
    { ...rastro, tabla: abonos, nombreTabla: "abonos", operacionId: anulacion.operacionId }, anulacion.abonoId, { comisionSoltada: soltada },
  );
}
