import { and, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { devoluciones, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { incluyendoAnulados } from "@/lib/queries/vigente";

/** Una devolución tal como la pinta la ficha (ticket 242): vigente o anulada, con quién la registró y quién la anuló. */
export interface FichaDeDevolucion {
  id: string;
  lineaId: string;
  fecha: string;
  monto: string;
  moneda: string;
  /** Los pesos que dice el comprobante si se devolvió en COP; nunca se suman al USD (ADR 0161). */
  montoCop: string | null;
  motivo: string;
  /** Los dos ausentes para quien no abre archivos (`abreArchivosDelLead`): no es «sin comprobante». */
  comprobanteUrl?: string | null;
  comprobanteArchivoId?: string | null;
  registradoPorNombre: string | null;
  anuladoEn: Date | null;
  motivoAnulacion: string | null;
  anuladoPorNombre: string | null;
}

/**
 * Las devoluciones de UN deal, anuladas incluidas (se ven tachadas, ADR 0026), en UNA lectura: los nombres de quien
 * registró y quien anuló salen del mismo `select` por join. Es una lista para pintar; lo que se resta de lo abonado lo
 * calcula `saldosDeDeals`, esta lectura no suma plata.
 */
export async function devolucionesDeLaFicha(db: Db, dealId: string): Promise<FichaDeDevolucion[]> {
  const registrador = alias(users, "registrador");
  const anulador = alias(users, "anulador");
  const filas = await db
    .select({
      id: devoluciones.id,
      lineaId: devoluciones.lineaId,
      fecha: devoluciones.fecha,
      monto: devoluciones.monto,
      moneda: devoluciones.moneda,
      montoCop: devoluciones.montoCop,
      motivo: devoluciones.motivo,
      comprobanteUrl: devoluciones.comprobanteUrl,
      comprobanteArchivoId: devoluciones.comprobanteArchivoId,
      registradoPorNombre: sql<string | null>`coalesce(${registrador.nombre}, ${registrador.email})`,
      anuladoEn: devoluciones.anuladoEn,
      motivoAnulacion: devoluciones.motivoAnulacion,
      anuladoPorNombre: sql<string | null>`coalesce(${anulador.nombre}, ${anulador.email})`,
    })
    .from(devoluciones)
    .leftJoin(registrador, eq(registrador.id, devoluciones.registradoPorUserId))
    .leftJoin(anulador, eq(anulador.id, devoluciones.anuladoPor))
    .where(and(eq(devoluciones.dealId, dealId), incluyendoAnulados(devoluciones)))
    .orderBy(desc(devoluciones.fecha), desc(devoluciones.createdAt), desc(devoluciones.id));
  return filas;
}

/** El deal al que pertenece una devolución (anulada o no), para decidir el alcance de la sesión antes de anularla; `null` si no existe. */
export async function dealIdDeLaDevolucion(db: Db, devolucionId: string): Promise<string | null> {
  const [fila] = await db.select({ dealId: devoluciones.dealId }).from(devoluciones)
    .where(and(eq(devoluciones.id, devolucionId), incluyendoAnulados(devoluciones)));
  return fila?.dealId ?? null;
}
