import type { changeLog } from "@/lib/db/schema";
import { IDENTIDAD_DE_ALTA, type TablaDeshacible } from "./registro";

/** La bitácora guarda una fila por campo: un evento es el grupo de filas que una persona escribió de una vez en un registro. */
export type FilaCambio = typeof changeLog.$inferSelect;

const compararTexto = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

export function idDelGrupo(filas: readonly Pick<FilaCambio, "id">[]): string {
  const id = filas.map((fila) => fila.id).sort(compararTexto)[0];
  if (!id) throw new Error("Un grupo de cambios no puede estar vacío.");
  return id;
}

function claveDeGrupo(fila: Pick<FilaCambio, "tabla" | "registroId" | "detectadoEn" | "userId">): string {
  return [fila.tabla, fila.registroId ?? "", fila.detectadoEn.toISOString(), fila.userId ?? ""].join("\u0000");
}

export function agrupar(filas: readonly FilaCambio[]): FilaCambio[][] {
  const grupos = new Map<string, FilaCambio[]>();
  for (const fila of filas) {
    const clave = claveDeGrupo(fila);
    const grupo = grupos.get(clave) ?? [];
    grupo.push(fila);
    grupos.set(clave, grupo);
  }
  return [...grupos.values()].map((grupo) => grupo.sort((a, b) => compararTexto(a.id, b.id)));
}

/**
 * ¿Este grupo es el alta del registro? Lo dice su identidad, no que todo estuviera vacío antes: un alta puede traer en la
 * misma transacción una fila con valor anterior (el sobrepago confirmado), y llenar un campo vacío de un registro que creó
 * el sistema es una edición.
 */
export function esAlta(filas: readonly Pick<FilaCambio, "tabla" | "campo" | "valorAnterior">[]): boolean {
  return filas.some((fila) => fila.tabla in IDENTIDAD_DE_ALTA
    && fila.campo === IDENTIDAD_DE_ALTA[fila.tabla as TablaDeshacible] && fila.valorAnterior === null);
}
