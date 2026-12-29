import { piezaRedes, piezas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";

/** Una pieza puesta directo en la base con sus redes, como la deja `crearPieza`. */
export async function piezaEnRedes(db: Db, valores: typeof piezas.$inferInsert, redes: readonly string[] = ["instagram"]) {
  const [pieza] = await db.insert(piezas).values(valores).returning();
  if (!pieza.permanente) await db.insert(piezaRedes).values(redes.map((red) => ({ piezaId: pieza.id, red })));
  return pieza;
}
