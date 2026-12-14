import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { mcpVistasPrevias } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";

const DIEZ_MINUTOS_MS = 10 * 60 * 1000;

export async function guardarVistaPrevia(db: Db, entrada: {
  tokenId: string;
  userId: string;
  programId: string;
  accion: string;
  argumentos: unknown;
  huellas: unknown;
  vistaPrevia: unknown;
}): Promise<{ id: string; venceEn: Date }> {
  const venceEn = new Date(Date.now() + DIEZ_MINUTOS_MS);
  const [insertada] = await db.insert(mcpVistasPrevias).values({ ...entrada, venceEn }).returning();
  const fila = insertada ? { id: insertada.id, venceEn: insertada.venceEn } : undefined;
  if (!fila) throw new Error("No se pudo guardar la vista previa del MCP.");
  return fila;
}

export async function tomarVistaPrevia(db: Db, entrada: { id: string; tokenId: string }) {
  const [fila] = await db.update(mcpVistasPrevias).set({ confirmadaEn: sql`now()` }).where(and(
    eq(mcpVistasPrevias.id, entrada.id),
    eq(mcpVistasPrevias.tokenId, entrada.tokenId),
    isNull(mcpVistasPrevias.confirmadaEn),
    gt(mcpVistasPrevias.venceEn, sql`now()`),
  )).returning();
  if (!fila) {
    throw new ErrorDeApp("Esa vista previa ya se usó, venció o no es de esta conexión. Prepárala de nuevo.", 409);
  }
  return fila;
}

export async function leerVistaPreviaConfirmada(db: Db, entrada: { id: string; tokenId: string }) {
  const [fila] = await db.select().from(mcpVistasPrevias).where(and(
    eq(mcpVistasPrevias.id, entrada.id),
    eq(mcpVistasPrevias.tokenId, entrada.tokenId),
    isNotNull(mcpVistasPrevias.confirmadaEn),
  ));
  return fila ?? null;
}

/** Para deshacer un lote: la persona puede haber reconectado su IA, así que basta con que sea suya, por cualquier conexión. */
export async function leerVistaPreviaConfirmadaDelUsuario(db: Db, entrada: { id: string; userId: string }) {
  const [fila] = await db.select().from(mcpVistasPrevias).where(and(
    eq(mcpVistasPrevias.id, entrada.id),
    eq(mcpVistasPrevias.userId, entrada.userId),
    isNotNull(mcpVistasPrevias.confirmadaEn),
  ));
  return fila ?? null;
}

const resultadoGuardado = sql`coalesce(${mcpVistasPrevias.resultado}, '[]'::jsonb)`;

/** Agrega el resultado de una fila; si ya tenía uno, este lo reemplaza al leerlo. */
export async function anotarFila(db: Db, id: string, fila: unknown): Promise<void> {
  await db.update(mcpVistasPrevias).set({ resultado: sql`${resultadoGuardado} || ${JSON.stringify([fila])}::jsonb` })
    .where(eq(mcpVistasPrevias.id, id));
}

/**
 * Agrega el resultado solo si la fila no tiene uno. La condición va en el UPDATE: si el «aplicada» de esa fila está a mitad
 * de su COMMIT, Postgres espera y la vuelve a revisar; una lectura aparte no lo vería y taparía un cambio que sí quedó.
 */
export async function anotarFilaSinResultado(db: Db, id: string, fila: { objetivo_id: string; estado: string }): Promise<void> {
  const deEstaFila = JSON.stringify([{ objetivo_id: fila.objetivo_id }]);
  await db.update(mcpVistasPrevias).set({ resultado: sql`${resultadoGuardado} || ${JSON.stringify([fila])}::jsonb` })
    .where(and(eq(mcpVistasPrevias.id, id), sql`not ${resultadoGuardado} @> ${deEstaFila}::jsonb`));
}

/** Por objetivo, la última anotación de cada fila, en el orden en que se anotó la primera: el orden en que se aplicaron. */
export function resultadosPorFila<T extends { objetivo_id: string }>(resultado: unknown, fila: z.ZodType<T>): Map<string, T> {
  const filas = (Array.isArray(resultado) ? resultado : []).flatMap((cruda) => {
    const valida = fila.safeParse(cruda);
    return valida.success ? [valida.data] : [];
  });
  return new Map(filas.map((valida) => [valida.objetivo_id, valida]));
}
