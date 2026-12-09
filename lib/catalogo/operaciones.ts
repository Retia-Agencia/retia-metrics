import { requireRole } from "@/lib/auth/guards";
import type { Db } from "@/lib/db/tipos";
import type { FilaCatalogo, ResultadoBorrado } from "./molde";
import type { EntradaCatalogo } from "./registro";
import {
  borrarItemSiNoSeUsoComo,
  crearItemComo,
  definicionDeCatalogo,
  desactivarItemComo,
  editarBooleanoItemComo,
  reactivarItemComo,
  renombrarItemComo,
} from "./valores-de-catalogo";

/**
 * Operaciones detras de la pantalla de catalogos (ticket 013, ADR 0012).
 *
 * Cada operacion:
 *  1. Pasa por `requireRole("gerente")` en el servidor (ADR 0003: el closer nunca
 *     entra, sin importar la ruta). La barrera es de servidor, no de UI. Lo que sigue a la
 *     sesion vive en `valores-de-catalogo.ts`, que tambien usa el MCP (sin cookies).
 *  2. Resuelve el catalogo por su slug contra el registro (slug desconocido = 400).
 *  3. Valida el `id` como uuid antes de tocar la base: un id que no es uuid es un
 *     error de validacion (400), no un 500 del driver de Postgres. Esto salda la
 *     deuda que dejo el ticket 011, sin tocar el molde.
 *  4. Delega en el molde, que valida la entrada con el esquema zod de la entidad y
 *     escribe `change_log` con el `userId` de quien hizo el cambio.
 *
 * La base se recibe por inyeccion (por defecto la de la app) para poder correr los
 * tests sobre PGlite sin Neon. El archivo NO lleva `"use server"`: es logica pura
 * que las server actions (`app/(app)/ajustes/catalogos/acciones.ts`) envuelven.
 */

/**
 * Lista los items de un catalogo (activos e inactivos).
 *
 * Un catalogo COMPARTIDO (hoy solo las plataformas de pago) lo lee tambien un closer;
 * el resto sigue siendo de administracion. La pregunta se le hace al registro, no se
 * escribe un rol a mano en la pantalla: asi el developer entra por `requireRole`
 * (ADR 0025) y agregar un catalogo compartido no toca este archivo.
 */
export async function listarItems(db: Db, slug: string): Promise<FilaCatalogo[]> {
  const def = definicionDeCatalogo(slug);
  if (def.compartidoConClosers) await requireRole("gerente", "closer");
  else await requireRole("gerente");
  return def.fabrica(db).listar();
}

/** Crea un item. Solo gerente. La entrada se valida con el esquema del catalogo. */
export async function crearItem(
  db: Db,
  slug: string,
  input: EntradaCatalogo,
): Promise<FilaCatalogo> {
  const session = await requireRole("gerente");
  return crearItemComo(db, session.user.id, slug, input);
}

/** Renombra un item. Solo gerente. Valida id (uuid) y entrada. */
export async function renombrarItem(
  db: Db,
  slug: string,
  id: string,
  input: EntradaCatalogo,
): Promise<FilaCatalogo> {
  const session = await requireRole("gerente");
  return renombrarItemComo(db, session.user.id, slug, id, input);
}

/** Edita un booleano declarado por el registro y conserva los demás campos de la fila. */
export async function editarBooleanoItem(
  db: Db,
  slug: string,
  id: string,
  campo: string,
  valor: boolean,
): Promise<FilaCatalogo> {
  const session = await requireRole("gerente");
  return editarBooleanoItemComo(db, session.user.id, slug, id, campo, valor);
}

/** Desactiva un item (no lo borra). Solo gerente. Valida id (uuid). */
export async function desactivarItem(db: Db, slug: string, id: string): Promise<FilaCatalogo> {
  const session = await requireRole("gerente");
  return desactivarItemComo(db, session.user.id, slug, id);
}

/** Reactiva un item desactivado. Solo gerente. Valida id (uuid). */
export async function reactivarItem(db: Db, slug: string, id: string): Promise<FilaCatalogo> {
  const session = await requireRole("gerente");
  return reactivarItemComo(db, session.user.id, slug, id);
}

/**
 * Borra un item SOLO si nadie lo uso (ADR 0026 punto 5). Solo gerente. Valida id (uuid).
 *
 * No decide nada por su cuenta: el molde cuenta las referencias declaradas por el
 * catalogo y responde `{ borrado: true }` o `{ borrado: false, referencias }`. La
 * pantalla usa ese resultado para elegir el verbo — nunca se dice "borrado" habiendo
 * desactivado.
 */
export async function borrarItemSiNoSeUso(
  db: Db,
  slug: string,
  id: string,
): Promise<ResultadoBorrado> {
  const session = await requireRole("gerente");
  return borrarItemSiNoSeUsoComo(db, session.user.id, slug, id);
}
