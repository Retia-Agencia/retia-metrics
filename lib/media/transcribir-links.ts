import { and, eq, inArray, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { trabajaContenido } from "@/lib/auth/roles";
import { tandas, transcripciones, videosGrabados } from "@/lib/db/schema";
import { enTransaccion } from "@/lib/db/en-transaccion";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { leerLinks } from "./links-de-video";
import { validar, type ActorDeMedia } from "./piezas";
import { ESTADOS_SIN_GUION, LARGO_DEL_NOMBRE, repartirLinks, type Revision } from "./tandas-de-links";

/** Lo que media hace con los links: revisar, transcribir, renombrar la tanda, reintentar y abandonar. */

const LARGO_DE_LO_PEGADO = 20_000;
const esquemaPegado = z.string().trim().min(1, "Pega al menos un link.").max(LARGO_DE_LO_PEGADO, "Son demasiados links para una sola vez. Pégalos por partes.");
const esquemaId = z.uuid("Ese registro no es válido.");
const esquemaNombre = z.string().trim().max(LARGO_DEL_NOMBRE, `El nombre no puede pasar de ${LARGO_DEL_NOMBRE} letras.`);

function exigirContenido(actor: ActorDeMedia): void {
  if (!trabajaContenido(actor.rol)) throw new ErrorDeApp("No tienes permiso para gestionar contenido.", 403);
}

/** Dice qué pasaría con cada link sin escribir ni gastar nada. */
export async function revisarLinks(actor: ActorDeMedia, texto: string, db: Db): Promise<Revision> {
  exigirContenido(actor);
  const links = leerLinks(validar(esquemaPegado, texto));
  if (links.validos.length + links.rechazados.length === 0) throw new ErrorDeApp("No hay ningún link en lo que pegaste.", 400);
  const ids = links.validos.map((link) => link.externalId);
  if (ids.length === 0) return repartirLinks(links, [], []);
  const [grabados, transcritos] = await Promise.all([
    db.select({ red: videosGrabados.red, externalId: videosGrabados.externalId }).from(videosGrabados).where(inArray(videosGrabados.externalId, ids)),
    db
      .select({ id: transcripciones.id, red: transcripciones.red, externalId: transcripciones.externalId, estado: transcripciones.estado })
      .from(transcripciones)
      .where(inArray(transcripciones.externalId, ids)),
  ]);
  return repartirLinks(links, grabados, transcritos);
}

async function crearTanda(tx: Db, actor: ActorDeMedia, videos: readonly string[]): Promise<string> {
  const [tanda] = await tx.insert(tandas).values({ creadaPor: actor.id }).returning();
  await tx.update(transcripciones).set({ tandaId: tanda.id }).where(inArray(transcripciones.id, [...videos]));
  return tanda.id;
}

/** Pone en cola los links nuevos, en una tanda. Los vuelve a revisar: entre revisar y transcribir alguien más pudo pegarlos. */
export async function transcribirLinks(actor: ActorDeMedia, texto: string, db: Db): Promise<void> {
  const { nuevos } = await revisarLinks(actor, texto, db);
  const enCola = nuevos.length === 0 ? 0 : await enTransaccion(db, async (tx) => {
    const encolados = await tx
      .insert(transcripciones)
      .values(nuevos.map((link) => ({ ...link, estado: "pendiente" as const, origen: "manual" })))
      .onConflictDoNothing()
      .returning();
    if (encolados.length > 0) await crearTanda(tx, actor, encolados.map((fila) => fila.id));
    return encolados.length;
  });
  if (enCola === 0) throw new ErrorDeApp("Ninguno de esos links es nuevo. Revísalos otra vez para ver en qué van.", 409);
}

/** Un nombre vacío vuelve al automático. */
export async function renombrarTanda(actor: ActorDeMedia, tandaId: string, nombre: string, db: Db): Promise<void> {
  exigirContenido(actor);
  const titulo = validar(esquemaNombre, nombre) || null;
  const cambiadas = await db.update(tandas).set({ titulo }).where(eq(tandas.id, validar(esquemaId, tandaId))).returning();
  if (cambiadas.length === 0) throw new ErrorDeApp("Esa tanda no existe.", 404);
}

const quedoSinTraducir = and(eq(transcripciones.estado, "listo"), eq(transcripciones.sinTraducir, true));

/** En SQL, lo mismo que `necesitaAtencion`. */
export const NECESITA_ATENCION = or(inArray(transcripciones.estado, ESTADOS_SIN_GUION), quedoSinTraducir)!;

/**
 * Vuelve a la cola sin olvidar lo pagado: con el guion guardado solo falta traducir, y con el número de trabajo se consulta antes de
 * pedir otra vez.
 */
const volverALaCola = (tx: Db, cuales: SQL) =>
  tx
    .update(transcripciones)
    .set({ estado: "pendiente", intentos: 0, reclamadaEn: null, error: null, procesadaEn: null })
    .where(cuales)
    .returning();

export async function reintentarVideo(actor: ActorDeMedia, id: string, db: Db): Promise<void> {
  exigirContenido(actor);
  const video = validar(esquemaId, id);
  await enTransaccion(db, async (tx) => {
    const [fila] = await volverALaCola(tx, and(eq(transcripciones.id, video), or(NECESITA_ATENCION, eq(transcripciones.estado, "abandonado")))!);
    if (!fila) throw new ErrorDeApp("Ese video ya no está para reintentar.", 409);
    // Los que trajo el buscador de referentes no tienen tanda, y sin ella no se vería cómo va.
    if (!fila.tandaId) await crearTanda(tx, actor, [fila.id]);
  });
}

export async function reintentarTanda(actor: ActorDeMedia, tandaId: string, db: Db): Promise<void> {
  exigirContenido(actor);
  const filas = await volverALaCola(db, and(eq(transcripciones.tandaId, validar(esquemaId, tandaId)), NECESITA_ATENCION)!);
  if (filas.length === 0) throw new ErrorDeApp("En esa tanda no hay nada para reintentar.", 409);
}

/** Deja de pedir atención. Solo aplica a lo que no salió: un guion no se abandona. */
export async function abandonarVideo(actor: ActorDeMedia, id: string, db: Db): Promise<void> {
  exigirContenido(actor);
  const filas = await db
    .update(transcripciones)
    .set({ estado: "abandonado" })
    .where(and(eq(transcripciones.id, validar(esquemaId, id)), inArray(transcripciones.estado, ESTADOS_SIN_GUION)))
    .returning();
  if (filas.length === 0) throw new ErrorDeApp("Solo se puede abandonar un video que falló.", 409);
}
