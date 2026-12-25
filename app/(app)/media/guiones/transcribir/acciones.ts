"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { esRolValido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";
import { empujarTranscripciones } from "@/lib/media/empujar-transcripciones";
import type { ActorDeMedia } from "@/lib/media/piezas";
import type { Revision } from "@/lib/media/tandas-de-links";
import { abandonarVideo, reintentarTanda, reintentarVideo, renombrarTanda, revisarLinks, transcribirLinks } from "@/lib/media/transcribir-links";

/** Transcribir links. El rol se exige en cada acción; las reglas viven en `lib/media/transcribir-links.ts`. */
export type ResultadoDeTranscribir<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function ejecutar<T extends object>(fn: (actor: ActorDeMedia) => Promise<T | void>): Promise<ResultadoDeTranscribir<T>> {
  try {
    const session = await requireRole("media", "gerente");
    const rol = await rolDeVista(session);
    if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
    const resultado = await fn({ id: session.user.id, rol });
    return { ok: true, ...resultado } as ResultadoDeTranscribir<T>;
  } catch (error) {
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[transcribir] error no controlado", error);
    return { ok: false, error: "Error interno." };
  }
}

async function escribir(fn: (actor: ActorDeMedia) => Promise<void>): Promise<ResultadoDeTranscribir> {
  return ejecutar(async (actor) => {
    await fn(actor);
    revalidatePath("/media/guiones/transcribir");
  });
}

export async function revisarLinksAccion(texto: string): Promise<ResultadoDeTranscribir<{ revision: Revision }>> {
  return ejecutar(async (actor) => ({ revision: await revisarLinks(actor, texto, db) }));
}
export async function transcribirLinksAccion(texto: string): Promise<ResultadoDeTranscribir> {
  return escribir(async (actor) => {
    await transcribirLinks(actor, texto, db);
    empujarTranscripciones();
  });
}
export async function renombrarTandaAccion(tandaId: string, nombre: string): Promise<ResultadoDeTranscribir> {
  return escribir((actor) => renombrarTanda(actor, tandaId, nombre, db));
}
export async function reintentarVideoAccion(id: string): Promise<ResultadoDeTranscribir> {
  return escribir(async (actor) => {
    await reintentarVideo(actor, id, db);
    empujarTranscripciones();
  });
}
export async function reintentarTandaAccion(tandaId: string): Promise<ResultadoDeTranscribir> {
  return escribir(async (actor) => {
    await reintentarTanda(actor, tandaId, db);
    empujarTranscripciones();
  });
}
export async function abandonarVideoAccion(id: string): Promise<ResultadoDeTranscribir> {
  return escribir((actor) => abandonarVideo(actor, id, db));
}
