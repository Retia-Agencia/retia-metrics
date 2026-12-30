import { and, asc, count, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { tandas, transcripciones, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esIdOpaco } from "@/lib/identificadores";
import { LETRAS_DEL_COMIENZO } from "./guion-de-video";
import type { PedidoDeTranscribir } from "./pestanas";
import { nombreDeTanda, type ConteoDeTanda, type EstadoDeTranscripcion } from "./tandas-de-links";
import { NECESITA_ATENCION } from "./transcribir-links";

/** Lo que lee Media › Guiones › Transcribir. Los guiones completos solo bajan de a uno, al abrirlos. */

const TANDAS_POR_PAGINA = 20;

export type TandaVista = { id: string; titulo: string | null; nombre: string; autor: string | null; creada: Date; conteo: ConteoDeTanda };
export type VideoVista = {
  id: string;
  red: string;
  url: string;
  estado: EstadoDeTranscripcion;
  sinTraducir: boolean;
  error: string | null;
  comienzo: string | null;
};
export type GuionVista = Omit<VideoVista, "comienzo"> & { guion: string | null; idioma: string | null };
export type TranscribirVista = {
  tandas: TandaVista[];
  total: number;
  pagina: number;
  paginas: number;
  soloFallos: boolean;
  abierta: { id: string; videos: VideoVista[] } | null;
  guion: GuionVista | null;
  enCola: number;
  avisoDeLaCola: string | null;
};

const contarSi = (condicion: ReturnType<typeof sql>) => sql<number>`count(*) filter (where ${condicion})`.mapWith(Number);
const estadoEs = (estado: EstadoDeTranscripcion) => sql`${transcripciones.estado} = ${estado}`;

const DEL_VIDEO = {
  id: transcripciones.id,
  red: transcripciones.red,
  url: transcripciones.url,
  estado: transcripciones.estado,
  sinTraducir: transcripciones.sinTraducir,
  error: transcripciones.error,
};

const SIN_CONTEO: ConteoDeTanda = { total: 0, listos: 0, sinTraducir: 0, enCola: 0, sinGuion: 0, fallaron: 0, abandonados: 0 };

async function conteosPorTanda(db: Db, ids: readonly string[]): Promise<Map<string | null, ConteoDeTanda>> {
  if (ids.length === 0) return new Map();
  const filas = await db
    .select({
      tandaId: transcripciones.tandaId,
      total: count(),
      listos: contarSi(sql`${estadoEs("listo")} and not ${transcripciones.sinTraducir}`),
      sinTraducir: contarSi(sql`${estadoEs("listo")} and ${transcripciones.sinTraducir}`),
      enCola: contarSi(estadoEs("pendiente")),
      sinGuion: contarSi(estadoEs("sin_transcript")),
      fallaron: contarSi(estadoEs("fallo")),
      abandonados: contarSi(estadoEs("abandonado")),
    })
    .from(transcripciones)
    .where(inArray(transcripciones.tandaId, [...ids]))
    .groupBy(transcripciones.tandaId);
  return new Map(filas.map(({ tandaId, ...conteo }) => [tandaId, conteo]));
}

async function videosDe(db: Db, tandaId: string, soloFallos: boolean): Promise<VideoVista[]> {
  return db
    .select({ ...DEL_VIDEO, comienzo: sql<string | null>`left(${transcripciones.guion}, ${LETRAS_DEL_COMIENZO})` })
    .from(transcripciones)
    .where(and(eq(transcripciones.tandaId, tandaId), soloFallos ? NECESITA_ATENCION : undefined))
    .orderBy(asc(transcripciones.createdAt), asc(transcripciones.id));
}

async function guionDe(db: Db, id: string): Promise<GuionVista | null> {
  const [fila] = await db.select({ ...DEL_VIDEO, guion: transcripciones.guion, idioma: transcripciones.idioma }).from(transcripciones).where(eq(transcripciones.id, id));
  return fila ?? null;
}

const siEsId = (valor: string | undefined) => (valor && esIdOpaco(valor) ? valor : null);

export async function cargarTranscripciones(db: Db, pedido: PedidoDeTranscribir): Promise<TranscribirVista> {
  const soloFallos = pedido.ver === "fallos";
  const abiertaId = siEsId(pedido.tanda);
  const guionId = siEsId(pedido.guion);
  const conFallos = soloFallos
    ? inArray(tandas.id, db.selectDistinct({ id: sql<string>`${transcripciones.tandaId}` }).from(transcripciones).where(and(isNotNull(transcripciones.tandaId), NECESITA_ATENCION)))
    : undefined;

  const [[{ total }], [cola], videos, guion] = await Promise.all([
    db.select({ total: count() }).from(tandas).where(conFallos),
    // El motivo de lo que espera: el de la cuenta detenida lo tienen los videos que soltaron su reclamo.
    db
      .select({ enCola: count(), aviso: sql<string | null>`max(${transcripciones.error}) filter (where ${transcripciones.reclamadaEn} is null)` })
      .from(transcripciones)
      .where(eq(transcripciones.estado, "pendiente")),
    abiertaId ? videosDe(db, abiertaId, soloFallos) : [],
    guionId ? guionDe(db, guionId) : null,
  ]);
  const paginas = Math.max(1, Math.ceil(total / TANDAS_POR_PAGINA));
  const pagina = Math.min(paginas, Math.max(1, Math.trunc(Number(pedido.pagina)) || 1));

  const cabeceras = await db
    .select({ id: tandas.id, titulo: tandas.titulo, creada: tandas.createdAt, autor: users.nombre, correo: users.email })
    .from(tandas)
    .leftJoin(users, eq(users.id, tandas.creadaPor))
    .where(conFallos)
    .orderBy(desc(tandas.createdAt), desc(tandas.id))
    .limit(TANDAS_POR_PAGINA)
    .offset((pagina - 1) * TANDAS_POR_PAGINA);
  const conteos = await conteosPorTanda(db, cabeceras.map((tanda) => tanda.id));

  return {
    tandas: cabeceras.map(({ correo, ...tanda }) => {
      const conteo = conteos.get(tanda.id) ?? SIN_CONTEO;
      return { ...tanda, autor: tanda.autor ?? correo, nombre: nombreDeTanda(tanda.titulo, conteo.total), conteo };
    }),
    total,
    pagina,
    paginas,
    soloFallos,
    abierta: abiertaId ? { id: abiertaId, videos } : null,
    guion,
    enCola: cola.enCola,
    avisoDeLaCola: cola.aviso,
  };
}
