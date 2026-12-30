"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { esRolValido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";
import { guardarDocumento, guionesParaComparar, type EntradaDocumento } from "@/lib/media/documento-de-guiones";
import type { GuionExistente } from "@/lib/media/guiones-repetidos";
import type { ActorDeMedia } from "@/lib/media/piezas";

/** Pegar el documento de guiones en una grabación. Solo media y gerencia: audiovisual y editor no ven guiones. */

async function conRolDeMedia<T>(fn: (actor: ActorDeMedia) => Promise<T>): Promise<{ ok: true; valor: T } | { ok: false; error: string }> {
  try {
    const session = await requireRole("media", "gerente");
    const rol = await rolDeVista(session);
    if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
    return { ok: true, valor: await fn({ id: session.user.id, rol }) };
  } catch (error) {
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[grabaciones] error no controlado", error);
    return { ok: false, error: "Error interno." };
  }
}

export async function guionesParaCompararAccion(grabacionId: string): Promise<{ ok: true; existentes: GuionExistente[] } | { ok: false; error: string }> {
  const resultado = await conRolDeMedia((actor) => guionesParaComparar(actor, grabacionId, db));
  return resultado.ok ? { ok: true, existentes: resultado.valor } : resultado;
}

export async function guardarDocumentoAccion(grabacionId: string, entrada: EntradaDocumento): Promise<{ ok: true } | { ok: false; error: string }> {
  const resultado = await conRolDeMedia((actor) => guardarDocumento(actor, grabacionId, entrada, db));
  if (!resultado.ok) return resultado;
  for (const ruta of ["/media", "/media/inicio", "/media/grabaciones", "/media/guiones/por-grabar"]) revalidatePath(ruta);
  revalidatePath("/media/grabaciones/[id]", "page");
  return { ok: true };
}
