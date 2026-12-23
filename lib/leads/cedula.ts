/**
 * La cédula del lead (ticket 517): documento de identidad de la persona dentro de UN programa
 * (cédula, CE o pasaporte), un solo campo de texto sin tipo. No es única ni llave de nada: el
 * dedup sigue siendo el correo (#dedup-obligatorio-por-correo). Módulo puro: lo importan la
 * escritura (`fijar-cedula.ts`) y el buscador (`lib/queries/busqueda-de-leads.ts`).
 */

export const LARGO_MAXIMO_DE_CEDULA = 20;

/**
 * UNA sola normalización, la usan la escritura y el buscador (`leadsQueCasan`): sin espacios,
 * puntos ni guiones, y letras en mayúscula (un pasaporte las lleva). Así "1.020.304.050" y
 * "1020304050" son la misma cédula, y quien busca con puntos encuentra lo guardado sin ellos.
 */
export function normalizarCedula(texto: string): string {
  return texto.replace(/[\s.\-]/g, "").toUpperCase();
}

/** Falta la cédula solo donde el programa la exige. */
export function faltaCedula({ cedula, exigeCedula }: { cedula: string | null; exigeCedula: boolean }): boolean {
  return exigeCedula && !cedula?.trim();
}
