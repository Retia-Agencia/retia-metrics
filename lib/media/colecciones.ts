import { and, eq, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import { crearConRastro, crearVariosConRastro, editarConRastro } from "@/lib/crm/rastro";
import { db as dbDeLaApp } from "@/lib/db";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { colecciones, coleccionesVideos, creadores, guiones, guionesLimpios, transcripciones, videosGrabados, videosReferentes } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { LARGO_DE_COLECCION, estadoDelVideo, sirveComoGuion, tituloDelGuion } from "./guion-de-video";
import { claveDeVideo, leerLinks } from "./links-de-video";
import { creadorActivo, creadoresVisibles, validar, type ActorDeMedia } from "./piezas";

/**
 * Las colecciones: los videos de otros que se juntan para un creador. De aquí sale un guion por video (ticket 325). Lo que no
 * tiene creador lo ve todo el que trabaja contenido, hasta que se le asigne uno (D3).
 */

const idDeColeccion = z.uuid("No encontramos esa colección.");
const nombreDeColeccion = z.string().trim().min(1, "Ponle un nombre a la colección.").max(LARGO_DE_COLECCION, `Máximo ${LARGO_DE_COLECCION} caracteres.`);
const creadorOpcional = z.uuid("Elige el creador.").nullable();
const esquemaColeccion = z.object({ nombre: nombreDeColeccion, creadorId: creadorOpcional });
export type EntradaColeccion = z.input<typeof esquemaColeccion>;

const linksPegados = z.string().trim().min(1, "Pega al menos un link.").max(20_000, "Son demasiados links para una sola vez. Pégalos por partes.");
const videosElegidos = z
  .array(z.object({ red: z.string().min(1).max(30), externalId: z.string().min(1).max(40) }))
  .min(1, "Elige al menos un video.")
  .max(200, "Máximo 200 videos a la vez.");
export type VideoElegido = z.input<typeof videosElegidos>[number];

/** Las que ve quien pregunta. `creadoresVisibles` exige que trabaje contenido. */
export async function alcanceDeColecciones(db: Db, actor: ActorDeMedia): Promise<SQL> {
  const visibles = await creadoresVisibles(actor, db);
  return or(isNull(colecciones.creadorId), inArray(colecciones.creadorId, visibles.map((creador) => creador.id)))!;
}

const deColeccion = (tx: Db, actor: ActorDeMedia, etiqueta: string) =>
  ({ db: tx, tabla: colecciones, nombreTabla: "colecciones" as const, actorId: actor.id, etiqueta, sinBitacora: ["updatedAt"] });

/** Bloqueada. Una ajena y una que no existe responden lo mismo. */
async function tomarColeccion(tx: Db, actor: ActorDeMedia, id: string) {
  const alcance = await alcanceDeColecciones(tx, actor);
  const [fila] = await tx.select().from(colecciones).where(and(eq(colecciones.id, id), alcance)).for("no key update");
  if (!fila) throw new ErrorDeApp("No encontramos esa colección. Recarga la página.", 404);
  return fila;
}

/** El nombre es único en la base, también entre las archivadas y las de otro programa. */
async function exigirNombreLibre(tx: Db, nombre: string, salvo?: string): Promise<void> {
  const [otra] = await tx
    .select({ id: colecciones.id })
    .from(colecciones)
    .where(and(sql`lower(${colecciones.nombre}) = lower(${nombre})`, salvo ? ne(colecciones.id, salvo) : undefined));
  if (otra) throw new ErrorDeApp("Ya hay una colección con ese nombre. Ponle otro.", 409);
}

export async function crearColeccion(actor: ActorDeMedia, entrada: EntradaColeccion, db: Db = dbDeLaApp): Promise<string> {
  const datos = validar(esquemaColeccion, entrada);
  return enTransaccion(db, async (tx) => {
    await creadoresVisibles(actor, tx);
    if (datos.creadorId) await creadorActivo(tx, actor, datos.creadorId);
    await exigirNombreLibre(tx, datos.nombre);
    return crearConRastro(deColeccion(tx, actor, datos.nombre), datos);
  });
}

/** El nombre y el creador. Los guiones que ya salieron de ella se quedan con el creador que tenían. */
export async function editarColeccion(actor: ActorDeMedia, id: string, entrada: EntradaColeccion, db: Db = dbDeLaApp): Promise<void> {
  const coleccionId = validar(idDeColeccion, id);
  const datos = validar(esquemaColeccion, entrada);
  await enTransaccion(db, async (tx) => {
    const actual = await tomarColeccion(tx, actor, coleccionId);
    if (datos.creadorId && datos.creadorId !== actual.creadorId) await creadorActivo(tx, actor, datos.creadorId);
    await exigirNombreLibre(tx, datos.nombre, actual.id);
    await editarConRastro(deColeccion(tx, actor, actual.nombre), actual.id, { ...datos, updatedAt: new Date() });
  });
}

export async function archivarColeccion(actor: ActorDeMedia, id: string, archivada: boolean, db: Db = dbDeLaApp): Promise<void> {
  const coleccionId = validar(idDeColeccion, id);
  const activo = !validar(z.boolean(), archivada);
  await enTransaccion(db, async (tx) => {
    const actual = await tomarColeccion(tx, actor, coleccionId);
    await editarConRastro(deColeccion(tx, actor, actual.nombre), actual.id, { activo, updatedAt: new Date() });
  });
}

/** Agrega sin transcribir: eso cuesta y se pide aparte. Un link que ya estaba no se repite. */
export async function agregarVideos(actor: ActorDeMedia, id: string, texto: string, db: Db = dbDeLaApp): Promise<{ agregados: number; repetidos: number; rechazados: number }> {
  const coleccionId = validar(idDeColeccion, id);
  const { validos, rechazados } = leerLinks(validar(linksPegados, texto));
  if (validos.length === 0) throw new ErrorDeApp(rechazados[0]?.razon ?? "No hay ningún link en lo que pegaste.", 400);
  return enTransaccion(db, async (tx) => {
    const actual = await tomarColeccion(tx, actor, coleccionId);
    const nuevos = await tx.insert(coleccionesVideos).values(validos.map((link) => ({ ...link, coleccionId: actual.id }))).onConflictDoNothing().returning();
    if (nuevos.length > 0) await tx.update(colecciones).set({ updatedAt: new Date() }).where(eq(colecciones.id, actual.id));
    return { agregados: nuevos.length, repetidos: validos.length - nuevos.length, rechazados: rechazados.length };
  });
}

const esUnoDe = (tabla: { red: AnyPgColumn; externalId: AnyPgColumn }, videos: readonly VideoElegido[]): SQL =>
  or(...videos.map(({ red, externalId }) => and(eq(tabla.red, red), eq(tabla.externalId, externalId))))!;

/** Los links que nadie ha transcrito ni grabado: lo único que se paga al pedir los guiones que faltan. */
export async function linksSinTranscribir(actor: ActorDeMedia, id: string, db: Db = dbDeLaApp): Promise<string> {
  const coleccionId = validar(idDeColeccion, id);
  const filas = await db
    .select({ url: coleccionesVideos.url })
    .from(coleccionesVideos)
    .innerJoin(colecciones, eq(colecciones.id, coleccionesVideos.coleccionId))
    .leftJoin(guionesLimpios, and(eq(guionesLimpios.red, coleccionesVideos.red), eq(guionesLimpios.externalId, coleccionesVideos.externalId)))
    .leftJoin(transcripciones, and(eq(transcripciones.red, coleccionesVideos.red), eq(transcripciones.externalId, coleccionesVideos.externalId)))
    .leftJoin(videosGrabados, and(eq(videosGrabados.red, coleccionesVideos.red), eq(videosGrabados.externalId, coleccionesVideos.externalId)))
    .where(and(eq(colecciones.id, coleccionId), await alcanceDeColecciones(db, actor), isNull(guionesLimpios.id), isNull(transcripciones.id), isNull(videosGrabados.id)))
    .limit(200);
  if (filas.length === 0) throw new ErrorDeApp("No hay videos sin transcribir. Recarga la página.", 409);
  return filas.map((fila) => fila.url).join("\n");
}

/** Salen de la lista; su transcripción, su guion limpio y los guiones ya creados se quedan. */
export async function quitarVideos(actor: ActorDeMedia, id: string, videos: VideoElegido[], db: Db = dbDeLaApp): Promise<void> {
  const coleccionId = validar(idDeColeccion, id);
  const elegidos = validar(videosElegidos, videos);
  await enTransaccion(db, async (tx) => {
    const actual = await tomarColeccion(tx, actor, coleccionId);
    await tx.delete(coleccionesVideos).where(and(eq(coleccionesVideos.coleccionId, actual.id), esUnoDe(coleccionesVideos, elegidos)));
    await tx.update(colecciones).set({ updatedAt: new Date() }).where(eq(colecciones.id, actual.id));
  });
}

/**
 * Un guion por video, para el creador de la colección: el limpio si lo hay y, si no, la transcripción en español. Un video que ese
 * creador ya tiene como guion se salta, venga de esta colección o de otra.
 */
export async function pasarAGuiones(actor: ActorDeMedia, id: string, videos: VideoElegido[], db: Db = dbDeLaApp): Promise<{ creados: number; yaEstaban: number }> {
  const coleccionId = validar(idDeColeccion, id);
  const elegidos = validar(videosElegidos, videos);
  return enTransaccion(db, async (tx) => {
    const coleccion = await tomarColeccion(tx, actor, coleccionId);
    if (!coleccion.creadorId) throw new ErrorDeApp("Dile primero a la colección de qué creador es.", 422);
    const creador = await creadorActivo(tx, actor, coleccion.creadorId);
    // Dos colecciones del mismo creador pueden traer el mismo video: con el creador bloqueado, la segunda ve lo que creó la primera.
    await tx.select({ id: creadores.id }).from(creadores).where(eq(creadores.id, creador.id)).for("no key update");

    const filas = await tx
      .select({
        red: coleccionesVideos.red,
        externalId: coleccionesVideos.externalId,
        url: coleccionesVideos.url,
        titulo: videosReferentes.titulo,
        limpio: guionesLimpios.texto,
        crudo: transcripciones.guion,
        estado: transcripciones.estado,
        sinTraducir: transcripciones.sinTraducir,
      })
      .from(coleccionesVideos)
      .leftJoin(guionesLimpios, and(eq(guionesLimpios.red, coleccionesVideos.red), eq(guionesLimpios.externalId, coleccionesVideos.externalId)))
      .leftJoin(transcripciones, and(eq(transcripciones.red, coleccionesVideos.red), eq(transcripciones.externalId, coleccionesVideos.externalId)))
      .leftJoin(videosReferentes, and(eq(videosReferentes.red, coleccionesVideos.red), eq(videosReferentes.externalId, coleccionesVideos.externalId)))
      .where(and(eq(coleccionesVideos.coleccionId, coleccion.id), esUnoDe(coleccionesVideos, elegidos)));
    const listos = filas.flatMap((fila) => {
      const estado = estadoDelVideo({ limpio: fila.limpio !== null, transcripcion: fila.estado && { estado: fila.estado, sinTraducir: fila.sinTraducir ?? false } });
      const texto = (fila.limpio ?? fila.crudo)?.trim();
      return sirveComoGuion(estado) && texto ? [{ ...fila, texto }] : [];
    });
    if (listos.length < new Set(elegidos.map(claveDeVideo)).size) {
      throw new ErrorDeApp("Uno de esos videos todavía no tiene guion en español, o ya no está en la colección. Recarga la página.", 422);
    }

    const existentes = await tx
      .select({ red: guiones.videoRed, externalId: guiones.videoExternalId })
      .from(guiones)
      .where(and(eq(guiones.creadorId, creador.id), esUnoDe({ red: guiones.videoRed, externalId: guiones.videoExternalId }, elegidos)));
    const yaEstan = new Set(existentes.map(({ red, externalId }) => `${red}:${externalId}`));
    const nuevos = listos.filter((video) => !yaEstan.has(claveDeVideo(video)));
    await crearVariosConRastro(
      { db: tx, tabla: guiones, nombreTabla: "guiones", actorId: actor.id },
      nuevos.map((video) => {
        const titulo = tituloDelGuion(video.titulo, video.texto);
        return {
          etiqueta: titulo,
          valores: {
            creadorId: creador.id, titulo, texto: video.texto, origen: "cockpit", videoRed: video.red, videoExternalId: video.externalId, videoUrl: video.url, creadoPor: actor.id,
          },
        };
      }),
    );
    return { creados: nuevos.length, yaEstaban: listos.length - nuevos.length };
  });
}
