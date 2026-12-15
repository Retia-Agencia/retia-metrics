import { and, desc, eq } from "drizzle-orm";
import { leadAnexos, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { vigente } from "@/lib/queries/vigente";

export interface AnexoDelLead {
  id: string;
  /** Una nota lleva `nota`; un archivo lleva `archivoId` y `nombreArchivo`. */
  nota: string | null;
  archivoId: string | null;
  nombreArchivo: string | null;
  autor: string;
  creadoEn: Date;
}

/**
 * Las notas y los archivos vigentes de una persona, del más nuevo al más viejo: lo que la ficha del
 * lead, la del deal y el MCP muestran. Una sola consulta; quien lo ve lo decide la pantalla que lo
 * pide (la ficha), y quien escribe, `lib/leads/anexos.ts`. El autor es su nombre o, sin él, su correo.
 */
export async function anexosDelLead(db: Db, leadId: string): Promise<AnexoDelLead[]> {
  const filas = await db
    .select({
      id: leadAnexos.id,
      nota: leadAnexos.nota,
      archivoId: leadAnexos.archivoId,
      nombreArchivo: leadAnexos.nombreArchivo,
      autorNombre: users.nombre,
      autorEmail: users.email,
      creadoEn: leadAnexos.createdAt,
    })
    .from(leadAnexos)
    .innerJoin(users, eq(users.id, leadAnexos.creadoPor))
    .where(and(eq(leadAnexos.leadId, leadId), vigente(leadAnexos)))
    .orderBy(desc(leadAnexos.createdAt), desc(leadAnexos.id));
  return filas.map(({ autorNombre, autorEmail, ...resto }) => ({ ...resto, autor: autorNombre ?? autorEmail }));
}
