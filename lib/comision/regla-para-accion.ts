import { asc, eq } from "drizzle-orm";
import { reglasComision } from "@/lib/db/schema";
import { huellaDeEstado } from "@/lib/db/huella";
import type { Db } from "@/lib/db/tipos";

/** Las reglas de comisión del programa tal como están: si alguien cambia una entre la vista previa y el sí, la huella cambia. */
export async function huellaDeReglasDeComision(db: Db, programId: string, bloquear?: true): Promise<string> {
  const consulta = db.select().from(reglasComision).where(eq(reglasComision.programId, programId)).orderBy(asc(reglasComision.id));
  return huellaDeEstado(bloquear ? await consulta.for("update") : await consulta);
}
