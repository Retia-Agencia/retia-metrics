import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db as dbDeLaApp } from "@/lib/db";
import { crucesDeCrudo, crudos, grabaciones, tramosOidos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { vigente } from "@/lib/queries/vigente";
import { tramosDe } from "./cola-de-cruces";
import type { GuionCruzado } from "./cruzar-guiones";
import { enMarcha, enSegundos } from "./hallazgos-del-cruce";
import { oyenteDeLaApp, type Oyente } from "./oyente";
import { creadoresVisibles, validar, type ActorDeMedia } from "./piezas";

/** Pedir el cruce de un crudo y leer su propuesta. Confirmar qué se grabó sigue siendo de media, en `grabaciones.ts`. */

export type CruceDeCrudo = {
  crudoId: string;
  /** El link en que se buscó. */
  url: string;
  estado: (typeof crucesDeCrudo.$inferSelect)["estado"];
  /** Por qué falló, o qué está esperando. */
  motivo: string | null;
  /** Tramos de cinco minutos ya oídos y en total; nulo si no está en marcha o si falta revisar la carpeta. */
  avance: { oidos: number; total: number } | null;
  /** Cuántos videos no se pudieron oír. */
  ilegibles: number;
  /** La última que hubo: mientras se repite la búsqueda sigue siendo la anterior. */
  propuesta: { guiones: GuionCruzado[]; videos: { id: string; nombre: string }[] } | null;
};

const idDeCrudo = z.string().uuid("Elige el crudo.");

/** Una toma como la recibió la pantalla, en segundos enteros. */
const esquemaToma = z.object({ videoId: z.string(), desdeSeg: z.number(), hastaSeg: z.number() });

/** El link del crudo. Falla igual si no existe, si su grabación está anulada o si es de un creador que la persona no ve. */
async function linkDelCrudoVisible(actor: ActorDeMedia, crudoId: string, db: Db): Promise<string> {
  const visibles = await creadoresVisibles(actor, db);
  const [crudo] = await db
    .select({ url: crudos.url })
    .from(crudos)
    .innerJoin(grabaciones, eq(grabaciones.id, crudos.grabacionId))
    .where(and(eq(crudos.id, crudoId), inArray(grabaciones.creadorId, visibles.map((creador) => creador.id)), vigente(grabaciones)));
  if (!crudo) throw new ErrorDeApp("No encontramos ese crudo. Recarga la página.", 404);
  return crudo.url;
}

/**
 * Pone el crudo en la cola. Pedirlo otra vez mientras avanza no hace nada; ya terminado, lo repite con los guiones de ahora y conserva
 * la propuesta anterior hasta tener la nueva, salvo que el link haya cambiado.
 */
export async function pedirCruce(actor: ActorDeMedia, crudoId: string, db: Db = dbDeLaApp, oyente: Oyente | null = oyenteDeLaApp()): Promise<void> {
  const id = validar(idDeCrudo, crudoId);
  const url = await linkDelCrudoVisible(actor, id, db);
  if (!oyente) throw new ErrorDeApp("Todavía no hay un servicio que transcriba los crudos.", 503);

  const deNuevo = {
    url, pedidoPor: actor.id, pedidoEn: new Date(), estado: "en_cola" as const, motivo: null, reclamadoEn: null, intentos: 0, archivos: null, terminadoEn: null,
  };
  await db
    .insert(crucesDeCrudo)
    .values({ crudoId: id, ...deNuevo })
    .onConflictDoUpdate({
      target: crucesDeCrudo.crudoId,
      set: { ...deNuevo, propuesta: sql`CASE WHEN ${crucesDeCrudo.url} = ${url} THEN ${crucesDeCrudo.propuesta} END` },
      setWhere: sql`${crucesDeCrudo.estado} IN ('listo', 'fallo') OR ${crucesDeCrudo.url} <> ${url}`,
    });
}

/**
 * Los cruces de una grabación, en el orden de sus crudos. No comprueba quién pregunta: su único lector es `cargarGrabacion`, que ya vio
 * que la persona alcanza la grabación. Lo que se dijo fuera de los guiones no sale de aquí.
 */
export async function leerCruces(db: Db, grabacionId: string): Promise<CruceDeCrudo[]> {
  const filas = await db
    .select({ cruce: crucesDeCrudo })
    .from(crucesDeCrudo)
    // Si corrigieron el link, lo cruzado era de otra carpeta.
    .innerJoin(crudos, and(eq(crudos.id, crucesDeCrudo.crudoId), eq(crudos.url, crucesDeCrudo.url)))
    .where(eq(crudos.grabacionId, grabacionId))
    .orderBy(asc(crudos.createdAt), asc(crudos.id));

  const huellas = [...new Set(filas.flatMap(({ cruce }) => (enMarcha(cruce) ? cruce.archivos ?? [] : []).map((archivo) => archivo.huella)))];
  const tramos = huellas.length === 0 ? [] : await db.select({ huella: tramosOidos.huella }).from(tramosOidos).where(inArray(tramosOidos.huella, huellas));

  return filas.map(({ cruce: { crudoId, url, estado, motivo, archivos, propuesta } }) => ({
    crudoId,
    url,
    estado,
    motivo,
    avance: enMarcha({ estado }) && archivos
      ? { oidos: tramos.filter((tramo) => archivos.some((archivo) => archivo.huella === tramo.huella)).length, total: tramosDe(archivos).length }
      : null,
    ilegibles: (archivos ?? []).filter((archivo) => archivo.ilegible).length,
    propuesta: propuesta && { guiones: propuesta.guiones, videos: propuesta.videos.map(({ id, nombre }) => ({ id, nombre })) },
  }));
}

/** Los segundos de una toma están redondeados a la décima. */
const REDONDEO_SEG = 0.05;

/**
 * Lo que se oyó en una toma que el cruce propuso para ese guion. Nunca acepta otro rango: lo que se habló fuera de los guiones no se le
 * muestra a nadie.
 */
export async function loQueSeOyo(actor: ActorDeMedia, crudoId: string, guionId: string, toma: z.input<typeof esquemaToma>, db: Db = dbDeLaApp): Promise<string> {
  const id = validar(idDeCrudo, crudoId);
  const pedida = validar(esquemaToma, toma);
  const url = await linkDelCrudoVisible(actor, id, db);
  const [cruce] = await db.select({ propuesta: crucesDeCrudo.propuesta }).from(crucesDeCrudo).where(and(eq(crucesDeCrudo.crudoId, id), eq(crucesDeCrudo.url, url)));
  const guion = cruce?.propuesta?.guiones.find((uno) => uno.guionId === guionId);
  const propuesta = [guion?.toma, ...(guion?.otrasTomas ?? [])].find((una) => {
    if (una?.archivoId !== pedida.videoId) return false;
    const { desdeSeg, hastaSeg } = enSegundos(una);
    return desdeSeg === pedida.desdeSeg && hastaSeg === pedida.hastaSeg;
  });
  const video = cruce?.propuesta?.videos.find((uno) => uno.id === propuesta?.archivoId);
  if (!propuesta || !video) throw new ErrorDeApp("Esa toma cambió al buscar otra vez. Escoge otra.", 404);
  const tramos = await db.select({ palabras: tramosOidos.palabras }).from(tramosOidos).where(eq(tramosOidos.huella, video.huella)).orderBy(asc(tramosOidos.desdeSeg));
  return tramos
    .flatMap((tramo) => tramo.palabras)
    .filter(([, desde, hasta]) => desde >= propuesta.desde - REDONDEO_SEG && hasta <= propuesta.hasta + REDONDEO_SEG)
    .map(([texto]) => texto.trim())
    .join(" ");
}
