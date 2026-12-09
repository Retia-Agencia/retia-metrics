import { eq } from "drizzle-orm";
import { sources } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { MapeoColumnas } from "@/lib/ingesta/mapeo-de-columnas";
import type { FuenteParaProcesar } from "@/lib/ingesta/procesar-sobre";
import { esProveedorRegistrado } from "@/lib/ingesta/proveedores";
import type { DuenoResuelto } from "@/lib/ingesta/recepcion";

/**
 * El dueno de un envio de formulario: la FUENTE del id de la URL (ADR 0055). El programa sale de la fuente, nunca del
 * payload. Se busca por id SIN exigir tipo ni activo para distinguir "el id no existe" (entrega huerfana) de "existe pero
 * no es una webhook activa" (entrega con su fuente y programa, aunque el 404 hacia afuera sea el mismo).
 */
export async function resolverFuenteDeFormulario(db: Db, id: string): Promise<DuenoResuelto<FuenteParaProcesar>> {
  const [fila] = await db
    .select({
      id: sources.id,
      programId: sources.programId,
      tipo: sources.tipo,
      activo: sources.activo,
      proveedor: sources.proveedor,
      secreto: sources.secretoWebhook,
      tzFechas: sources.tzFechas,
      mapeoColumnas: sources.mapeoColumnas,
    })
    .from(sources)
    .where(eq(sources.id, id))
    .limit(1);

  if (!fila || fila.tipo !== "webhook" || !fila.activo || !esProveedorRegistrado(fila.proveedor)) {
    console.warn(`[webhook] id no es una fuente webhook activa: ${id}`);
    return { encontrado: false, programId: fila?.programId ?? null, sourceId: fila?.id ?? null };
  }
  // Una fuente webhook activa sin secreto no deberia existir; si pasara, el molde responde 401.
  if (!fila.secreto) console.error(`[webhook] fuente ${id} activa sin secreto`);

  return {
    encontrado: true,
    programId: fila.programId,
    sourceId: fila.id,
    dueno: { canal: "formulario", sourceId: fila.id, programId: fila.programId },
    secreto: fila.secreto,
    contexto: {
      id: fila.id,
      programId: fila.programId,
      proveedor: fila.proveedor,
      tzFechas: fila.tzFechas,
      mapeoColumnas: fila.mapeoColumnas as MapeoColumnas | null,
    },
  };
}
