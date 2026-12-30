"use server";

import { db } from "@/lib/db";
import { guardarDocumento, guionesParaComparar, type EntradaDocumento } from "@/lib/media/documento-de-guiones";
import type { GuionExistente } from "@/lib/media/guiones-repetidos";
import { conRol, DE_MEDIA, escribirConRol } from "../con-rol";

/** Pegar el documento de guiones en una grabación. Solo media y gerencia: audiovisual y editor no ven guiones. */

export async function guionesParaCompararAccion(grabacionId: string): Promise<{ ok: true; existentes: GuionExistente[] } | { ok: false; error: string }> {
  const resultado = await conRol(DE_MEDIA, (actor) => guionesParaComparar(actor, grabacionId, db));
  return resultado.ok ? { ok: true, existentes: resultado.valor } : resultado;
}

export async function guardarDocumentoAccion(grabacionId: string, entrada: EntradaDocumento): Promise<{ ok: true } | { ok: false; error: string }> {
  const resultado = await escribirConRol(DE_MEDIA, (actor) => guardarDocumento(actor, grabacionId, entrada, db));
  return resultado.ok ? { ok: true } : resultado;
}
