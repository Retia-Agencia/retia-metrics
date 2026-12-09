import { and, eq } from "drizzle-orm";
import { abreFichaDeDeal } from "@/lib/auth/alcance-deals";
import { programaDeLaFichaPorId, programaEnAlcance } from "@/lib/auth/alcance";
import { programaOperativo, type ActorDeOperacion } from "@/lib/auth/operacion";
import { abonos, calls, deals } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { incluyendoAnulados } from "@/lib/queries/vigente";

/**
 * Qué se pregunta del programa de la fila (ADR 0149):
 * - `"operacion"` (por defecto): el programa operativo (`programaOperativo`), para toda acción de
 *   trabajar leads, de la app o del MCP. Quien entra solo por «Opera como closer» necesita además
 *   su membresía activa; gerente, closer y developer no leen nada más que el alcance.
 * - `"alcance"`: solo el alcance de la sesión (programas visibles, activos). Para el onboarding, que el customer
 *   success sin la capacidad abre por su rol (`ROLES_ONBOARDING`) y no por la operación (ADR 0150).
 * - `"ficha"`: la puerta de la pestaña Programa (`programaDeLaFichaPorSlug`): el alcance, y además los programas
 *   inactivos para quien administra (ADR 0150).
 */
export type PuertaDelPrograma = "operacion" | "alcance" | "ficha";

async function exigirPrograma(db: Db, actor: ActorDeOperacion, programId: string | undefined, puerta: PuertaDelPrograma) {
  const puede = programId != null && (puerta === "operacion"
    ? await programaOperativo(db, actor, programId)
    : puerta === "ficha"
      ? (await programaDeLaFichaPorId(actor.userId, actor.rol, programId, db)) != null
      : await programaEnAlcance(actor.userId, actor.rol, programId, db));
  if (!puede) throw new ErrorDeApp("No existe el deal.", 404);
}

export async function exigirDealVisible(db: Db, actor: ActorDeOperacion, dealId: string, puerta: PuertaDelPrograma = "operacion"): Promise<{ programId: string }> {
  const [fila] = await db.select({ programId: deals.programId }).from(deals)
    .where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  await exigirPrograma(db, actor, fila?.programId, puerta);
  return fila!;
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
