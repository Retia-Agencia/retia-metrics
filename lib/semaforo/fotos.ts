import { and, desc, eq } from "drizzle-orm";
import { fotosPauta } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { horaEnBogota, isoEnBogota } from "@/lib/format";

/** El instante de la ultima foto de pauta, de un programa o de todos. */
export async function ultimaFotoDePauta(db: Db, programId?: string): Promise<Date | null> {
  const [fila] = await db.select({ tomadaEn: fotosPauta.tomadaEn })
    .from(fotosPauta)
    .where(programId ? eq(fotosPauta.programId, programId) : undefined)
    .orderBy(desc(fotosPauta.tomadaEn))
    .limit(1);
  return fila?.tomadaEn ?? null;
}

/** El semaforo solo lee fotos de hoy: la del programa tambien, para no citar una hora de otro dia. */
export async function avisoDeFotoDelPrograma(db: Db, programId: string, hoy: string): Promise<string> {
  const [fila] = await db.select({ tomadaEn: fotosPauta.tomadaEn })
    .from(fotosPauta)
    .where(and(eq(fotosPauta.programId, programId), eq(fotosPauta.fecha, hoy)))
    .orderBy(desc(fotosPauta.tomadaEn))
    .limit(1);
  return fila
    ? `No se pudo leer Meta para este programa; cifras de su última foto (${horaEnBogota(isoEnBogota(fila.tomadaEn))}).`
    : "No se pudo leer Meta para este programa; sin foto de hoy.";
}
