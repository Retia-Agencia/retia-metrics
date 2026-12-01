import { and, asc, eq } from "drizzle-orm";
import { cohorts, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { estadoDeCohorteSql } from "@/lib/cohortes/estado";

/** El nombre del SKU, en UN solo lugar: `skus.slug` y `skus.nombre` (459, ADR 0139). */
export const nombreDelSku = { slug: skus.slug, nombre: skus.nombre } as const;

/** Catálogo de SKU y ciclo del programa, incluso cuando todavía no tiene ventas. */
export function opcionesDeSkuYCiclo(db: Db, programId: string, hoy: string) {
  return db.select({
    id: skus.id,
    codigo: skus.codigo,
    cicloId: cohorts.id,
    cicloCodigo: cohorts.codigo,
    estado: estadoDeCohorteSql(hoy),
    slug: nombreDelSku.slug,
    nombre: nombreDelSku.nombre,
  })
    .from(cohorts)
    .leftJoin(skus, and(eq(skus.cohortId, cohorts.id), eq(skus.programId, cohorts.programId)))
    .where(eq(cohorts.programId, programId))
    .orderBy(asc(skus.codigo));
}
