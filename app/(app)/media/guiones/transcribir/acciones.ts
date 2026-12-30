"use server";

import { db } from "@/lib/db";
import { empujarTranscripciones } from "@/lib/media/empujar-transcripciones";
import type { ActorDeMedia } from "@/lib/media/piezas";
import type { Revision } from "@/lib/media/tandas-de-links";
import { abandonarVideo, reintentarTanda, reintentarVideo, renombrarTanda, revisarLinks, transcribirLinks } from "@/lib/media/transcribir-links";
import { conRol, DE_MEDIA, escribirConRol } from "../../con-rol";

/** Transcribir links. El rol se exige en cada acción; las reglas viven en `lib/media/transcribir-links.ts`. */
export type ResultadoDeTranscribir<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function escribir(fn: (actor: ActorDeMedia) => Promise<void>): Promise<ResultadoDeTranscribir> {
  const resultado = await escribirConRol(DE_MEDIA, fn);
  return resultado.ok ? { ok: true } : resultado;
}

export async function revisarLinksAccion(texto: string): Promise<ResultadoDeTranscribir<{ revision: Revision }>> {
  const resultado = await conRol(DE_MEDIA, (actor) => revisarLinks(actor, texto, db));
  return resultado.ok ? { ok: true, revision: resultado.valor } : resultado;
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
