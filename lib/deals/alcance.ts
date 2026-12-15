import { and, eq } from "drizzle-orm";
import { abreFichaDeDeal } from "@/lib/auth/alcance-deals";
import { programaDeLaFichaPorId, programaEnAlcance } from "@/lib/auth/alcance";
import { programaOperativo, type ActorDeOperacion } from "@/lib/auth/operacion";
import { abonos, calls, deals } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { incluyendoAnulados } from "@/lib/queries/vigente";

/** El único texto de «el deal no existe o no es visible»: la app y el MCP no se contradicen. */
export const DEAL_AUSENTE = "No existe el deal.";

/**
 * Qué se pregunta del programa de la fila (ADR 0149 y ADR 0119 punto 7):
 * - `"operacion"` (por defecto): el programa operativo (`programaOperativo`), para toda acción de
 *   trabajar leads, de la app o del MCP. Quien entra solo por «Opera como closer» necesita además
 *   su membresía activa; gerente, closer y developer no leen nada más que el alcance.
 * - `"alcance"`: solo el alcance de la sesión (programas visibles, activos). Para el onboarding, que el customer
 *   success sin la capacidad abre por su rol (`ROLES_ONBOARDING`) y no por la operación.
 * - `"ficha"`: la puerta de la pestaña Programa (`programaDeLaFichaPorSlug`): el alcance, y además los programas
 *   inactivos para quien administra.
 */
export type PuertaDelPrograma = "operacion" | "alcance" | "ficha";

async function exigirPrograma(db: Db, actor: ActorDeOperacion, programId: string | undefined, puerta: PuertaDelPrograma) {
  const puede = programId != null && (puerta === "operacion"
    ? await programaOperativo(db, actor, programId)
    : puerta === "ficha"
      ? (await programaDeLaFichaPorId(actor.userId, actor.rol, programId, db)) != null
      : await programaEnAlcance(actor.userId, actor.rol, programId, db));
  if (!puede) throw new ErrorDeApp(DEAL_AUSENTE, 404);
}

export async function exigirDealVisible(db: Db, actor: ActorDeOperacion, dealId: string, puerta: PuertaDelPrograma = "operacion"): Promise<{ programId: string }> {
  const [fila] = await db.select({ programId: deals.programId }).from(deals)
    .where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  if (!fila) throw new ErrorDeApp(DEAL_AUSENTE, 404);
  await exigirPrograma(db, actor, fila.programId, puerta);
  return fila;
}

/**
 * El deal existe, es de un programa que el actor opera y su ficha le abre (un closer, solo los suyos): si no, el 404 de
 * siempre, que no dice de quién es. Una sola lectura.
 */
export async function exigirDealQueAbre(db: Db, actor: ActorDeOperacion, dealId: string): Promise<{ programId: string }> {
  const [fila] = await db.select({ programId: deals.programId, ownerUserId: deals.ownerUserId }).from(deals)
    .where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  await exigirPrograma(db, actor, fila?.programId, "operacion");
  // El mismo error que un deal que no existe: distinguirlos revelaría qué deals existen.
  if (!abreFichaDeDeal(actor, fila!)) throw new ErrorDeApp(DEAL_AUSENTE, 404);
  return { programId: fila!.programId };
}

/**
 * ¿La ficha de este deal le abre a esta persona? Para ofrecer el enlace al deal que bloquea una acción
 * (ADR 0154). El programa ya lo exigió la acción: aquí solo se mira el dueño.
 */
export async function abreDealPorId(db: Db, actor: ActorDeOperacion, dealId: string): Promise<boolean> {
  const [fila] = await db.select({ ownerUserId: deals.ownerUserId }).from(deals)
    .where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  return fila != null && abreFichaDeDeal(actor, fila);
}

export async function exigirLlamadaVisible(db: Db, actor: ActorDeOperacion, callId: string, puerta: PuertaDelPrograma = "operacion"): Promise<{ programId: string; dealId: string | null }> {
  const [fila] = await db.select({ programId: calls.programId, dealId: calls.dealId }).from(calls)
    .where(and(eq(calls.id, callId), incluyendoAnulados(calls)));
  await exigirPrograma(db, actor, fila?.programId, puerta);
  return fila!;
}

export async function exigirAbonoVisible(db: Db, actor: ActorDeOperacion, abonoId: string, puerta: PuertaDelPrograma = "operacion"): Promise<{ programId: string; dealId: string }> {
  const [fila] = await db.select({ programId: abonos.programId, dealId: abonos.dealId }).from(abonos)
    .where(and(eq(abonos.id, abonoId), incluyendoAnulados(abonos)));
  await exigirPrograma(db, actor, fila?.programId, puerta);
  return fila!;
}
