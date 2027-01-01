import { and, eq, isNotNull } from "drizzle-orm";
import { sobresCrudos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";

/**
 * La CAJA NEGRA de los webhooks (ADR 0058, migraciones 0034 y 0039): apenas la firma
 * cuadra, el cuerpo crudo se guarda con `error: null`; si algo despues no se puede
 * procesar, esa MISMA fila se actualiza con el error y la ruta responde 200. La usan las
 * rutas que reciben webhooks: formularios (una fuente), Calendly y pagos (estos dos del
 * programa, sin fuente).
 *
 * Los avisos de Fluxi (591) entran por `guardarAviso`: no son de un programa, y lo que no quedo guardado no se aplica.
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

/** Lo que se lee de un aviso para guardarlo una sola vez. */
export interface AvisoLeido {
  /** `null` si no trae un id que sirva: se guarda igual, sin poder reconocer un repetido. */
  eventoId: string | null;
  prueba: boolean;
  /** La conversacion cuyo resumen trae el aviso y falta dejar en un deal (592). */
  resumenPendienteDe?: string | null;
  /** Por que el cuerpo no es un aviso completo; `null` si lo es. */
  error: string | null;
}

/**
 * Guarda un aviso sin programa. El repetido lo decide el indice unico, no una
 * lectura previa: dos entregas simultaneas dejan un sobre. `null` SOLO si no se pudo guardar; un repetido devuelve el
 * sobre que ya estaba.
 */
export async function guardarAviso(
  db: Db,
  origen: "fluxi",
  cuerpo: string,
  { eventoId, prueba, resumenPendienteDe, error }: AvisoLeido,
): Promise<{ sobreId: string | null; repetido: boolean } | null> {
  try {
    const [nuevo] = await db
      .insert(sobresCrudos)
      .values({ origen, programId: null, sourceId: null, cuerpo, eventoId, prueba, resumenPendienteDe, error })
      .onConflictDoNothing({ target: [sobresCrudos.origen, sobresCrudos.eventoId], where: isNotNull(sobresCrudos.eventoId) })
      .returning();
    if (nuevo) return { sobreId: nuevo.id, repetido: false };
    const [previo] = await db
      .select({ id: sobresCrudos.id })
      .from(sobresCrudos)
      .where(and(eq(sobresCrudos.origen, origen), eq(sobresCrudos.eventoId, eventoId!)));
    return { sobreId: previo?.id ?? null, repetido: true };
  } catch (e) {
    console.error(`[webhook] no se pudo guardar el aviso (${origen})`, e);
    return null;
  }
}

/**
 * Deja en el sobre como termino su aviso. Con error suelta el reclamo del reproceso: se puede volver a intentar cuando se
 * corrija la causa. No lanza: `false` si no quedo escrito.
 */
export async function anotarResultadoDeAviso(db: Db, sobreId: string | null, error: string | null): Promise<boolean> {
  if (sobreId === null) return false;
  try {
    await db.update(sobresCrudos)
      .set(error === null ? { error } : { error, reprocesadoEn: null })
      .where(eq(sobresCrudos.id, sobreId));
    return true;
  } catch (e) {
    console.error("[webhook] no se pudo anotar el resultado del aviso", e);
    return false;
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
