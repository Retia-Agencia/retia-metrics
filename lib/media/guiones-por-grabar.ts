import { and, asc, count, eq, inArray, isNotNull, isNull, ne, notExists, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Rol } from "@/lib/auth/roles";
import { editarConRastro } from "@/lib/crm/rastro";
import { db as dbDeLaApp } from "@/lib/db";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { changeLog, grabaciones, guiones, piezas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import type { ClaseDeGuion } from "./clases-de-guion";
import { esquemaGuion } from "./guion-de-pieza";
import type { OrigenDeGuion } from "./origenes-de-guion";
import type { PedidoDePorGrabar } from "./pestanas";
import type { GuionLibre } from "./tipos-de-grabacion";
import { creadoresVisibles, nombreDeLaPieza, validar, type ActorDeMedia } from "./piezas";

/** Los guiones que todavía no se graban, uno por video (ticket 325): leerlos, corregirlos y quitarlos. */

const GUIONES_POR_LISTA = 500;

const esquemaCambios = esquemaGuion.pick({ texto: true, clase: true }).extend({ titulo: nombreDeLaPieza });
export type CambiosDeGuion = z.input<typeof esquemaCambios>;
const idDeGuion = z.uuid("No encontramos ese guion.");

export type GuionPorGrabar = { id: string; titulo: string; clase: ClaseDeGuion; origen: OrigenDeGuion; /** Por qué no se grabó la vez pasada. */ motivo: string | null; grabacion: { id: string; fecha: string } | null };
export type GuionAbierto = GuionPorGrabar & { creador: string; texto: string; videoUrl: string | null };
export type PorGrabarVista = {
  porCreador: { id: string; nombre: string; guiones: GuionPorGrabar[] }[];
  total: number;
  hayMas: boolean;
  creadores: { id: string; nombre: string }[];
  abierto: GuionAbierto | null;
};

export const suPieza = (db: Db) => db.select({ uno: sql`1` }).from(piezas).where(and(eq(piezas.guionId, guiones.id), vigente(piezas)));

/** El que no se grabó sigue por grabar, salvo que se haya apagado «volver a proponer». */
export const siguePorGrabar = (db: Db, creadorIds: string[]) =>
  and(inArray(guiones.creadorId, creadorIds), or(isNull(guiones.motivoNoGrabado), guiones.volverAProponer), notExists(suPieza(db)));

/** Lo mismo que `quedoLibre`, en la base: se puede llevar a una grabación. */
const estaLibre = (db: Db, creadorIds: string[]) => and(siguePorGrabar(db, creadorIds), or(isNull(guiones.grabacionId), isNotNull(guiones.motivoNoGrabado)));

/** Los que caben en una grabación de una sola vez. */
export const GUIONES_POR_LLEVAR = 200;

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

export async function cargarPorGrabar(db: Db, { userId, rol, pedido }: { userId: string; rol: Rol; pedido: PedidoDePorGrabar }): Promise<PorGrabarVista> {
  const visibles = await creadoresVisibles({ id: userId, rol }, db);
  const elegido = visibles.find((creador) => creador.id === pedido.creador);
  const deQuien = elegido ? [elegido] : visibles;
  const opciones = visibles.filter((creador) => creador.activo).map(({ id, nombre }) => ({ id, nombre }));
  const porGrabar = siguePorGrabar(db, deQuien.map((creador) => creador.id));
  const campos = {
    id: guiones.id, creadorId: guiones.creadorId, titulo: guiones.titulo, clase: guiones.clase, origen: guiones.origen, motivo: guiones.motivoNoGrabado, grabacionId: guiones.grabacionId, fecha: grabaciones.fecha,
  };
  const abiertoId = idDeGuion.safeParse(pedido.guion).data;
  const [filas, [abierto]] = await Promise.all([
    db.select(campos).from(guiones).leftJoin(grabaciones, and(eq(grabaciones.id, guiones.grabacionId), vigente(grabaciones))).where(porGrabar).orderBy(asc(guiones.createdAt), asc(guiones.id)).limit(GUIONES_POR_LISTA + 1),
    abiertoId
      ? db.select({ ...campos, texto: guiones.texto, videoUrl: guiones.videoUrl }).from(guiones).leftJoin(grabaciones, and(eq(grabaciones.id, guiones.grabacionId), vigente(grabaciones))).where(and(porGrabar, eq(guiones.id, abiertoId)))
      : [],
  ]);
  const mostradas = filas.slice(0, GUIONES_POR_LISTA);
  const enVista = (fila: (typeof filas)[number]): GuionPorGrabar => {
    // El que no se grabó sigue atado a la grabación en que se quedó: no va para ninguna.
    return { id: fila.id, titulo: fila.titulo, clase: fila.clase, origen: fila.origen, motivo: fila.motivo, grabacion: fila.motivo === null && fila.grabacionId && fila.fecha ? { id: fila.grabacionId, fecha: fila.fecha } : null };
  };
  return {
    porCreador: deQuien.flatMap(({ id, nombre }) => {
      const suyos = mostradas.filter((fila) => fila.creadorId === id).map(enVista);
      return suyos.length === 0 ? [] : [{ id, nombre, guiones: [...suyos.filter((guion) => guion.motivo !== null), ...suyos.filter((guion) => guion.motivo === null)] }];
    }),
    total: mostradas.length,
    hayMas: filas.length > mostradas.length,
    creadores: opciones,
    abierto: abierto ? { ...enVista(abierto), texto: abierto.texto, videoUrl: abierto.videoUrl, creador: visibles.find((creador) => creador.id === abierto.creadorId)!.nombre } : null,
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
