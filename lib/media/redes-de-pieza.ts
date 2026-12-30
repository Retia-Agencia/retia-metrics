import { and, asc, eq, exists, getTableColumns, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import { changeLog, piezaRedes, piezas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { vigente } from "@/lib/queries/vigente";
import { REDES_DE_CONTENIDO, type RedDeContenido } from "./redes";

/**
 * En qué redes sale una pieza y el link de lo publicado en cada una (ADR 0166). Es el único lugar que sabe dónde se guardan: las
 * de una pieza en `pieza_redes`, la de un link fijo en `piezas.red`.
 *
 * Se leen como UNA columna de la pieza y se filtran con EXISTS: unir `pieza_redes` repetiría la pieza y la contaría dos veces.
 */

export interface RedDePieza {
  red: RedDeContenido;
  publicadaUrl: string | null;
}

/** En el orden de `REDES_DE_CONTENIDO`. */
const enOrden = (redes: RedDePieza[]) => redes.toSorted((a, b) => REDES_DE_CONTENIDO.indexOf(a.red) - REDES_DE_CONTENIDO.indexOf(b.red));

const respuesta = sql`case
  when not ${piezas.permanente} then coalesce(
    (select json_agg(json_build_object('red', ${piezaRedes.red}, 'publicadaUrl', ${piezaRedes.publicadaUrl})) from ${piezaRedes} where ${piezaRedes.piezaId} = ${piezas.id}), '[]'::json)
  when ${piezas.red} is null then '[]'::json
  else json_build_array(json_build_object('red', ${piezas.red}, 'publicadaUrl', null))
end`;

/**
 * Las redes de la pieza, para el `select` de cualquier consulta sobre `piezas`. Vacía solo en un link fijo sin red.
 * Va anidada: en una consulta de una sola tabla, Drizzle le quita el nombre de la tabla a las columnas del primer nivel.
 */
export const redesDeLaPieza: SQL<RedDePieza[]> = sql`${respuesta}`.mapWith(enOrden);

const { red: _red, publicadaUrl: _publicadaUrl, ...columnas } = getTableColumns(piezas);
/** Todas las columnas de la pieza, con sus redes en vez de las dos columnas que ya no las dicen. */
export const COLUMNAS_DE_PIEZA = { ...columnas, redes: redesDeLaPieza };

/** Las piezas vigentes que salen en esa red, solas o con otras. No mira links fijos. */
export const saleEnLaRed = (db: Db, red: string) =>
  exists(db.select({ uno: sql`1` }).from(piezaRedes).where(and(eq(piezaRedes.piezaId, piezas.id), eq(piezaRedes.red, red), vigente(piezas))));

export const esquemaRedes = z
  .array(z.enum(REDES_DE_CONTENIDO, { error: "Elige una red de la lista." }), { error: "Elige al menos una red." })
  .min(1, "Elige al menos una red.")
  .transform((redes) => [...new Set(redes)]);

interface Destino {
  actorId: string;
  piezaId: string;
  /** Cómo se nombra la pieza en la bitácora. */
  etiqueta: string;
}

const contexto = (tx: Db, { actorId, etiqueta }: Destino, red: string) =>
  ({ db: tx, tabla: piezaRedes, nombreTabla: "pieza_redes" as const, actorId, etiqueta: `${etiqueta} · ${red}` });

const filasDe = (tx: Db, piezaId: string) =>
  tx.select().from(piezaRedes).where(eq(piezaRedes.piezaId, piezaId)).orderBy(asc(piezaRedes.id)).for("no key update");

/** Deja a la pieza en esas redes y en ninguna otra. La base no puede exigir que haya al menos una: se exige aquí. */
export async function guardarRedes(tx: Db, destino: Destino, redes: readonly RedDeContenido[]): Promise<boolean> {
  if (redes.length === 0) throw new ErrorDeApp("Elige al menos una red.", 400);
  const actuales = await filasDe(tx, destino.piezaId);
  const sobran = actuales.filter((fila) => !redes.some((red) => red === fila.red));
  const faltan = redes.filter((red) => !actuales.some((fila) => fila.red === red));
  const publicada = sobran.find((fila) => fila.publicadaUrl !== null);
  if (publicada) throw new ErrorDeApp(`Ya guardaste el link del video en ${publicada.red}: borra primero ese link para quitar la red.`, 422);
  for (const fila of sobran) {
    await tx.insert(changeLog).values({
      tabla: "pieza_redes", registroId: fila.id, etiqueta: `${destino.etiqueta} · ${fila.red}`, campo: "borrado", valorAnterior: fila.red, valorNuevo: null, origen: "app", userId: destino.actorId,
    });
    await tx.delete(piezaRedes).where(eq(piezaRedes.id, fila.id));
  }
  for (const red of faltan) await crearConRastro(contexto(tx, destino, red), { piezaId: destino.piezaId, red });
  return sobran.length + faltan.length > 0;
}

/** El link de lo publicado en cada red que llega; nulo lo borra. Las que no llegan conservan el suyo. */
export async function guardarLinksPublicados(tx: Db, destino: Destino, links: readonly { red: RedDeContenido; url: string | null }[]): Promise<boolean> {
  if (links.length === 0) return false;
  const actuales = await filasDe(tx, destino.piezaId);
  let cambio = false;
  for (const { red, url } of links) {
    const fila = actuales.find((actual) => actual.red === red);
    if (!fila) throw new ErrorDeApp(`Esta pieza no sale en ${red}. Agrega primero esa red.`, 422);
    cambio = (await editarConRastro(contexto(tx, destino, red), fila.id, { publicadaUrl: url })) || cambio;
  }
  return cambio;
}

export async function quitarLinksPublicados(tx: Db, destino: Destino): Promise<void> {
  for (const fila of await filasDe(tx, destino.piezaId)) await editarConRastro(contexto(tx, destino, fila.red), fila.id, { publicadaUrl: null });
}
