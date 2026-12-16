import { eq } from "drizzle-orm";
import { z } from "zod";
import { deals, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { ErrorDeApp } from "@/lib/errors";
import { usd } from "@/lib/format";
import { saldosDeLineas } from "@/lib/queries/saldo";
import { asegurarLineaConCupo, editarValorDeLinea, lineasConCupoVigentes, lineaVigente } from "./lineas";

/** Descuento en USD escrito por el closer. Cero es un descuento válido. */
const esquemaDescuentoUsd = z
  .number({ error: "El descuento debe ser un número." })
  .min(0, "El descuento no puede ser negativo.")
  .multipleOf(0.01, "El descuento admite máximo dos decimales.")
  .lt(100_000_000, "El descuento debe ser menor que USD 100.000.000,00.");

export const esquemaDescuentoUsdOpcional = esquemaDescuentoUsd.optional();

type FilaDeal = typeof deals.$inferSelect;

export interface ValorVendidoCongelado {
  cohortId: string;
  precioTicketUsd: number;
  descuentoUsd: number;
  valorVendidoUsd: number;
  valorAnteriorUsd: number | null;
  abonadoUsd: number;
}

/**
 * Congela el total vendido desde el único precio de lista: el de la cohorte.
 * Todos los escritores pasan por aquí para compartir la asignación de cohorte y
 * las rejas contra el ticket y lo ya abonado.
 */
export async function congelarValorVendido(
  tx: Db,
  entrada: {
    deal: FilaDeal;
    descuentoUsd: number;
    actorId: string | null;
    etiqueta: string;
    lineaId?: string;
    origen?: OrigenOperativo;
  },
): Promise<ValorVendidoCongelado> {
  const descuentoUsd = esquemaDescuentoUsd.parse(entrada.descuentoUsd);
  const conCupo = entrada.lineaId ? [] : await lineasConCupoVigentes(tx, entrada.deal.id);
  // Un descuento del deal entero no dice a cuál de varios cupos va: escribirlo en uno dejaría el total en otra cifra.
  if (conCupo.length > 1) {
    throw new ErrorDeApp("El deal tiene varias líneas con cupo: edita el valor de cada una con «Editar valor» en la sección SKUs.", 422);
  }
  let linea = entrada.lineaId
    ? await lineaVigente(tx, entrada.deal.id, entrada.lineaId)
    : conCupo[0] ?? null;
  if (!linea) {
    // Un deal con cohorte propia conserva su SKU con cupo; sin cohorte está "Sin SKU" (ADR 0140).
    if (entrada.deal.cohortId == null) {
      throw new ErrorDeApp("El deal no tiene SKU: asígnale uno antes de registrar el valor vendido.", 409);
    }
    linea = await asegurarLineaConCupo(tx, {
      deal: entrada.deal, cohortId: entrada.deal.cohortId, actorId: entrada.actorId,
      etiqueta: entrada.etiqueta, origen: entrada.origen,
    });
  }
  const [sku] = await tx.select({ cohortId: skus.cohortId }).from(skus).where(eq(skus.id, linea.skuId));
  if (!sku) throw new ErrorDeApp("La línea no tiene un SKU válido.", 409);
  const cohortId = sku.cohortId;
  const precioTicketUsd = Number(linea.precioListaUsd);
  if (descuentoUsd >= precioTicketUsd) {
    throw new ErrorDeApp(
      `El descuento no puede ser igual o mayor que el ticket de la cohorte (${usd(precioTicketUsd)}).`,
      422,
    );
  }

  const valorVendidoUsd = Math.round((precioTicketUsd - descuentoUsd) * 100) / 100;
  const saldo = (await saldosDeLineas(tx, [entrada.deal.id])).get(linea.id);
  const abonadoUsd = saldo?.abonado ?? 0;
  if (valorVendidoUsd < abonadoUsd) {
    throw new ErrorDeApp(
      `El valor vendido (${usd(valorVendidoUsd)}) queda por debajo de lo ya abonado (${usd(abonadoUsd)}): anula primero el abono que sobra.`,
      422,
    );
  }

  const valorAnteriorUsd = Number(linea.valorVendidoUsd);
  await editarValorDeLinea(tx, {
    deal: entrada.deal, lineaId: linea.id, valorVendidoUsd,
    actorId: entrada.actorId, etiqueta: entrada.etiqueta, origen: entrada.origen,
  });

  return { cohortId, precioTicketUsd, descuentoUsd, valorVendidoUsd, valorAnteriorUsd, abonadoUsd };
}
