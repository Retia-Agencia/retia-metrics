import { and, eq, sql } from "drizzle-orm";
import { programs, recursos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { huellaDeEstado } from "@/lib/db/huella";

/**
 * Lecturas de recursos del programa para las acciones del MCP (ticket 532): el estado que se muestra antes de confirmar y la huella que detecta un
 * cambio entre la vista previa y el sí. Vive aquí y no en `lib/mcp/` porque el guardián del MCP prohíbe el SQL fuera de
 * token, sesión, bitácora y vistas previas.
 */

/**
 * El recurso ACTIVO y vigente del programa con ese título (sin importar mayúsculas): el índice único `recursos_vigente_idx`
 * garantiza que es uno solo. Ninguna lectura del MCP lista ids de recursos, así que se pide por el título que la pantalla muestra.
 */
export async function leerRecursoPorTituloParaAccion(db: Db, programId: string, titulo: string, bloquear = false) {
  const consulta = db.select().from(recursos).where(and(
    eq(recursos.programId, programId),
    eq(recursos.vigente, true),
    eq(recursos.activo, true),
    sql`lower(${recursos.titulo}) = lower(${titulo.trim()})`,
  ));
  const [fila] = bloquear ? await consulta.for("update") : await consulta;
  return fila ?? null;
}

/** Como lo lee la pantalla de recursos: el título, el enlace y si es la versión vigente. */
export function resumenDeRecurso(fila: { titulo: string; url: string; vigente: boolean; activo: boolean }) {
  return { titulo: fila.titulo, url: fila.url, vigente: fila.vigente, activo: fila.activo };
}

export async function huellaDeRecurso(db: Db, programId: string, titulo: string, bloquear?: true): Promise<string | null> {
  const fila = await leerRecursoPorTituloParaAccion(db, programId, titulo, bloquear === true);
  if (!fila) return null;
  // Con la fila también las versiones que la encadenan: reemplazar o borrar dependen de ellas.
  const consulta = db.select({ id: recursos.id, reemplazaA: recursos.reemplazaA }).from(recursos).where(eq(recursos.reemplazaA, fila.id));
  const encadenadas = bloquear ? await consulta.for("update") : await consulta;
  return huellaDeEstado({ fila, encadenadas: encadenadas.sort((a, b) => a.id.localeCompare(b.id)) });
}

/** Crear no tiene recurso previo: la huella es el programa y los títulos vigentes que ya tiene, para ver un alta concurrente. */
export async function huellaDeProgramaParaCrearRecurso(db: Db, programId: string, bloquear?: true): Promise<string | null> {
  const consulta = db.select({ id: programs.id }).from(programs).where(eq(programs.id, programId));
  const [programa] = bloquear ? await consulta.for("no key update") : await consulta;
  if (!programa) return null;
  const existentes = await db.select({ titulo: recursos.titulo }).from(recursos)
    .where(and(eq(recursos.programId, programId), eq(recursos.vigente, true), eq(recursos.activo, true)));
  return huellaDeEstado(existentes.map((fila) => fila.titulo).sort());
}

/** Los títulos de los recursos activos y vigentes del programa: lo que el error de «no existe» ofrece para corregir el título. */
export async function titulosDeRecursosActivos(db: Db, programId: string): Promise<string[]> {
  const filas = await db.select({ titulo: recursos.titulo }).from(recursos)
    .where(and(eq(recursos.programId, programId), eq(recursos.vigente, true), eq(recursos.activo, true)));
  return filas.map((fila) => fila.titulo).sort();
}
