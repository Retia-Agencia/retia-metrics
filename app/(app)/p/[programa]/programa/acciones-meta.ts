"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { esRolValido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { activarCuenta, desactivarCuenta, vincularCuenta, type ActorDeCuentaMeta } from "@/lib/catalogo/meta";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";

export type ResultadoCuentaMeta =
  | { ok: true }
  | { ok: false; error: string; status: number };

async function ejecutar(
  operacion: (actor: ActorDeCuentaMeta) => Promise<unknown>,
): Promise<ResultadoCuentaMeta> {
  try {
    const session = await requireRole("gerente");
    const rol = await rolDeVista(session);
    if (!esRolValido(rol)) throw new ErrorDeApp("No autorizado.", 403);
    await operacion({ id: session.user.id, rol });
    revalidatePath("/p/[programa]/programa", "page");
    return { ok: true };
  } catch (error) {
    if (error instanceof ErrorDeApp) {
      return { ok: false, error: error.message, status: error.status };
    }
    console.error("[cuentas-meta] error no controlado", error);
    return { ok: false, error: "Error interno.", status: 500 };
  }
}

export async function vincularCuentaMetaAccion(
  programaId: string,
  idMeta: string,
): Promise<ResultadoCuentaMeta> {
  return ejecutar((actor) => vincularCuenta(db, actor, programaId, idMeta));
}

export async function activarCuentaMetaAccion(
  programaId: string,
  id: string,
): Promise<ResultadoCuentaMeta> {
  return ejecutar((actor) => activarCuenta(db, actor, programaId, id));
}

export async function desactivarCuentaMetaAccion(
  programaId: string,
  id: string,
): Promise<ResultadoCuentaMeta> {
  return ejecutar((actor) => desactivarCuenta(db, actor, programaId, id));
}
