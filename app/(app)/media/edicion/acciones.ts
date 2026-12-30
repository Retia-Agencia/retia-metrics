"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { esRolValido, type Rol } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";
import { aprobarPieza, entregarPieza, enviarAEditor, intercambiarEnCola, pedirCorreccion, type EntradaEnvio } from "@/lib/media/edicion-de-pieza";
import { guardarCapacidad, type EntradaCapacidad } from "@/lib/media/editores";
import type { ActorDeMedia } from "@/lib/media/piezas";

/**
 * Repartir, entregar y aprobar (ticket 580). El rol se exige en cada acción, y solo `entregarAccion` admite al editor; qué
 * pieza puede tocar cada quien lo decide `lib/media/` contra la base.
 */
export type ResultadoDeEdicion = { ok: true } | { ok: false; error: string };

const DE_MEDIA = ["media", "gerente"] as const satisfies readonly Rol[];

async function ejecutar(roles: readonly Rol[], fn: (actor: ActorDeMedia) => Promise<unknown>): Promise<ResultadoDeEdicion> {
  try {
    const session = await requireRole(...roles);
    const rol = await rolDeVista(session);
    if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
    await fn({ id: session.user.id, rol });
    for (const ruta of ["/media", "/media/inicio", "/media/parrilla", "/media/edicion", "/media/ajustes", "/edicion"]) revalidatePath(ruta);
    return { ok: true };
  } catch (error) {
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[edicion] error no controlado", error);
    return { ok: false, error: "Error interno." };
  }
}

export async function enviarAEditorAccion(entrada: EntradaEnvio): Promise<ResultadoDeEdicion> {
  return ejecutar(DE_MEDIA, (actor) => enviarAEditor(actor, entrada, db));
}
export async function intercambiarEnColaAccion(piezaId: string, conId: string): Promise<ResultadoDeEdicion> {
  return ejecutar(DE_MEDIA, (actor) => intercambiarEnCola(actor, piezaId, conId, db));
}
export async function entregarAccion(piezaId: string, url: string): Promise<ResultadoDeEdicion> {
  return ejecutar([...DE_MEDIA, "editor"], (actor) => entregarPieza(actor, piezaId, url, db));
}
export async function aprobarAccion(piezaId: string): Promise<ResultadoDeEdicion> {
  return ejecutar(DE_MEDIA, (actor) => aprobarPieza(actor, piezaId, db));
}
export async function pedirCorreccionAccion(piezaId: string, nota: string | null = null): Promise<ResultadoDeEdicion> {
  return ejecutar(DE_MEDIA, (actor) => pedirCorreccion(actor, piezaId, nota, db));
}
export async function guardarCapacidadAccion(entrada: EntradaCapacidad): Promise<ResultadoDeEdicion> {
  return ejecutar(DE_MEDIA, (actor) => guardarCapacidad(actor, entrada, db));
}
