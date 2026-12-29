import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm";
import type { Rol } from "@/lib/auth/roles";
import { colecciones, coleccionesVideos, creadores, guiones, guionesLimpios, transcripciones, videosGrabados, videosReferentes } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esIdOpaco } from "@/lib/identificadores";
import { casaSinTildes } from "@/lib/busqueda-sin-tildes";
import { alcanceDeColecciones } from "./colecciones";
import { estadoDelVideo, recortar, type EstadoDelVideo } from "./guion-de-video";
import { claveDeVideo } from "./links-de-video";
import { creadoresVisibles } from "./piezas";

/** Lo que leen Media › Guiones › Colecciones y el detalle de una. Los guiones completos bajan de a uno, al abrirlos. */

const COLECCIONES_POR_LISTA = 100;
const LETRAS_DEL_COMIENZO = 160;

/** En la URL, las que todavía no son de nadie. */
export const SIN_CREADOR = "ninguno";

type Opcion = { id: string; nombre: string };
export type ColeccionEnLista = { id: string; nombre: string; creador: string | null; actualizada: Date; videos: number; conGuion: number };
export type ColeccionesVista = { colecciones: ColeccionEnLista[]; hayMas: boolean; creadores: Opcion[] };
export type VideoDeColeccion = {
  clave: string;
  red: string;
  externalId: string;
  url: string;
  titulo: string | null;
  referente: string | null;
  comienzo: string | null;
  estado: EstadoDelVideo;
  /** El creador de la colección ya lo tiene como guion. */
  enGuiones: boolean;
  grabado: boolean;
};
export type VideoAbierto = VideoDeColeccion & { limpio: string | null; crudo: string | null };
export type ColeccionVista = {
  id: string;
  nombre: string;
  activo: boolean;
  creador: Opcion | null;
  videos: VideoDeColeccion[];
  abierto: VideoAbierto | null;
  creadores: Opcion[];
};

type Quien = { userId: string; rol: Rol };

const suLimpio = and(eq(guionesLimpios.red, coleccionesVideos.red), eq(guionesLimpios.externalId, coleccionesVideos.externalId));
const suTranscripcion = and(eq(transcripciones.red, coleccionesVideos.red), eq(transcripciones.externalId, coleccionesVideos.externalId));
const suFicha = and(eq(videosReferentes.red, coleccionesVideos.red), eq(videosReferentes.externalId, coleccionesVideos.externalId));

const activos = (filas: Awaited<ReturnType<typeof creadoresVisibles>>): Opcion[] => filas.filter((creador) => creador.activo).map(({ id, nombre }) => ({ id, nombre }));

export async function cargarColecciones(db: Db, { userId, rol, pedido }: Quien & { pedido: Record<string, string | undefined> }): Promise<ColeccionesVista> {
  const actor = { id: userId, rol };
  const [visibles, alcance] = await Promise.all([creadoresVisibles(actor, db), alcanceDeColecciones(db, actor)]);
  const creadorId = visibles.find((creador) => creador.id === pedido.creador)?.id;
  // En SQL, lo mismo que `sirveComoGuion`.
  const conGuion = sql<number>`count(*) filter (where ${guionesLimpios.id} is not null or (${transcripciones.estado} = 'listo' and not ${transcripciones.sinTraducir}))`.mapWith(Number);
  const filas = await db
    .select({ id: colecciones.id, nombre: colecciones.nombre, creador: creadores.nombre, actualizada: colecciones.updatedAt, videos: count(coleccionesVideos.externalId), conGuion })
    .from(colecciones)
    .leftJoin(creadores, eq(creadores.id, colecciones.creadorId))
    .leftJoin(coleccionesVideos, eq(coleccionesVideos.coleccionId, colecciones.id))
    .leftJoin(guionesLimpios, suLimpio)
    .leftJoin(transcripciones, suTranscripcion)
    .where(and(
      alcance,
      eq(colecciones.activo, pedido.ver !== "archivadas"),
      pedido.creador === SIN_CREADOR ? isNull(colecciones.creadorId) : creadorId ? eq(colecciones.creadorId, creadorId) : undefined,
      pedido.q?.trim() ? casaSinTildes(colecciones.nombre, pedido.q.trim()) : undefined,
    ))
    .groupBy(colecciones.id, creadores.nombre)
    .orderBy(desc(colecciones.updatedAt), asc(colecciones.id))
    .limit(COLECCIONES_POR_LISTA + 1);
  return { colecciones: filas.slice(0, COLECCIONES_POR_LISTA), hayMas: filas.length > COLECCIONES_POR_LISTA, creadores: activos(visibles) };
}

/** Nulo si no existe o es de un creador que no ve. */
export async function cargarColeccion(db: Db, { userId, rol, coleccionId, video }: Quien & { coleccionId: string; video?: string }): Promise<ColeccionVista | null> {
  if (!esIdOpaco(coleccionId)) return null;
  const actor = { id: userId, rol };
  const [visibles, alcance] = await Promise.all([creadoresVisibles(actor, db), alcanceDeColecciones(db, actor)]);
  const [coleccion] = await db.select().from(colecciones).where(and(eq(colecciones.id, coleccionId), alcance));
  if (!coleccion) return null;

  const filas = await db
    .select({
      red: coleccionesVideos.red,
      externalId: coleccionesVideos.externalId,
      url: coleccionesVideos.url,
      titulo: videosReferentes.titulo,
      referente: videosReferentes.referente,
      // Una letra de más: así se sabe si el guion sigue.
      comienzo: sql<string | null>`left(coalesce(${guionesLimpios.texto}, ${transcripciones.guion}), ${LETRAS_DEL_COMIENZO + 1})`,
      limpioId: guionesLimpios.id,
      estado: transcripciones.estado,
      sinTraducir: transcripciones.sinTraducir,
      enGuiones: coleccion.creadorId
        ? sql<boolean>`exists (select 1 from ${guiones} where ${guiones.creadorId} = ${coleccion.creadorId} and ${guiones.videoRed} = ${coleccionesVideos.red} and ${guiones.videoExternalId} = ${coleccionesVideos.externalId})`
        : sql<boolean>`false`,
      grabado: sql<boolean>`${videosGrabados.id} is not null`,
    })
    .from(coleccionesVideos)
    .leftJoin(videosReferentes, suFicha)
    .leftJoin(guionesLimpios, suLimpio)
    .leftJoin(transcripciones, suTranscripcion)
    .leftJoin(videosGrabados, and(eq(videosGrabados.red, coleccionesVideos.red), eq(videosGrabados.externalId, coleccionesVideos.externalId)))
    .where(eq(coleccionesVideos.coleccionId, coleccion.id))
    .orderBy(asc(coleccionesVideos.agregadoEn), asc(coleccionesVideos.red), asc(coleccionesVideos.externalId));

  const videos = filas.map(({ limpioId, estado, sinTraducir, ...fila }) => ({
    ...fila,
    comienzo: fila.comienzo && recortar(fila.comienzo, LETRAS_DEL_COMIENZO),
    clave: claveDeVideo(fila),
    estado: estadoDelVideo({ limpio: limpioId !== null, transcripcion: estado && { estado, sinTraducir: sinTraducir ?? false } }),
  }));
  const elegido = videos.find((uno) => uno.clave === video);
  const [textos] = elegido
    ? await db
      .select({ limpio: guionesLimpios.texto, crudo: transcripciones.guion })
      .from(coleccionesVideos)
      .leftJoin(guionesLimpios, suLimpio)
      .leftJoin(transcripciones, suTranscripcion)
      .where(and(eq(coleccionesVideos.coleccionId, coleccion.id), eq(coleccionesVideos.red, elegido.red), eq(coleccionesVideos.externalId, elegido.externalId)))
    : [];
  const creador = visibles.find((uno) => uno.id === coleccion.creadorId);
  return {
    id: coleccion.id,
    nombre: coleccion.nombre,
    activo: coleccion.activo,
    creador: creador ? { id: creador.id, nombre: creador.nombre } : null,
    videos,
    abierto: elegido && textos ? { ...elegido, ...textos } : null,
    creadores: activos(visibles),
  };
}
