import { eq, or, sql } from "drizzle-orm";
import { sanearUtm } from "@/lib/atribucion/sanear-utm";
import { DONDE_SE_USA_UN_TIPO, tiposDePieza as catalogo, type EntradaTipoPieza } from "@/lib/catalogo/creadores";
import { db as dbDeLaApp } from "@/lib/db";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { tiposPieza } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { conNumeroSiHaceFalta } from "./creadores";
import { exigirQueTrabajaContenido } from "./equipo";
import { creadoresQuePiden } from "./normas";
import { creadoresVisibles, tiposDePieza, type ActorDeMedia } from "./piezas";

/** Los tipos de contenido, con la reja de media sobre el molde de catálogo. Son los mismos para todos los creadores. */

const enLista = new Intl.ListFormat("es", { type: "conjunction" });

export type EntradaTipo = Pick<EntradaTipoPieza, "nombre" | "clase">;

/** Devuelve su id: quien lo crea desde una lista lo deja escogido. */
export async function crearTipo(actor: ActorDeMedia, { nombre, clase }: EntradaTipo, db: Db = dbDeLaApp): Promise<string> {
  exigirQueTrabajaContenido(actor);
  const parte = sanearUtm(nombre);
  const tipos = await tiposDePieza(db);
  // Uno renombrado conserva la parte de su nombre viejo; ese nombre se puede volver a usar, con un número en el link.
  const mismoNombre = tipos.some((tipo) => sanearUtm(tipo.nombre) === parte);
  const parteUtm = mismoNombre ? parte : conNumeroSiHaceFalta(parte, "_", new Set(tipos.map((tipo) => tipo.parteUtm)));
  const creado = await normalizando(() => catalogo(db).crear(actor.id, { nombre, parteUtm, clase }));
  return String(creado.id);
}

/** Renombrar no cambia `parteUtm`: los links que ya se publicaron la llevan escrita. */
export async function editarTipo(actor: ActorDeMedia, id: string, { nombre, clase }: EntradaTipo, db: Db = dbDeLaApp): Promise<void> {
  exigirQueTrabajaContenido(actor);
  await normalizando(() => enTransaccion(db, async (tx) => {
    // Con la fila tomada nadie lo empieza a usar entre la cuenta y el cambio.
    const actual = await catalogo(tx).leer(id, { bloquear: true });
    if (!actual) throw new ErrorDeApp("Ese tipo ya no está. Recarga la página.", 404);
    if (actual.clase !== clase && (await catalogo(tx).contarReferencias(id)) > 0) {
      throw new ErrorDeApp("Ese tipo ya se usó, así que no cambia quién lo produce. Crea otro.", 422);
    }
    await catalogo(tx).editar(actor.id, id, { nombre, parteUtm: String(actual.parteUtm), clase });
  }));
}

/** Desactivar un tipo que alguna parrilla todavía pide dejaría espacios que nadie puede llenar. */
export async function activarTipo(actor: ActorDeMedia, id: string, activo: boolean, db: Db = dbDeLaApp): Promise<void> {
  exigirQueTrabajaContenido(actor);
  await enTransaccion(db, async (tx) => {
    // Con la fila tomada nadie lo pone en una semana entre la pregunta y el cambio.
    await catalogo(tx).leer(id, { bloquear: true });
    if (activo) {
      await catalogo(tx).reactivar(actor.id, id);
      return;
    }
    const loPiden = await creadoresQuePiden(tx, id);
    if (loPiden.length > 0) {
      const visibles = new Set((await creadoresVisibles(actor, tx)).map((creador) => creador.id));
      const nombres = loPiden.filter((creador) => visibles.has(creador.id)).map((creador) => (creador.activo ? creador.nombre : `${creador.nombre} (desactivado)`));
      // El tipo es de todos, pero el nombre de un creador fuera del alcance no se muestra.
      if (nombres.length < loPiden.length) nombres.push("alguien de un programa que no ves");
      throw new ErrorDeApp(`Todavía está en la parrilla de ${enLista.format(nombres)}. Cámbialo ahí y después desactívalo.`, 422);
    }
    await catalogo(tx).desactivar(actor.id, id);
  });
}

export async function borrarTipo(actor: ActorDeMedia, id: string, db: Db = dbDeLaApp): Promise<void> {
  exigirQueTrabajaContenido(actor);
  const { borrado } = await catalogo(db).borrarSiNoSeUso(actor.id, id);
  if (!borrado) throw new ErrorDeApp("Ese tipo ya se usó y no se borra. Desactívalo para que no salga más.", 422);
}

export async function tiposEnUso(db: Db): Promise<Set<string>> {
  const seUsa = DONDE_SE_USA_UN_TIPO.map(({ tabla, columna }) => sql`exists (select 1 from ${tabla} where ${eq(columna, tiposPieza.id)})`);
  const filas = await db.select({ id: tiposPieza.id }).from(tiposPieza).where(or(...seUsa));
  return new Set(filas.map((fila) => fila.id));
}
