import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { huellaDeEstado } from "@/lib/mcp/acciones/huella";
import type { FilaCatalogo } from "./molde";
import { definicionDeCatalogo } from "./valores-de-catalogo";

/**
 * Lecturas de valores de catálogo para las acciones del MCP (ticket 532): el estado que se muestra antes de confirmar y la huella que detecta un
 * cambio entre la vista previa y el sí. Vive aquí y no en `lib/mcp/` porque el guardián del MCP prohíbe el SQL fuera de
 * token, sesión, bitácora y vistas previas.
 */

/** Una fila de un catálogo por id (activa o no), o null. Con `bloquear` queda tomada hasta el final de la transacción. */
export async function leerValorDeCatalogoParaAccion(db: Db, slug: string, id: string, bloquear = false) {
  const fila = await definicionDeCatalogo(slug).fabrica(db).leer(id, bloquear ? { bloquear: true } : undefined);
  return fila ?? null;
}

/** Como lo lee la pantalla de catálogos: el nombre, si está activo y cada propiedad con su etiqueta en español. */
export function resumenDeValorDeCatalogo(slug: string, fila: FilaCatalogo): Record<string, unknown> {
  const def = definicionDeCatalogo(slug);
  const resumen: Record<string, unknown> = { nombre: fila.nombre, activo: fila.activo };
  for (const { campo, etiqueta } of def.camposBooleanos) resumen[etiqueta] = fila[campo] === true;
  for (const { campo, etiqueta, opciones } of def.camposOpciones) {
    resumen[etiqueta] = opciones.find((opcion) => opcion.valor === fila[campo])?.etiqueta ?? fila[campo] ?? null;
  }
  return resumen;
}

/** Las propiedades de un valor en una frase («activo, Cuenta como venta: sí»), para elegir entre homónimos sin leer JSON. */
function describirValor(slug: string, fila: FilaCatalogo): string {
  return Object.entries(resumenDeValorDeCatalogo(slug, fila))
    .filter(([propiedad]) => propiedad !== "nombre")
    .map(([propiedad, valor]) => {
      if (propiedad === "activo") return valor === true ? "activo" : "inactivo";
      return `${propiedad}: ${valor === true ? "sí" : valor === false ? "no" : String(valor ?? "—")}`;
    })
    .join(", ");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * El valor del catálogo que la persona nombra: por su id o por su nombre (sin importar mayúsculas). Ninguna lectura del MCP
 * lista ids de catálogos, así que se pide por lo que la pantalla muestra. Un mismo nombre puede vivir en dos listas (motivos),
 * y entonces el error dice cuáles son con su id para elegir.
 */
export async function resolverValorDeCatalogoParaAccion(db: Db, slug: string, valor: string, bloquear = false) {
  const filas = await definicionDeCatalogo(slug).fabrica(db).listar();
  const texto = valor.trim();
  const porId = UUID.test(texto) ? filas.filter((fila) => fila.id === texto.toLowerCase()) : [];
  const coinciden = porId.length ? porId : filas.filter((fila) => String(fila.nombre).trim().toLowerCase() === texto.toLowerCase());
  if (coinciden.length === 0) throw new ErrorDeApp("No existe ese valor en el catálogo.", 404);
  if (coinciden.length > 1) {
    const opciones = coinciden.map((fila) => `«${String(fila.nombre)}» (${describirValor(slug, fila)}), id ${fila.id}`).join("; ");
    throw new ErrorDeApp(`Hay más de un valor con ese nombre; repite la petición con el id del que quieres. Opciones: ${opciones}.`, 409);
  }
  return bloquear ? (await leerValorDeCatalogoParaAccion(db, slug, coinciden[0].id, true)) ?? coinciden[0] : coinciden[0];
}

/** La huella de un valor es su fila; sin valor (no existe o es ambiguo) no hay huella. */
export async function huellaDeValorDeCatalogo(db: Db, slug: string, valor: string, bloquear?: true): Promise<string | null> {
  try {
    return huellaDeEstado(await resolverValorDeCatalogoParaAccion(db, slug, valor, bloquear === true));
  } catch (error) {
    if (error instanceof ErrorDeApp) return null;
    throw error;
  }
}

/** Agregar no tiene valor previo: la huella es el catálogo entero (ids, nombres y estado), para ver un alta concurrente. */
export async function huellaDelCatalogo(db: Db, slug: string): Promise<string> {
  const filas = await definicionDeCatalogo(slug).fabrica(db).listar();
  return huellaDeEstado(filas.map((fila) => ({ id: fila.id, nombre: fila.nombre, activo: fila.activo })).sort((a, b) => a.id.localeCompare(b.id)));
}
