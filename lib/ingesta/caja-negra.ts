import { eq } from "drizzle-orm";
import { sobresCrudos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";

/**
 * La CAJA NEGRA de los webhooks (ADR 0058, migraciones 0034 y 0039): apenas la firma
 * cuadra, el cuerpo crudo se guarda con `error: null`; si algo despues no se puede
 * procesar, esa MISMA fila se actualiza con el error y la ruta responde 200. La usan las
 * rutas que reciben webhooks: formularios (una fuente), Calendly y pagos (estos dos del
 * programa, sin fuente).
 *
 * Guardar el sobre NUNCA tumba el procesamiento: si la escritura falla se loguea y se
 * sigue. Si ademas el procesamiento falla, la ruta responde 503 (`recepcion.ts`).
 */

/** De donde viene el sobre: formulario, Calendly o pago. */
export type DuenoDelSobre =
  | { canal: "formulario"; sourceId: string; programId: string }
  | { canal: "calendly"; programId: string }
  | { canal: "pago"; programId: string };

function valores(dueno: DuenoDelSobre, cuerpo: string, error: string | null) {
  return {
    origen: dueno.canal,
    sourceId: dueno.canal === "formulario" ? dueno.sourceId : null,
    programId: dueno.programId,
    cuerpo,
    error,
  };
}

/** Guarda el cuerpo crudo con firma buena. Devuelve el id, o `null` si no se pudo escribir. */
export async function guardarSobre(db: Db, dueno: DuenoDelSobre, cuerpo: string): Promise<string | null> {
  try {
    const [fila] = await db.insert(sobresCrudos).values(valores(dueno, cuerpo, null)).returning();
    return fila?.id ?? null;
  } catch (e) {
    console.error(`[webhook] no se pudo registrar el sobre crudo (${dueno.canal}, programa ${dueno.programId})`, e);
    return null;
  }
}

/**
 * Marca el sobre de ESTA entrega con el error. Si ya hay fila la ACTUALIZA; si el insert
 * inicial habia fallado (`sobreId` nulo), intenta un insert de respaldo. No lanza: devuelve
 * `false` si el error no quedo escrito, porque entonces nadie del equipo puede enterarse.
 */
export async function marcarSobreConError(
  db: Db,
  sobreId: string | null,
  dueno: DuenoDelSobre,
  cuerpo: string,
  error: string,
): Promise<boolean> {
  try {
    if (sobreId !== null) {
      await db.update(sobresCrudos).set({ error }).where(eq(sobresCrudos.id, sobreId));
    } else {
      await db.insert(sobresCrudos).values(valores(dueno, cuerpo, error));
    }
    return true;
  } catch (e) {
    console.error(`[webhook] no se pudo marcar el sobre crudo (${dueno.canal}, programa ${dueno.programId})`, e);
    return false;
  }
}
