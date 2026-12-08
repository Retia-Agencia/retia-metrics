"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/guards";
import { esRolValido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import {
  desactivarTramoDePlan,
  guardarTramoDePlan,
  type EntradaTramoDePlan,
} from "@/lib/catalogo/plan-inversion";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";

/**
 * Las acciones del plan de inversión diario (417) en Programa › Ventas. La reja es del servidor: la sesión (con la reja
 * de solo lectura de «ver como») y, adentro de `lib/catalogo/plan-inversion.ts`, `manejaPauta` sobre el rol de VISTA y
 * el alcance del programa. El actor sale de la sesión, nunca del input; el programa y la moneda los resuelve `lib/`.
 * La pantalla se refresca con `router.refresh()`; aquí se invalida el Hub, que pinta la tabla de Pauta.
 */

export type ResultadoAccionPlan = { ok: true } | { ok: false; error: string };

async function actorDeLaSesion() {
  const session = await requireSession();
  const rol = await rolDeVista(session);
  if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
  return { id: session.user.id, rol, alcanceLimitado: session.user.alcanceLimitado };
}

async function responder(fn: () => Promise<unknown>): Promise<ResultadoAccionPlan> {
  try {
    await fn();
    revalidatePath("/p/[programa]/hub", "page");
    return { ok: true };
  } catch (error) {
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[programa/plan-inversion] error no controlado", error);
    return { ok: false, error: "Error interno." };
  }
}

export async function guardarTramoDePlanAccion(
  programaId: string,
  input: EntradaTramoDePlan & { id?: string },
): Promise<ResultadoAccionPlan> {
  return responder(async () => guardarTramoDePlan(db, await actorDeLaSesion(), programaId, input));
}

export async function desactivarTramoDePlanAccion(programaId: string, id: string): Promise<ResultadoAccionPlan> {
  return responder(async () => desactivarTramoDePlan(db, await actorDeLaSesion(), programaId, id));
}
