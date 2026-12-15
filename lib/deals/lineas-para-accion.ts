import { and, asc, eq, inArray } from "drizzle-orm";
import { abonos, dealLineas, deals, leads, programs, skus } from "@/lib/db/schema";
import { huellaDeEstado } from "@/lib/db/huella";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { exigirDealVisible } from "./alcance";
import { huellaDeAccionAbonos } from "./estado-para-accion";
import { puedeTrabajarDeal, type ActorDeDeal } from "./permiso";

/**
 * Lo que las acciones de líneas del MCP (ticket 386) necesitan leer: la reja de la ficha, el estado de las líneas
 * antes y después, y la huella. Vive aquí y no en `lib/mcp/` porque el guardián del MCP prohíbe el SQL fuera de
 * token, sesión, bitácora y vistas previas.
 */

const MENSAJE_SIN_PERMISO_DE_LINEAS = "Solo el dueño o quien administra puede editar los SKUs del deal.";

/**
 * Quién puede tocar las líneas de ESTE deal, con el mismo orden de rejas que `dealEditable` de la ficha
 * (`app/(app)/p/[programa]/deals/[id]/acciones.ts`): alcance, deal vigente, dueño o administrador.
 * La ficha y el MCP importan esta misma función.
 */
export async function dealEditableParaLineas(db: Db, actor: ActorDeDeal, dealId: string) {
  await exigirDealVisible(db, actor, dealId);
  const [deal] = await db.select().from(deals).where(and(eq(deals.id, dealId), vigente(deals)));
  if (!deal) throw new ErrorDeApp("No existe el deal vigente.", 404);
  if (!puedeTrabajarDeal(actor, deal)) throw new ErrorDeApp(MENSAJE_SIN_PERMISO_DE_LINEAS, 403);
  const [lead] = await db.select({ nombre: leads.nombre, email: leads.emailNormalizado }).from(leads).where(eq(leads.id, deal.leadId));
  return { deal, etiqueta: lead?.nombre ?? lead?.email ?? deal.id };
}

async function lineasDelDeal(db: Db, dealId: string, bloquear = false) {
  const consulta = db.select({
    id: dealLineas.id,
    sku: skus.codigo,
    skuId: dealLineas.skuId,
    valorVendidoUsd: dealLineas.valorVendidoUsd,
    anuladaEn: dealLineas.anuladaEn,
  }).from(dealLineas)
    .innerJoin(skus, eq(skus.id, dealLineas.skuId))
    .where(and(eq(dealLineas.dealId, dealId), incluyendoAnulados(dealLineas)))
    .orderBy(asc(dealLineas.asignadaEn), asc(dealLineas.id));
  return bloquear ? await consulta.for("update", { of: dealLineas }) : await consulta;
}

export async function estadoDeLineasParaAccion(db: Db, dealId: string) {
  const [deal] = await db.select({ etapa: deals.etapa, valorVendidoUsd: deals.valorVendidoUsd })
    .from(deals).where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  if (!deal) return null;
  const lineas = (await lineasDelDeal(db, dealId)).filter((linea) => linea.anuladaEn == null);
  return {
    etapa: deal.etapa,
    valor_vendido_usd: deal.valorVendidoUsd,
    lineas: lineas.map((linea) => ({ id: linea.id, sku: linea.sku, valor_vendido_usd: linea.valorVendidoUsd })),
  };
}

/** El precio de lista de cada SKU pedido, por id: lo que una línea nueva sin valor vendido recibe (`lib/deals/lineas.ts`). */
export async function preciosDeListaParaAccion(db: Db, dealId: string, skuIds: readonly string[]): Promise<Map<string, string>> {
  if (!skuIds.length) return new Map();
  // Solo los SKU del programa del deal: el precio de uno ajeno no se nombra.
  const filas = await db.select({ id: skus.id, precio: skus.precioListaUsd }).from(skus)
    .innerJoin(deals, eq(deals.programId, skus.programId))
    .where(and(eq(deals.id, dealId), inArray(skus.id, [...skuIds]), incluyendoAnulados(deals)));
  return new Map(filas.map((fila) => [fila.id, fila.precio]));
}

/** Los abonos vigentes de una línea (`lineaId`, que debe ser del deal) o de todo el deal: cuántos son y cuánto suman por moneda. */
export async function abonosVigentesParaAccion(db: Db, donde: { dealId: string; lineaId?: string }): Promise<{ cantidad: number; porMoneda: { moneda: string; total: number }[] }> {
  // Siempre por el deal: una línea de otro deal no cuenta sus abonos aquí, antes de que el alcance rechace.
  const filtro = donde.lineaId ? and(eq(abonos.dealId, donde.dealId), eq(abonos.lineaId, donde.lineaId)) : eq(abonos.dealId, donde.dealId);
  const filas = await db.select({ monto: abonos.monto, moneda: abonos.moneda }).from(abonos).where(and(filtro, vigente(abonos)));
  const porMoneda = new Map<string, number>();
  for (const fila of filas) porMoneda.set(fila.moneda, (porMoneda.get(fila.moneda) ?? 0) + Number(fila.monto));
  return { cantidad: filas.length, porMoneda: [...porMoneda].map(([moneda, total]) => ({ moneda, total })) };
}

/** ¿La línea del deal es de un SKU «Sin clasificar»? Solo esas se funden con una línea que el deal ya tiene del SKU nuevo (`cambiarSkuDeLinea`). */
export async function lineaEsSinClasificarParaAccion(db: Db, dealId: string, lineaId: string): Promise<boolean> {
  const [fila] = await db.select({ slug: skus.slug }).from(dealLineas).innerJoin(skus, eq(skus.id, dealLineas.skuId))
    .where(and(eq(dealLineas.id, lineaId), eq(dealLineas.dealId, dealId)));
  return fila?.slug === "sin_clasificar";
}

export async function huellaDeAccionLineas(db: Db, dealId: string, opciones?: { bloquear?: true }): Promise<string | null> {
  const base = await huellaDeAccionAbonos(db, dealId, opciones);
  if (!base) return null;
  const lineas = await lineasDelDeal(db, dealId, opciones?.bloquear === true);
  return huellaDeEstado({ base, lineas });
}

/** El deal VIGENTE con el slug de su programa, para armar la ruta del catálogo de SKUs en la ficha; `null` si no existe o está anulado. */
export async function dealVigenteConSlugDelPrograma(db: Db, dealId: string): Promise<{ programId: string; programaSlug: string } | null> {
  const [deal] = await db.select({ programId: deals.programId, programaSlug: programs.slug })
    .from(deals)
    .innerJoin(programs, eq(programs.id, deals.programId))
    .where(and(eq(deals.id, dealId), vigente(deals)))
    .limit(1);
  return deal ?? null;
}
