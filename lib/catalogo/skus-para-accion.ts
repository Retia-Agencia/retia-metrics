import { and, eq, sql } from "drizzle-orm";
import { cohorts, dealLineas, deals, programs, skus } from "@/lib/db/schema";
import { vigente } from "@/lib/queries/vigente";
import { huellaDeEstado } from "@/lib/db/huella";
import type { Db } from "@/lib/db/tipos";

/**
 * Lecturas de SKU para las acciones del MCP (ticket 386): el estado que se muestra antes de confirmar y la huella
 * que detecta un cambio entre la vista previa y la confirmación. Vive aquí y no en `lib/mcp/` porque el guardián
 * del MCP prohíbe el SQL fuera de token, sesión, bitácora y vistas previas.
 */

export async function leerSkuParaAccion(db: Db, id: string, bloquear = false) {
  const consulta = db.select({ sku: skus, codigoCohorte: cohorts.codigo }).from(skus)
    .innerJoin(cohorts, eq(cohorts.id, skus.cohortId))
    .where(eq(skus.id, id));
  const [fila] = bloquear ? await consulta.for("update", { of: skus }) : await consulta;
  return fila ?? null;
}

export async function leerProgramaParaAccion(db: Db, id: string) {
  const [programa] = await db.select({ id: programs.id, nombre: programs.nombre }).from(programs).where(eq(programs.id, id));
  return programa ?? null;
}

export function resumenDeSku(sku: typeof skus.$inferSelect) {
  return {
    codigo: sku.codigo,
    nombre: sku.nombre,
    precio_lista_usd: sku.precioListaUsd,
    comision_porcentaje: sku.comisionPorcentaje,
    cuenta_como_cupo: sku.cuentaComoCupo,
    predeterminado: sku.predeterminado,
    activo: sku.activo,
  };
}

export async function huellaDeSku(db: Db, id: string, bloquear?: true): Promise<string | null> {
  const fila = await leerSkuParaAccion(db, id, bloquear === true);
  if (!fila) return null;
  return huellaDeEstado({ sku: fila.sku, cohorte: fila.codigoCohorte });
}

/** Crear no tiene SKU previo: la huella es el programa y los códigos que ya tiene, para ver un alta concurrente. */
export async function huellaDeProgramaParaCrearSku(db: Db, programId: string, bloquear?: true): Promise<string | null> {
  const consulta = db.select({ id: programs.id }).from(programs).where(eq(programs.id, programId));
  const [programa] = bloquear ? await consulta.for("update") : await consulta;
  if (!programa) return null;
  const existentes = await db.select({ codigo: skus.codigo }).from(skus).where(eq(skus.programId, programId));
  return huellaDeEstado(existentes.map((fila) => fila.codigo).sort());
}

/** Cuántas líneas vigentes de deals vigentes llevan el SKU: lo que desactivarlo no deshace (las líneas lo conservan). */
export async function contarLineasVigentesDeSku(db: Db, skuId: string): Promise<number> {
  const [fila] = await db.select({ n: sql<number>`count(*)::int` }).from(dealLineas)
    .innerJoin(deals, eq(deals.id, dealLineas.dealId))
    .where(and(eq(dealLineas.skuId, skuId), vigente(dealLineas), vigente(deals)));
  return Number(fila?.n ?? 0);
}
