import { and, inArray, isNull } from "drizzle-orm";
import { hrefDeComprobante } from "@/lib/abonos/enlace-comprobante";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { abonos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { vigente } from "@/lib/queries/vigente";

/** Un abono tiene soporte si tiene archivo o un enlace que abre: uno que vence cuenta como faltante. */
export function abonoTieneComprobante(abono: { comprobanteUrl?: string | null; comprobanteArchivoId?: string | null }): boolean {
  return abono.comprobanteArchivoId != null || hrefDeComprobante(abono.comprobanteUrl) != null;
}

/** Una sola respuesta para ficha, Kanban e Inbox: deals con un abono vigente sin soporte. */
export async function dealsConAbonoSinComprobante(db: Db, dealIds: readonly string[]): Promise<Set<string>> {
  return new Set((await fechaDeAbonoSinComprobantePorDeal(db, dealIds)).keys());
}

/** Fecha del abono vigente sin comprobante más antiguo de cada deal. El tablero y Mi espacio la piden en la misma solicitud. */
export async function fechaDeAbonoSinComprobantePorDeal(
  db: Db,
  dealIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (dealIds.length === 0) return new Map();
  return unaVezPorSolicitud(db, claveDe("fechaDeAbonoSinComprobantePorDeal", dealIds), () => leerFechas(db, dealIds));
}

async function leerFechas(db: Db, dealIds: readonly string[]): Promise<Map<string, string>> {
  const filas = await db
    .select({
      dealId: abonos.dealId,
      fecha: abonos.fecha,
      comprobanteUrl: abonos.comprobanteUrl,
      comprobanteArchivoId: abonos.comprobanteArchivoId,
    })
    .from(abonos)
    .where(and(inArray(abonos.dealId, [...dealIds]), isNull(abonos.comprobanteArchivoId), vigente(abonos)));
  const fechas = new Map<string, string>();
  for (const fila of filas) {
    if (abonoTieneComprobante(fila)) continue;
    const previa = fechas.get(fila.dealId);
    if (!previa || fila.fecha < previa) fechas.set(fila.dealId, fila.fecha);
  }
  return fechas;
}
