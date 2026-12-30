import { and, asc, count, desc, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import type { Rol } from "@/lib/auth/roles";
import { colecciones, coleccionesVideos, creadores, guiones, guionesLimpios, transcripciones, videosGrabados, videosReferentes } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esIdOpaco } from "@/lib/identificadores";
import { casaSinTildes } from "@/lib/busqueda-sin-tildes";
import { alcanceDeColecciones } from "./colecciones";
import { estadoDelVideo, LETRAS_DEL_COMIENZO, recortar, type EstadoDelVideo } from "./guion-de-video";
import { claveDeVideo } from "./links-de-video";
import { miniaturaQueSeVe } from "./miniatura";
import { CARTAS_POR_PAGINA, paginaDeCartas } from "./pagina-de-cartas";
import type { PedidoDeColeccion, PedidoDeColecciones } from "./pestanas";
import { creadoresVisibles } from "./piezas";

/** Lo que leen Media › Colecciones y el detalle de una, por páginas. Los guiones completos bajan de a uno, al abrirlos. */

const VIDEOS_EN_LA_PORTADA = 3;

/** En la URL, las que todavía no son de nadie. */
export const SIN_CREADOR = "ninguno";

type Opcion = { id: string; nombre: string };
export type PortadaDeVideo = { miniaturaUrl: string | null; comienzo: string | null };
export type ColeccionEnLista = { id: string; nombre: string; creador: string | null; videos: number; portada: PortadaDeVideo[] };
export type ColeccionesVista = { colecciones: ColeccionEnLista[]; total: number; pagina: number; paginas: number; creadores: Opcion[] };
export type VideoDeColeccion = {
  clave: string;
  red: string;
  externalId: string;
  url: string;
  titulo: string | null;
  referente: string | null;
  vistas: number | null;
  miniaturaUrl: string | null;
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
  /** Los de esta página. Primero los que se pueden pasar a guion. */
  videos: VideoDeColeccion[];
  total: number;
  pagina: number;
  paginas: number;
  sinTranscribir: number;
  enCola: number;
  abierto: VideoAbierto | null;
  creadores: Opcion[];
};

type Quien = { userId: string; rol: Rol };

const suLimpio = and(eq(guionesLimpios.red, coleccionesVideos.red), eq(guionesLimpios.externalId, coleccionesVideos.externalId));
const suTranscripcion = and(eq(transcripciones.red, coleccionesVideos.red), eq(transcripciones.externalId, coleccionesVideos.externalId));
const suFicha = and(eq(videosReferentes.red, coleccionesVideos.red), eq(videosReferentes.externalId, coleccionesVideos.externalId));
const suGrabado = and(eq(videosGrabados.red, coleccionesVideos.red), eq(videosGrabados.externalId, coleccionesVideos.externalId));
// Una letra de más: así se sabe si el guion sigue.
const comienzoDelGuion = sql<string | null>`left(coalesce(${guionesLimpios.texto}, ${transcripciones.guion}), ${sql.raw(String(LETRAS_DEL_COMIENZO + 1))})`;
/** En SQL, lo mismo que `sirveComoGuion`. */
const tieneGuion = sql`(${guionesLimpios.id} is not null or coalesce(${transcripciones.estado} = 'listo' and not ${transcripciones.sinTraducir}, false))`;

const activos = (filas: Awaited<ReturnType<typeof creadoresVisibles>>): Opcion[] => filas.filter((creador) => creador.activo).map(({ id, nombre }) => ({ id, nombre }));

/** Los primeros videos de cada una. Se escogen antes de leer sus textos: así no se leen los de todos. */
async function portadasDe(db: Db, ids: string[]): Promise<Map<string, PortadaDeVideo[]>> {
  if (ids.length === 0) return new Map();
  const primeros = db
    .select({
      coleccionId: coleccionesVideos.coleccionId,
      red: coleccionesVideos.red,
      externalId: coleccionesVideos.externalId,
      lugar: sql<number>`row_number() over (partition by ${coleccionesVideos.coleccionId} order by ${coleccionesVideos.agregadoEn}, ${coleccionesVideos.red}, ${coleccionesVideos.externalId})`.mapWith(Number).as("lugar"),
    })
    .from(coleccionesVideos)
    .where(inArray(coleccionesVideos.coleccionId, ids))
    .as("primeros");
  const filas = await db
    .select({ coleccionId: primeros.coleccionId, miniaturaUrl: videosReferentes.miniaturaUrl, comienzo: comienzoDelGuion })
    .from(primeros)
    .leftJoin(videosReferentes, and(eq(videosReferentes.red, primeros.red), eq(videosReferentes.externalId, primeros.externalId)))
    .leftJoin(guionesLimpios, and(eq(guionesLimpios.red, primeros.red), eq(guionesLimpios.externalId, primeros.externalId)))
    .leftJoin(transcripciones, and(eq(transcripciones.red, primeros.red), eq(transcripciones.externalId, primeros.externalId)))
    .where(lte(primeros.lugar, VIDEOS_EN_LA_PORTADA))
    .orderBy(asc(primeros.coleccionId), asc(primeros.lugar));
  const portadas = new Map<string, PortadaDeVideo[]>();
  for (const { coleccionId, miniaturaUrl, comienzo } of filas) {
    portadas.set(coleccionId, [...(portadas.get(coleccionId) ?? []), { miniaturaUrl: miniaturaQueSeVe(miniaturaUrl), comienzo: comienzo && recortar(comienzo, LETRAS_DEL_COMIENZO) }]);
  }
  return portadas;
}

export async function cargarColecciones(db: Db, { userId, rol, pedido }: Quien & { pedido: PedidoDeColecciones }): Promise<ColeccionesVista> {
  const actor = { id: userId, rol };
  const [visibles, alcance] = await Promise.all([creadoresVisibles(actor, db), alcanceDeColecciones(db, actor)]);
  const creadorId = visibles.find((creador) => creador.id === pedido.creador)?.id;
  const cuales = and(
    alcance,
    eq(colecciones.activo, pedido.ver !== "archivadas"),
    pedido.creador === SIN_CREADOR ? isNull(colecciones.creadorId) : creadorId ? eq(colecciones.creadorId, creadorId) : undefined,
    pedido.q?.trim() ? casaSinTildes(colecciones.nombre, pedido.q.trim()) : undefined,
  );
  const [{ total }] = await db.select({ total: count() }).from(colecciones).where(cuales);
  const { pagina, paginas, desde } = paginaDeCartas(total, pedido.pagina);
  const filas = await db
    .select({ id: colecciones.id, nombre: colecciones.nombre, creador: creadores.nombre, videos: count(coleccionesVideos.externalId) })
    .from(colecciones)
    .leftJoin(creadores, eq(creadores.id, colecciones.creadorId))
    .leftJoin(coleccionesVideos, eq(coleccionesVideos.coleccionId, colecciones.id))
    .where(cuales)
    .groupBy(colecciones.id, creadores.nombre)
    .orderBy(desc(colecciones.updatedAt), asc(colecciones.id))
    .limit(CARTAS_POR_PAGINA)
    .offset(desde);
  const portadas = await portadasDe(db, filas.map((fila) => fila.id));
  return { colecciones: filas.map((fila) => ({ ...fila, portada: portadas.get(fila.id) ?? [] })), total, pagina, paginas, creadores: activos(visibles) };
}

/** Nulo si no existe o es de un creador que no ve. */
export async function cargarColeccion(db: Db, { userId, rol, coleccionId, pedido }: Quien & { coleccionId: string; pedido: PedidoDeColeccion }): Promise<ColeccionVista | null> {
  if (!esIdOpaco(coleccionId)) return null;
  const actor = { id: userId, rol };
  const [visibles, alcance] = await Promise.all([creadoresVisibles(actor, db), alcanceDeColecciones(db, actor)]);
  const [coleccion] = await db.select().from(colecciones).where(and(eq(colecciones.id, coleccionId), alcance));
  if (!coleccion) return null;

  const deLaColeccion = eq(coleccionesVideos.coleccionId, coleccion.id);
  const grabado = sql<boolean>`${videosGrabados.id} is not null`;
  const enGuiones = coleccion.creadorId
    ? sql<boolean>`exists (select 1 from ${guiones} where ${guiones.creadorId} = ${coleccion.creadorId} and ${guiones.videoRed} = ${coleccionesVideos.red} and ${guiones.videoExternalId} = ${coleccionesVideos.externalId})`
    : sql<boolean>`false`;
  const leerVideos = () =>
    db
      .select({
        red: coleccionesVideos.red,
        externalId: coleccionesVideos.externalId,
        url: coleccionesVideos.url,
        titulo: videosReferentes.titulo,
        referente: videosReferentes.referente,
        vistas: videosReferentes.vistas,
        miniaturaUrl: videosReferentes.miniaturaUrl,
        comienzo: comienzoDelGuion,
        limpioId: guionesLimpios.id,
        estado: transcripciones.estado,
        sinTraducir: transcripciones.sinTraducir,
        enGuiones,
        grabado,
      })
      .from(coleccionesVideos)
      .leftJoin(videosReferentes, suFicha)
      .leftJoin(guionesLimpios, suLimpio)
      .leftJoin(transcripciones, suTranscripcion)
      .leftJoin(videosGrabados, suGrabado)
      .$dynamic();
  type Fila = Awaited<ReturnType<typeof leerVideos>>[number];
  const enVista = ({ limpioId, estado, sinTraducir, ...fila }: Fila): VideoDeColeccion => ({
    ...fila,
    miniaturaUrl: miniaturaQueSeVe(fila.miniaturaUrl),
    comienzo: fila.comienzo && recortar(fila.comienzo, LETRAS_DEL_COMIENZO),
    clave: claveDeVideo(fila),
    estado: estadoDelVideo({ limpio: limpioId !== null, transcripcion: estado && { estado, sinTraducir: sinTraducir ?? false } }),
  });

  const contar = (condicion: ReturnType<typeof sql>) => sql<number>`count(*) filter (where ${condicion})`.mapWith(Number);
  const [[conteo], abierto] = await Promise.all([
    db
      .select({
        total: count(),
        sinTranscribir: contar(sql`${guionesLimpios.id} is null and ${transcripciones.id} is null and ${videosGrabados.id} is null`),
        enCola: contar(sql`${guionesLimpios.id} is null and ${transcripciones.estado} = 'pendiente'`),
      })
      .from(coleccionesVideos)
      .leftJoin(guionesLimpios, suLimpio)
      .leftJoin(transcripciones, suTranscripcion)
      .leftJoin(videosGrabados, suGrabado)
      .where(deLaColeccion),
    abrir(pedido.video),
  ]);
  const { pagina, paginas, desde } = paginaDeCartas(conteo.total, pedido.pagina);
  const filas = await leerVideos()
    .where(deLaColeccion)
    .orderBy(
      sql`case when ${enGuiones} or ${grabado} then 2 when ${tieneGuion} then 0 else 1 end`,
      asc(coleccionesVideos.agregadoEn), asc(coleccionesVideos.red), asc(coleccionesVideos.externalId),
    )
    .limit(CARTAS_POR_PAGINA)
    .offset(desde);

  /** El de la dirección, aunque esté en otra página. */
  async function abrir(video: string | undefined): Promise<VideoAbierto | null> {
    const corte = video?.indexOf(":") ?? -1;
    if (!video || corte < 0) return null;
    const suyo = and(deLaColeccion, eq(coleccionesVideos.red, video.slice(0, corte)), eq(coleccionesVideos.externalId, video.slice(corte + 1)));
    const [[fila], [textos]] = await Promise.all([
      leerVideos().where(suyo),
      db
        .select({ limpio: guionesLimpios.texto, crudo: transcripciones.guion })
        .from(coleccionesVideos)
        .leftJoin(guionesLimpios, suLimpio)
        .leftJoin(transcripciones, suTranscripcion)
        .where(suyo),
    ]);
    return fila && textos ? { ...enVista(fila), ...textos } : null;
  }

  const creador = visibles.find((uno) => uno.id === coleccion.creadorId);
  return {
    id: coleccion.id,
    nombre: coleccion.nombre,
    activo: coleccion.activo,
    creador: creador ? { id: creador.id, nombre: creador.nombre } : null,
    videos: filas.map(enVista),
    ...conteo,
    pagina,
    paginas,
    abierto,
    creadores: activos(visibles),
  };
}
