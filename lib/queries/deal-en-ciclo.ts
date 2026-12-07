import { and, eq, inArray, or, sql, type SQLWrapper } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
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
 * cuentan las líneas de SKUs que cuentan como cupo, porque un SKU que no cuenta como cupo (un 1:1 de C4) no ocupa un cupo de C4.
 */
function idsDeDealsConLineaEnCiclos(db: Db, cohorteIds: readonly string[], soloCupo = false) {
  return db.select({ dealId: dealLineas.dealId })
    .from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(
      vigente(dealLineas),
      inArray(skus.cohortId, [...cohorteIds]),
      soloCupo ? eq(skus.cuentaComoCupo, true) : undefined,
    ));
}

export function dealEnCiclo(db: Db, cohorteId: string, opciones: { soloCupo?: boolean } = {}) {
  const conLinea = idsDeDealsConLineaEnCiclos(db, [cohorteId], opciones.soloCupo);
  return or(eq(deals.cohortId, cohorteId), inArray(deals.id, conLinea))!;
}

/** La pertenencia ADR 0147 aplicada a una columna de deal de una tabla o vista cualquiera. */
export function dealIdEnCiclos(
  db: Db,
  cohorteIds: readonly string[],
  dealId: SQLWrapper | PgColumn,
) {
  const id = sql`${dealId}`;
  const porCohorteDerivada = db.select({ dealId: deals.id }).from(deals)
    .where(and(inArray(deals.cohortId, [...cohorteIds]), vigente(deals)));
  return or(
    inArray(id, porCohorteDerivada),
    inArray(id, idsDeDealsConLineaEnCiclos(db, cohorteIds)),
  );
}
