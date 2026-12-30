"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { loQueSeOyo, pedirCruce } from "@/lib/media/cruce-de-crudo";
import { empujarCruces } from "@/lib/media/empujar-colas";
import type { TomaHallada } from "@/lib/media/hallazgos-del-cruce";
import { conRol, DE_MEDIA, leerConRol } from "../con-rol";

/** Buscar los guiones en el audio de un crudo y leer lo que se oyó en una toma. Marcar qué se grabó va en `acciones.ts`. */

export async function buscarEnElAudioAccion(crudoId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const resultado = await conRol(DE_MEDIA, (actor) => pedirCruce(actor, crudoId, db));
  if (!resultado.ok) return resultado;
  empujarCruces();
  revalidatePath("/media/grabaciones/[id]", "page");
  return { ok: true };
}

export async function loQueSeOyoAccion(
  crudoId: string,
  guionId: string,
  toma: Pick<TomaHallada, "videoId" | "desdeSeg" | "hastaSeg">,
): Promise<{ ok: true; texto: string } | { ok: false; error: string }> {
  const resultado = await leerConRol(DE_MEDIA, (actor) => loQueSeOyo(actor, crudoId, guionId, toma, db));
  return resultado.ok ? { ok: true, texto: resultado.valor } : resultado;
}
