import { and, eq, inArray } from "drizzle-orm";
import { db as dbDeLaApp } from "@/lib/db";
import { cohorts } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento } from "@/lib/db/por-solicitud";
import { columnasCohorteConEstado, estadoDeCohorteSql, type EstadoCohorte } from "@/lib/cohortes/estado";
import { hoyEnBogota } from "@/lib/format";

/**
 * Lecturas de cohortes que necesita el registro nativo (ticket 002) y el dashboard
 * (ticket 004). La base entra por inyeccion (por defecto la de la app) para poder
 * correr los tests sobre PGlite sin Neon, igual que `lib/queries/programas.ts`.
 */

/** Fila completa de una cohorte, tal como la devuelve la base. */
export type Cohorte = typeof cohorts.$inferSelect & { estado: EstadoCohorte };

/**
 * La cohorte activa de un programa, o `null` si no hay ninguna. Nunca revienta si
 * no existe: el registro (ticket 002) traduce el `null` a un 400 amable.
 *
 * Devuelve la fila COMPLETA, no una proyeccion, porque el dashboard (ticket 004) va
 * a necesitar su codigo y sus fechas de ventana. Es el caso de uno de
 * `cohortesActivasDeProgramas`: la misma consulta y la misma clave de memoria.
 */
export async function cohorteActiva(
  programId: string,
  db: Db = dbDeLaApp,
  // El dia que se mide: quien calcula para una fecha pasa la suya; sin ella, hoy en Bogota.
  hoy: string = hoyEnBogota(),
): Promise<Cohorte | null> {
  const [cohorte] = await cohortesActivasDeProgramas(db, [programId], hoy);
  return cohorte ?? null;
}

/**
 * La cohorte activa de varios programas en UNA lectura (438): el mismo predicado de estado, con `inArray` en vez
 * de un programa, y cada programa recordado con la clave de `cohorteActiva`. `cohorts_sin_solape_de_ventas`
 * (migracion 0122) deja a lo sumo una activa por programa y dia, asi que la primera fila de cada programa es la
 * que devolvia `limit(1)`. Devuelve una por programa, en orden; `null` donde no hay.
 */
export function cohortesActivasDeProgramas(db: Db, programIds: readonly string[], hoy: string): Promise<(Cohorte | null)[]> {
  return unaVezPorElemento(db, programIds, (programId) => claveDe("cohorteActiva", programId, hoy), async (faltantes) => {
    const filas = await db
      .select(columnasCohorteConEstado(hoy))
      .from(cohorts)
      .where(and(inArray(cohorts.programId, faltantes), eq(estadoDeCohorteSql(hoy), "activo")));
    const porPrograma = new Map<string, Cohorte>();
    for (const fila of filas) if (!porPrograma.has(fila.programId)) porPrograma.set(fila.programId, fila);
    return faltantes.map((programId) => porPrograma.get(programId) ?? null);
  });
}
