"use server";

import { requireRole } from "@/lib/auth/guards";
import { esRolValido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { almacenDeArchivos, confirmarArchivo } from "@/lib/archivos";
import type { TipoDePush } from "@/lib/archivos/reglas";
import type { ActorConAcceso } from "@/lib/catalogo/acceso-programa";
import { borrarPush, exigirQuienConfigura, guardarPush, pedirSubidaParaPush, prenderPush } from "@/lib/catalogo/pushes";
import { db } from "@/lib/db";
import { ErrorDeApp, ErrorDeCampo } from "@/lib/errors";
import { consultarAprobaciones, pedirAprobacion } from "@/lib/pushes/aprobacion";
import type { EntradaMensajeDePush, EntradaPush } from "@/lib/pushes/reglas";

type Fallo = { ok: false; error: string; campo?: string };

/** El alcance del programa lo exige cada función de `lib/`, que lo lee de la fila y no de lo que manda el navegador. */
async function comoQuienConfigura<T extends object>(hacer: (actor: ActorConAcceso) => Promise<T>): Promise<({ ok: true } & T) | Fallo> {
  try {
    const session = await requireRole("gerente");
    const rol = await rolDeVista(session);
    if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
    return { ok: true, ...await hacer({ id: session.user.id, rol }) };
  } catch (error) {
    if (error instanceof ErrorDeCampo) return { ok: false, error: error.message, campo: error.campo };
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[pushes] error no controlado", error instanceof Error ? error.name : typeof error);
    return { ok: false, error: "Error interno. Inténtalo de nuevo." };
  }
}

export async function pedirSubidaDePushAccion(entrada: { programId: string; tipoMime: string; bytes: number }) {
  return comoQuienConfigura((actor) => pedirSubidaParaPush(db, almacenDeArchivos(), actor, entrada));
}

export async function confirmarArchivoDePushAccion(archivoId: string) {
  return comoQuienConfigura(async (actor) => {
    const { id, tipoMime } = await confirmarArchivo(db, almacenDeArchivos(), { archivoId, actorId: actor.id, para: "pushes" });
    return { archivo: { id, tipoMime: tipoMime as TipoDePush } };
  });
}

/** Si el push se guarda pero su mensaje no llega a Meta, es un éxito con `aviso`: el mensaje queda por enviar. */
export async function guardarPushAccion(entrada: { id: string; nuevo: boolean; push: EntradaPush; mensaje: EntradaMensajeDePush | null }) {
  return comoQuienConfigura(async (actor) => {
    const { versionId } = await guardarPush(db, actor, entrada, entrada.push, entrada.mensaje);
    if (!versionId) return { enviado: false };
    try {
      await pedirAprobacion(db, almacenDeArchivos(), actor, versionId, globalThis.fetch);
      return { enviado: true };
    } catch (error) {
      return { enviado: false, aviso: error instanceof ErrorDeApp ? error.message : "Algo falló al enviarlo." };
    }
  });
}

export async function enviarMensajeARevisionAccion(versionId: string) {
  return comoQuienConfigura(async (actor) => {
    await pedirAprobacion(db, almacenDeArchivos(), actor, versionId, globalThis.fetch);
    return {};
  });
}

export async function prenderPushAccion(id: string, prendido: boolean) {
  return comoQuienConfigura(async (actor) => {
    await prenderPush(db, actor, id, prendido);
    return {};
  });
}

export async function borrarPushAccion(id: string) {
  return comoQuienConfigura((actor) => borrarPush(db, actor, id));
}

export async function actualizarAprobacionesAccion(programId: string) {
  return comoQuienConfigura(async (actor) => {
    await exigirQuienConfigura(db, actor, programId);
    await consultarAprobaciones(db, programId, globalThis.fetch);
    return {};
  });
}
