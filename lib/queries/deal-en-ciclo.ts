import { and, eq, inArray, or } from "drizzle-orm";
import { dealLineas, deals, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { vigente } from "@/lib/queries/vigente";

/**
 * La ÚNICA respuesta a "¿este deal pertenece a este ciclo?" (ADR 0147): su cohorte derivada es esa, o
 * tiene una línea vigente de un SKU de ese ciclo. Un deal con Virtual C3 y Uno a uno C4 está en las dos.
 * La usan el filtro de cohorte del tablero y todas las cifras del Hub filtradas por cohorte; con
 * "Todas" no se filtra y cada deal cuenta una vez. El ciclo es de un solo programa, así que no cruza
 * la frontera de programa.
 *
 * `soloCupo` responde otra pregunta, "¿ocupa un cupo de este ciclo?" (Cupos, Llevamos y Faltan): solo
 * cuentan las líneas de SKUs que cuentan como cupo, porque un adicional de C4 no ocupa un cupo de C4.
 */
export function dealEnCiclo(db: Db, cohorteId: string, opciones: { soloCupo?: boolean } = {}) {
  const conLinea = db.select({ dealId: dealLineas.dealId })
    .from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(
      vigente(dealLineas),
      eq(skus.cohortId, cohorteId),
      opciones.soloCupo ? eq(skus.cuentaComoCupo, true) : undefined,
    ));
  return or(eq(deals.cohortId, cohorteId), inArray(deals.id, conLinea))!;
}
