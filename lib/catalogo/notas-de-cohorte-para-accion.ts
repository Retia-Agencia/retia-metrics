import { eq } from "drizzle-orm";
import { cohorts } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { huellaDeEstado } from "@/lib/mcp/acciones/huella";

/**
 * Lecturas de las notas de una cohorte para las acciones del MCP (ticket 532): el estado que se muestra antes de confirmar y la huella que detecta un
 * cambio entre la vista previa y el sí. Vive aquí y no en `lib/mcp/` porque el guardián del MCP prohíbe el SQL fuera de
 * token, sesión, bitácora y vistas previas.
 */

export async function leerNotasDeCohorteParaAccion(db: Db, id: string, bloquear = false) {
  const consulta = db.select({ id: cohorts.id, programId: cohorts.programId, codigo: cohorts.codigo, notas: cohorts.notas })
    .from(cohorts).where(eq(cohorts.id, id));
  const [fila] = bloquear ? await consulta.for("update") : await consulta;
  return fila ?? null;
}

export async function huellaDeNotasDeCohorte(db: Db, id: string, bloquear?: true): Promise<string | null> {
  const fila = await leerNotasDeCohorteParaAccion(db, id, bloquear === true);
  return fila ? huellaDeEstado(fila) : null;
}
