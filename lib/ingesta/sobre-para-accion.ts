import { eq } from "drizzle-orm";
import { sobresCrudos, sources } from "@/lib/db/schema";
import { huellaDeEstado } from "@/lib/db/huella";
import type { Db } from "@/lib/db/tipos";

/**
 * El sobre que una acción del MCP reprocesa, sin su cuerpo: trae los datos de la persona tal como llegaron y nadie los
 * necesita para decidir.
 */
export async function leerSobreParaAccion(db: Db, id: string, bloquear = false) {
  const consulta = db
    .select({
      id: sobresCrudos.id,
      programId: sobresCrudos.programId,
      origen: sobresCrudos.origen,
      sourceId: sobresCrudos.sourceId,
      error: sobresCrudos.error,
      recibidoEn: sobresCrudos.recibidoEn,
      reprocesadoEn: sobresCrudos.reprocesadoEn,
      fuente: sources.nombre,
    })
    .from(sobresCrudos)
    .leftJoin(sources, eq(sources.id, sobresCrudos.sourceId))
    .where(eq(sobresCrudos.id, id));
  const [sobre] = bloquear ? await consulta.for("update", { of: sobresCrudos }) : await consulta;
  return sobre ?? null;
}

export async function huellaDeSobre(db: Db, id: string, bloquear?: true): Promise<string | null> {
  const sobre = await leerSobreParaAccion(db, id, bloquear === true);
  return sobre ? huellaDeEstado(sobre) : null;
}
