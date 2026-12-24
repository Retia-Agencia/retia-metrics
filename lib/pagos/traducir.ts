import { and, eq, sql } from "drizzle-orm";
import { enlacesPago, plataformasPago, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { MONEDAS } from "@/lib/monedas";
import { montoPagado, type EventoHotmart } from "./hotmart";

export const codigoOff = (url: string): string | null => { try { return new URL(url).searchParams.get("off"); } catch { return null; } };

/** Los enlaces que hoy reciben compras de la pasarela: los vigentes y activos de Hotmart del programa. La oferta es su `off=`. */
export const enlacesQueRecibenCompras = (db: Db, programId: string) =>
  db.select({ id: enlacesPago.id, nombre: enlacesPago.nombre, url: enlacesPago.url, skuId: enlacesPago.skuId }).from(enlacesPago)
    .innerJoin(plataformasPago, eq(plataformasPago.id, enlacesPago.plataformaId))
    .where(and(eq(enlacesPago.programId, programId), eq(enlacesPago.activo, true), eq(enlacesPago.vigente, true), sql`lower(${plataformasPago.nombre}) = 'hotmart'`));

/**
 * Una compra de pasarela va al SKU de su enlace de pago, sin mirar fechas (ADR 0151 punto 7): Virtual C4 y Presencial
 * C4 pueden vender a la vez y la fecha no dice cuál se compró. Un enlace sin SKU deja la compra en revisión.
 */
export async function traducirCompra(db: Db, programId: string, compra: EventoHotmart["data"]["purchase"]) {
  const codigoOferta = compra.offer?.code ?? null;
  const base = {
    codigoOferta, enlacePagoId: null as string | null, skuId: null as string | null, cohortId: null as string | null,
    ...montoPagado(compra),
  };
  if (!codigoOferta) return { ...base, estado: "en_revision" as const, motivoRevision: "sin_oferta" };
  const links = await enlacesQueRecibenCompras(db, programId);
  const link = links.find((fila) => codigoOff(fila.url) === codigoOferta);
  if (!link) return { ...base, estado: "en_revision" as const, motivoRevision: "oferta_desconocida" };
  const conLink = { ...base, enlacePagoId: link.id };
  if (!(MONEDAS as readonly string[]).includes(base.moneda)) return { ...conLink, estado: "en_revision" as const, motivoRevision: "moneda_no_soportada" };
  if (!link.skuId) return { ...conLink, estado: "en_revision" as const, motivoRevision: "enlace_sin_sku" };
  // La FK compuesta del enlace garantiza que el SKU es de este programa (ADR 0125).
  const [sku] = await db.select({ cohortId: skus.cohortId }).from(skus).where(eq(skus.id, link.skuId));
  return { ...conLink, skuId: link.skuId, cohortId: sku.cohortId, estado: "sin_emparejar" as const, motivoRevision: null };
}
