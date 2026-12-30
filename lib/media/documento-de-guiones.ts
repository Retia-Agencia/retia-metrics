import { eq, or } from "drizzle-orm";
import { z } from "zod";
import { crearVariosConRastro } from "@/lib/crm/rastro";
import { db as dbDeLaApp } from "@/lib/db";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { creadores, guiones } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { exigirQueTrabajaContenido } from "./equipo";
import { anotarGuion, enSuOrden, ponerEnGrabacion, siguientePuesto, tomarGrabacion, tomarLibres } from "./grabaciones";
import { esquemaGuion } from "./guion-de-pieza";
import { siguePorGrabar } from "./guiones-por-grabar";
import { buscarRepetido, claveDelTexto, claveDelTextoSql, videoDeReferencia, type GuionExistente } from "./guiones-repetidos";
import { claveDeVideo } from "./links-de-video";
import { nombreDeLaPieza, validar, type ActorDeMedia } from "./piezas";

/** El documento de guiones de un día, ya separado y revisado, guardado de una vez en su grabación (ticket 588). */

const MAXIMO = 200;
const idDeGrabacion = z.uuid("No encontramos esa grabación.");
/** Lo que el equipo anotó al lado. Vacío es que no hay. */
const notas = z.string().trim().max(20_000, "Las notas de un guion pasan de 20.000 caracteres.").transform((texto) => texto || null);
const esquemaDocumento = z.object({
  origen: esquemaGuion.shape.origen,
  /** En el orden del documento: ese es su puesto en la grabación. */
  guiones: z.array(z.discriminatedUnion("yaEstaba", [
    /** Uno que ya estaba por grabar se lleva en vez de copiarlo. Si ya está en la grabación, solo recibe las notas. */
    z.object({
      yaEstaba: z.literal(true),
      id: z.uuid("No encontramos ese guion."),
      clase: esquemaGuion.shape.clase,
      notas,
      /** Las que tenía en esta grabación cuando la persona revisó. */
      notasVistas: z.string().nullable(),
      /** Al revisar ya estaba en esta grabación: no se lleva, solo se anota. */
      soloNotas: z.boolean(),
    }),
    z.object({
      yaEstaba: z.literal(false),
      titulo: nombreDeLaPieza,
      texto: esquemaGuion.shape.texto,
      clase: esquemaGuion.shape.clase,
      notas,
      /** El link del video de referencia. Su identidad la saca el servidor. */
      video: z.string().max(500).nullable(),
      /** La persona vio que ya existe uno igual y decidió agregar este también. */
      aunqueSeRepita: z.boolean(),
    }),
  ])).min(1, "Deja al menos un guion.").max(MAXIMO, "Máximo 200 guiones a la vez."),
});
export type EntradaDocumento = z.input<typeof esquemaDocumento>;

async function existentes(db: Db, grabacionId: string, creadorId: string): Promise<GuionExistente[]> {
  const filas = await db
    .select({ id: guiones.id, titulo: guiones.titulo, clase: guiones.clase, clave: claveDelTextoSql(guiones.texto), grabacionId: guiones.grabacionId, motivo: guiones.motivoNoGrabado, red: guiones.videoRed, externalId: guiones.videoExternalId, notas: guiones.notasDelCrudo })
    .from(guiones)
    .where(or(eq(guiones.grabacionId, grabacionId), siguePorGrabar(db, [creadorId])))
    .orderBy(...enSuOrden);
  return filas.map(({ id, titulo, clase, clave, grabacionId: suya, motivo, red, externalId, notas }) => ({
    id,
    titulo,
    clase,
    clave,
    video: red && externalId ? claveDeVideo({ red, externalId }) : null,
    notas: suya === grabacionId ? notas : null,
    donde: suya === grabacionId ? "aqui" : suya === null || motivo !== null ? "libre" : "otra_grabacion",
  }));
}

/** Contra qué se comparan los del documento: los de la grabación y los que su creador tiene por grabar. */
export async function guionesParaComparar(actor: ActorDeMedia, grabacionId: string, db: Db = dbDeLaApp): Promise<GuionExistente[]> {
  const id = validar(idDeGrabacion, grabacionId);
  exigirQueTrabajaContenido(actor);
  return enTransaccion(db, async (tx) => existentes(tx, id, (await tomarGrabacion(tx, actor, id)).creadorId));
}

/** Todos o ninguno, en el orden del documento. Repetir el mismo guardado no los duplica: el segundo los encuentra ya puestos. */
export async function guardarDocumento(actor: ActorDeMedia, grabacionId: string, entrada: EntradaDocumento, db: Db = dbDeLaApp): Promise<void> {
  const id = validar(idDeGrabacion, grabacionId);
  const { origen, guiones: pedidos } = validar(esquemaDocumento, entrada);
  exigirQueTrabajaContenido(actor);
  await enTransaccion(db, async (tx) => {
    const grabacion = await tomarGrabacion(tx, actor, id);
    const { creadorId } = grabacion;
    // El mismo documento, guardado a la vez en dos grabaciones del creador, entraría dos veces.
    await tx.select({ id: creadores.id }).from(creadores).where(eq(creadores.id, creadorId)).for("no key update");
    const yaEstan = await existentes(tx, id, creadorId);
    const desde = await siguientePuesto(tx, id);
    const enOrden = pedidos.map((guion, i) => ({ ...guion, puesto: desde + i }));
    const conVideo = enOrden.filter((guion) => !guion.yaEstaba).map((guion) => {
      const link = guion.video === null ? null : videoDeReferencia([guion.video]);
      return { ...guion, link, clave: claveDelTexto(guion.texto), video: link && claveDeVideo(link) };
    });
    conVideo.forEach((guion, i) => {
      if (!guion.aunqueSeRepita && buscarRepetido(guion, yaEstan, conVideo.slice(0, i))) {
        throw new ErrorDeApp(`«${guion.titulo}» ya está escrito. Decide qué hacer con él.`, 422);
      }
    });
    // Dos del documento pueden ser el mismo que ya estaba: vale el primero.
    const deAntes = new Map(enOrden.filter((guion) => guion.yaEstaba).reverse().map((guion) => [guion.id, guion]));
    const { faltan, yaEstan: aqui } = await tomarLibres(tx, grabacion, [...deAntes.keys()]);
    for (const guion of faltan) {
      const { puesto, clase, notas: notasDelCrudo, soloNotas } = deAntes.get(guion.id)!;
      if (soloNotas) throw new ErrorDeApp(`«${guion.titulo}» ya no está en esta grabación. Míralo antes de guardar.`, 422);
      await ponerEnGrabacion(tx, actor, id, guion, { puesto, clase, notasDelCrudo });
    }
    for (const guion of aqui) {
      const { notas: nuevas, notasVistas: vistas } = deAntes.get(guion.id)!;
      await anotarGuion(tx, actor, guion, { notas: nuevas, vistas });
    }
    // «Por grabar» los ordena por la hora en que se crearon, y dentro de una transacción la base les pondría la misma a todos.
    const ahora = Date.now();
    await crearVariosConRastro(
      { db: tx, tabla: guiones, nombreTabla: "guiones", actorId: actor.id },
      conVideo.map(({ titulo, texto, clase, notas: notasDelCrudo, puesto, link }, i) => ({
        etiqueta: titulo,
        valores: {
          titulo, texto, clase, origen, creadorId, grabacionId: id, puesto, notasDelCrudo, creadoPor: actor.id, createdAt: new Date(ahora + i),
          videoRed: link?.red ?? null, videoExternalId: link?.externalId ?? null, videoUrl: link?.url ?? null,
        },
      })),
    );
  });
}
