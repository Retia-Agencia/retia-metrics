import { z } from "zod";
import { alcanceLimitadoDe } from "@/lib/auth/campos-de-sesion";
import { administraGlobal, type Rol } from "@/lib/auth/roles";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import type { FilaCatalogo, ResultadoBorrado } from "./molde";
import { catalogoPorSlug, type EntradaCatalogo } from "./registro";

/**
 * Las operaciones de los valores de un catalogo (ticket 013, ADR 0012) SIN la sesion: reciben quien las hace (`userId`)
 * y desde donde las pidio (`origen`). La pantalla de catalogos llega por `operaciones.ts` (que pregunta antes la sesion
 * con `requireRole`); el MCP, que no tiene cookies, llega por aqui y pregunta antes `exigirAdministracionGlobal`.
 * Una sola escritura, dos puertas: validacion, molde y rastro en `change_log` viven en el molde.
 */

/** id de una fila de catalogo: uuid o error de validacion (400). */
const esquemaId = z
  .string()
  .uuid("El identificador no es válido.");

/** La definicion de un catalogo por su slug, o 400 si no existe. */
export function definicionDeCatalogo(slug: string) {
  const def = catalogoPorSlug(slug);
  if (!def) throw new ErrorDeApp("Catálogo desconocido.", 400);
  return def;
}

/** Valida el id como uuid; un id invalido sale como ErrorDeApp 400, nunca como 500 del driver. */
function idValido(id: string): string {
  const parsed = esquemaId.safeParse(id);
  if (!parsed.success) {
    throw new ErrorDeApp(parsed.error.issues[0]?.message ?? "Identificador inválido.", 400);
  }
  return parsed.data;
}

/**
 * Quien administra la configuracion global, con su alcance leido de la base: la misma pregunta de
 * `requireAdministracionGlobal` (la sesion trae el alcance en el token; aqui se lee).
 */
export async function exigirAdministracionGlobal(db: Db, actor: { id: string; rol: Rol }): Promise<void> {
  const alcanceLimitado = await alcanceLimitadoDe(actor.rol, actor.id, db);
  if (!administraGlobal({ rol: actor.rol, alcanceLimitado })) {
    throw new ErrorDeApp("No tienes permiso para administrar la configuración global.", 403);
  }
}

export async function crearItemComo(
  db: Db,
  userId: string,
  slug: string,
  input: EntradaCatalogo,
  origen: OrigenOperativo = "app",
): Promise<FilaCatalogo> {
  const def = definicionDeCatalogo(slug);
  return normalizando(() => def.fabrica(db).crear(userId, input, origen));
}

export async function renombrarItemComo(
  db: Db,
  userId: string,
  slug: string,
  id: string,
  input: EntradaCatalogo,
  origen: OrigenOperativo = "app",
): Promise<FilaCatalogo> {
  const def = definicionDeCatalogo(slug);
  const idComprobado = idValido(id);
  const catalogo = def.fabrica(db);
  const actual = (await catalogo.listar()).find((fila) => fila.id === idComprobado);
  if (!actual) throw new ErrorDeApp("No existe ese elemento del catálogo.", 404);
  return normalizando(() => catalogo.editar(userId, idComprobado, { ...actual, ...input }, origen));
}

/** Edita un booleano declarado por el registro y conserva los demas campos de la fila. */
export async function editarBooleanoItemComo(
  db: Db,
  userId: string,
  slug: string,
  id: string,
  campo: string,
  valor: boolean,
  origen: OrigenOperativo = "app",
): Promise<FilaCatalogo> {
  const def = definicionDeCatalogo(slug);
  if (!def.camposBooleanos.some((definicion) => definicion.campo === campo)) {
    throw new ErrorDeApp("Campo de catálogo desconocido.", 400);
  }
  const idComprobado = idValido(id);
  const catalogo = def.fabrica(db);
  const actual = (await catalogo.listar()).find((fila) => fila.id === idComprobado);
  if (!actual) throw new ErrorDeApp("No existe ese elemento del catálogo.", 404);
  if (typeof actual.nombre !== "string") throw new ErrorDeApp("El elemento del catálogo no tiene nombre.", 500);
  const entrada: EntradaCatalogo = { ...actual, nombre: actual.nombre, [campo]: valor };
  return normalizando(() => catalogo.editar(userId, idComprobado, entrada, origen));
}

export async function desactivarItemComo(
  db: Db,
  userId: string,
  slug: string,
  id: string,
  origen: OrigenOperativo = "app",
): Promise<FilaCatalogo> {
  const def = definicionDeCatalogo(slug);
  return normalizando(() => def.fabrica(db).desactivar(userId, idValido(id), origen));
}

export async function reactivarItemComo(
  db: Db,
  userId: string,
  slug: string,
  id: string,
  origen: OrigenOperativo = "app",
): Promise<FilaCatalogo> {
  const def = definicionDeCatalogo(slug);
  return normalizando(() => def.fabrica(db).reactivar(userId, idValido(id), origen));
}

/** Cuántos registros usan el valor (activos o anulados), sin tocarlo: lo que la vista previa de desactivar dice. */
export async function contarReferenciasDeItem(db: Db, slug: string, id: string): Promise<number> {
  const def = definicionDeCatalogo(slug);
  return normalizando(() => def.fabrica(db).contarReferencias(idValido(id)));
}

/** Borra SOLO si nadie lo uso (ADR 0026 punto 6): el molde cuenta las referencias y responde `borrado` o el conteo. */
export async function borrarItemSiNoSeUsoComo(
  db: Db,
  userId: string,
  slug: string,
  id: string,
  origen: OrigenOperativo = "app",
): Promise<ResultadoBorrado> {
  const def = definicionDeCatalogo(slug);
  return normalizando(() => def.fabrica(db).borrarSiNoSeUso(userId, idValido(id), origen));
}
