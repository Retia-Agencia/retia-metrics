import { eq, or } from "drizzle-orm";
import { z } from "zod";
import { crearVariosConRastro } from "@/lib/crm/rastro";
import { db as dbDeLaApp } from "@/lib/db";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { guiones } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { exigirMedia, llevarGuiones, tomarGrabacion } from "./grabaciones";
import { esquemaGuion } from "./guion-de-pieza";
import { siguePorGrabar } from "./guiones-por-grabar";
import { buscarRepetido, claveDelTexto, type GuionExistente } from "./guiones-repetidos";
import { nombreDeLaPieza, validar, type ActorDeMedia } from "./piezas";

/** El documento de guiones de un día, ya separado y revisado, guardado de una vez en su grabación (ticket 588). */

const MAXIMO = 200;
const idDeGrabacion = z.uuid("No encontramos esa grabación.");
const esquemaDocumento = z
  .object({
    origen: esquemaGuion.shape.origen,
    nuevos: z.array(z.object({
      titulo: nombreDeLaPieza,
      texto: esquemaGuion.shape.texto,
      /** La persona vio que ya existe uno igual y decidió agregar este también. */
      aunqueSeRepita: z.boolean(),
    })).max(MAXIMO, "Máximo 200 guiones a la vez."),
    /** Los que ya estaban por grabar y se llevan en vez de copiarlos. */
    llevar: z.array(z.uuid("No encontramos ese guion.")).max(MAXIMO, "Máximo 200 guiones a la vez."),
  })
  .refine(({ nuevos, llevar }) => nuevos.length + llevar.length > 0, "Deja al menos un guion.");
export type EntradaDocumento = z.input<typeof esquemaDocumento>;

async function existentes(db: Db, grabacionId: string, creadorId: string): Promise<GuionExistente[]> {
  const filas = await db
    .select({ id: guiones.id, titulo: guiones.titulo, texto: guiones.texto, grabacionId: guiones.grabacionId, motivo: guiones.motivoNoGrabado })
    .from(guiones)
    .where(or(eq(guiones.grabacionId, grabacionId), siguePorGrabar(db, [creadorId])));
  return filas.map(({ id, titulo, texto, grabacionId: suya, motivo }) => ({
    id,
    titulo,
    clave: claveDelTexto(texto),
    donde: suya === grabacionId ? "aqui" : suya === null || motivo !== null ? "libre" : "otra_grabacion",
  }));
}

/** Contra qué se comparan los del documento: los de la grabación y los que su creador tiene por grabar. */
export async function guionesParaComparar(actor: ActorDeMedia, grabacionId: string, db: Db = dbDeLaApp): Promise<GuionExistente[]> {
  const id = validar(idDeGrabacion, grabacionId);
  exigirMedia(actor);
  return enTransaccion(db, async (tx) => existentes(tx, id, (await tomarGrabacion(tx, actor, id)).creadorId));
}

/** Todos o ninguno, en el orden del documento. Repetir el mismo guardado no los duplica: el segundo los encuentra ya puestos. */
export async function guardarDocumento(actor: ActorDeMedia, grabacionId: string, entrada: EntradaDocumento, db: Db = dbDeLaApp): Promise<void> {
  const id = validar(idDeGrabacion, grabacionId);
  const { origen, nuevos, llevar } = validar(esquemaDocumento, entrada);
  exigirMedia(actor);
  await enTransaccion(db, async (tx) => {
    const { creadorId } = await tomarGrabacion(tx, actor, id);
    const yaEstan = await existentes(tx, id, creadorId);
    nuevos.forEach((guion, i) => {
      if (!guion.aunqueSeRepita && buscarRepetido(guion, yaEstan, nuevos.slice(0, i))) {
        throw new ErrorDeApp(`«${guion.titulo}» ya está escrito. Decide qué hacer con él.`, 422);
      }
    });
    if (llevar.length > 0) await llevarGuiones(actor, id, llevar, tx);
    // Un guion se numera por la hora en que se creó, y dentro de una transacción la base les pondría la misma a todos.
    const ahora = Date.now();
    await crearVariosConRastro(
      { db: tx, tabla: guiones, nombreTabla: "guiones", actorId: actor.id },
      nuevos.map(({ titulo, texto }, i) => ({
        etiqueta: titulo,
        valores: { titulo, texto, origen, creadorId, grabacionId: id, creadoPor: actor.id, createdAt: new Date(ahora + i) },
      })),
    );
  });
}
