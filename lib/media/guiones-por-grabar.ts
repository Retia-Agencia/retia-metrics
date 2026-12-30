import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, ne, notExists, or, sql } from "drizzle-orm";
import { z } from "zod";
import { subeCrudos, type Rol } from "@/lib/auth/roles";
import { editarConRastro } from "@/lib/crm/rastro";
import { db as dbDeLaApp } from "@/lib/db";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { changeLog, grabaciones, guiones, piezas, videosReferentes } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import type { ClaseDeGuion } from "./clases-de-guion";
import { personasActivas, type Persona } from "./equipo";
import { esquemaGuion } from "./guion-de-pieza";
import { LETRAS_DEL_COMIENZO, recortar } from "./guion-de-video";
import { miniaturaQueSeVe } from "./miniatura";
import type { OrigenDeGuion } from "./origenes-de-guion";
import { CARTAS_POR_PAGINA, paginaDeCartas } from "./pagina-de-cartas";
import type { PedidoDePorGrabar } from "./pestanas";
import { GUIONES_POR_LLEVAR, type GuionLibre } from "./tipos-de-grabacion";
import { creadoresVisibles, nombreDeLaPieza, validar, type ActorDeMedia } from "./piezas";

/** Los guiones que todavía no se graban, uno por video (ticket 325): leerlos, corregirlos y quitarlos. */

const GRABACIONES_PARA_LLEVAR = 100;

const esquemaCambios = esquemaGuion.pick({ texto: true, clase: true }).extend({ titulo: nombreDeLaPieza });
export type CambiosDeGuion = z.input<typeof esquemaCambios>;
export const idDeGuion = z.uuid("No encontramos ese guion.");

export type GuionPorGrabar = {
  id: string;
  titulo: string;
  creadorId: string;
  creador: string;
  clase: ClaseDeGuion;
  origen: OrigenDeGuion;
  miniaturaUrl: string | null;
  comienzo: string;
  /** Por qué no se grabó la vez pasada. */
  motivo: string | null;
  /** La grabación en que se quedó sin grabar: a esa no se puede volver a llevar. */
  faltoEn: string | null;
  grabacion: { id: string; fecha: string } | null;
};
export type GuionAbierto = GuionPorGrabar & { texto: string; videoUrl: string | null };
type GrabacionProxima = { id: string; creadorId: string; fecha: string };
export type PorGrabarVista = {
  /** Los de esta página: los que se quedaron sin grabar, los que no van en ninguna grabación (el más nuevo primero) y los que ya van en una. */
  guiones: GuionPorGrabar[];
  total: number;
  pagina: number;
  paginas: number;
  creadores: { id: string; nombre: string }[];
  /** A las que se puede llevar un guion, de la más cercana a la más lejana. */
  proximas: GrabacionProxima[];
  /** Quién puede grabar, para agendar sin salir de aquí. */
  audiovisuales: Persona[];
  abierto: GuionAbierto | null;
};

/** Cómo empieza el guion, sin traerlo entero. Con una letra de más: así `recortar` sabe si sigue. */
export const comienzoDelTexto = sql<string>`left(${guiones.texto}, ${sql.raw(String(LETRAS_DEL_COMIENZO + 1))})`;

export const suPieza = (db: Db) => db.select({ uno: sql`1` }).from(piezas).where(and(eq(piezas.guionId, guiones.id), vigente(piezas)));

/** El que no se grabó sigue por grabar, salvo que se haya apagado «volver a proponer». */
export const siguePorGrabar = (db: Db, creadorIds: string[]) =>
  and(inArray(guiones.creadorId, creadorIds), or(isNull(guiones.motivoNoGrabado), guiones.volverAProponer), notExists(suPieza(db)));

/** Lo mismo que `quedoLibre`, en la base: se puede llevar a una grabación. */
const estaLibre = (db: Db, creadorIds: string[]) => and(siguePorGrabar(db, creadorIds), or(isNull(guiones.grabacionId), isNotNull(guiones.motivoNoGrabado)));

/** Los libres de un creador; primero, los que se quedaron sin grabar. A la grabación en que faltaron no se le ofrecen: ahí se cambia lo que pasó. */
export async function guionesLibres(db: Db, creadorId: string, grabacionId?: string): Promise<GuionLibre[]> {
  return db
    .select({ id: guiones.id, titulo: guiones.titulo, motivo: guiones.motivoNoGrabado })
    .from(guiones)
    .where(and(estaLibre(db, [creadorId]), grabacionId ? or(isNull(guiones.grabacionId), ne(guiones.grabacionId, grabacionId)) : undefined))
    .orderBy(asc(isNull(guiones.motivoNoGrabado)), asc(guiones.createdAt), asc(guiones.id))
    .limit(GUIONES_POR_LLEVAR);
}

/** Los que se le pueden llevar a una grabación nueva de ese creador, si quien pregunta lo ve. */
export async function guionesParaAgendar(actor: ActorDeMedia, creadorId: string, db: Db = dbDeLaApp): Promise<GuionLibre[]> {
  const creador = (await creadoresVisibles(actor, db)).find(({ id }) => id === creadorId);
  if (!creador) throw new ErrorDeApp("No existe el creador.", 404);
  return guionesLibres(db, creador.id);
}

/** Cuántos libres tiene cada creador. El que no tiene no sale. */
export async function contarGuionesLibres(db: Db, creadorIds: string[]): Promise<Map<string, number>> {
  const filas = await db.select({ creadorId: guiones.creadorId, n: count() }).from(guiones).where(estaLibre(db, creadorIds)).groupBy(guiones.creadorId);
  return new Map(filas.map(({ creadorId, n }) => [creadorId, n]));
}

export async function cargarPorGrabar(db: Db, { userId, rol, pedido, hoy }: { userId: string; rol: Rol; pedido: PedidoDePorGrabar; hoy: string }): Promise<PorGrabarVista> {
  const visibles = await creadoresVisibles({ id: userId, rol }, db);
  const elegido = visibles.find((creador) => creador.id === pedido.creador);
  const deQuien = (elegido ? [elegido] : visibles).map((creador) => creador.id);
  const porGrabar = siguePorGrabar(db, deQuien);
  const campos = {
    id: guiones.id,
    creadorId: guiones.creadorId,
    titulo: guiones.titulo,
    clase: guiones.clase,
    origen: guiones.origen,
    miniaturaUrl: videosReferentes.miniaturaUrl,
    comienzo: comienzoDelTexto,
    motivo: guiones.motivoNoGrabado,
    grabacionId: guiones.grabacionId,
    fecha: grabaciones.fecha,
  };
  const suFicha = and(eq(videosReferentes.red, guiones.videoRed), eq(videosReferentes.externalId, guiones.videoExternalId));
  const abiertoId = idDeGuion.safeParse(pedido.guion).data;
  const [[{ total }], proximas, [abierto], audiovisuales] = await Promise.all([
    db.select({ total: count() }).from(guiones).where(porGrabar),
    db
      .select({ id: grabaciones.id, creadorId: grabaciones.creadorId, fecha: grabaciones.fecha })
      .from(grabaciones)
      .where(and(vigente(grabaciones), inArray(grabaciones.creadorId, deQuien), gte(grabaciones.fecha, hoy)))
      .orderBy(asc(grabaciones.fecha), asc(grabaciones.id))
      .limit(GRABACIONES_PARA_LLEVAR),
    abiertoId
      ? db.select({ ...campos, texto: guiones.texto, videoUrl: guiones.videoUrl }).from(guiones).leftJoin(grabaciones, and(eq(grabaciones.id, guiones.grabacionId), vigente(grabaciones))).leftJoin(videosReferentes, suFicha).where(and(porGrabar, eq(guiones.id, abiertoId)))
      : [],
    personasActivas(db, subeCrudos),
  ]);
  const { pagina, paginas, desde } = paginaDeCartas(total, pedido.pagina);
  const filas = await db
    .select(campos)
    .from(guiones)
    .leftJoin(grabaciones, and(eq(grabaciones.id, guiones.grabacionId), vigente(grabaciones)))
    .leftJoin(videosReferentes, suFicha)
    .where(porGrabar)
    .orderBy(sql`case when ${guiones.motivoNoGrabado} is not null then 0 when ${grabaciones.id} is null then 1 else 2 end`, desc(guiones.createdAt), asc(guiones.id))
    .limit(CARTAS_POR_PAGINA)
    .offset(desde);
  const nombreDe = new Map(visibles.map((creador) => [creador.id, creador.nombre]));
  const enVista = ({ grabacionId, fecha, ...fila }: (typeof filas)[number]): GuionPorGrabar => ({
    ...fila,
    creador: nombreDe.get(fila.creadorId)!,
    miniaturaUrl: miniaturaQueSeVe(fila.miniaturaUrl),
    comienzo: recortar(fila.comienzo, LETRAS_DEL_COMIENZO),
    // El que no se grabó sigue atado a la grabación en que se quedó: no va para ninguna.
    faltoEn: fila.motivo === null ? null : grabacionId,
    grabacion: fila.motivo === null && grabacionId && fecha ? { id: grabacionId, fecha } : null,
  });
  return {
    guiones: filas.map(enVista),
    total,
    pagina,
    paginas,
    creadores: visibles.filter((creador) => creador.activo).map(({ id, nombre }) => ({ id, nombre })),
    proximas,
    audiovisuales,
    abierto: abierto ? { ...enVista(abierto), texto: abierto.texto, videoUrl: abierto.videoUrl } : null,
  };
}

/** El guion bloqueado, si es de un creador que ve. Con pieza ya no se toca aquí: se corrige desde ella. */
async function tomarSinGrabar(tx: Db, actor: ActorDeMedia, id: string) {
  const visibles = await creadoresVisibles(actor, tx);
  const [guion] = await tx
    .select()
    .from(guiones)
    .where(and(eq(guiones.id, id), inArray(guiones.creadorId, visibles.map((creador) => creador.id))))
    .for("no key update");
  if (!guion) throw new ErrorDeApp("No encontramos ese guion. Recarga la página.", 404);
  // Después de bloquear: así ve la pieza que otra persona acaba de crear al confirmar la grabación.
  const suyas = await tx.select({ anuladoEn: piezas.anuladoEn }).from(piezas).where(and(eq(piezas.guionId, guion.id), incluyendoAnulados(piezas)));
  if (suyas.some((pieza) => pieza.anuladoEn === null)) throw new ErrorDeApp("Ese guion ya se grabó: cámbialo desde su pieza.", 422);
  return { guion, tuvoPieza: suyas.length > 0 };
}

export async function corregirGuion(actor: ActorDeMedia, id: string, cambios: CambiosDeGuion, db: Db = dbDeLaApp): Promise<void> {
  const guionId = validar(idDeGuion, id);
  const datos = validar(esquemaCambios, cambios);
  await enTransaccion(db, async (tx) => {
    const { guion } = await tomarSinGrabar(tx, actor, guionId);
    await editarConRastro({ db: tx, tabla: guiones, nombreTabla: "guiones", actorId: actor.id, etiqueta: guion.titulo }, guion.id, datos);
  });
}

/** Solo uno que nunca se llevó a grabar. El texto queda en la bitácora. */
export async function quitarGuion(actor: ActorDeMedia, id: string, db: Db = dbDeLaApp): Promise<void> {
  const guionId = validar(idDeGuion, id);
  await enTransaccion(db, async (tx) => {
    const { guion, tuvoPieza } = await tomarSinGrabar(tx, actor, guionId);
    if (guion.grabacionId || tuvoPieza) throw new ErrorDeApp("Ese guion ya se llevó a una grabación y no se puede quitar.", 422);
    await tx.insert(changeLog).values({
      tabla: "guiones", registroId: guion.id, etiqueta: guion.titulo, campo: "borrado", valorAnterior: guion.texto, valorNuevo: null, origen: "app", userId: actor.id,
    });
    await tx.delete(guiones).where(eq(guiones.id, guion.id));
  });
}
