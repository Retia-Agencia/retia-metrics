"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { esRolValido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { fijarReglaDeComision, type EntradaReglaDeComision } from "@/lib/comision/fijar-regla";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";

/** La comisión de un closer, desde la sección Equipo del programa. La reja y las reglas viven en `fijarReglaDeComision`. */
export async function fijarReglaDeComisionAccion(
  input: EntradaReglaDeComision & { confirmaMesesCerrados: boolean },
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireRole("gerente");
    const rol = await rolDeVista(session);
    if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
    await fijarReglaDeComision(db, { id: session.user.id, rol }, input);
    revalidatePath("/p/[programa]/hub", "page");
    return { ok: true };
  } catch (error) {
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[programa/comision] error no controlado", error);
    return { ok: false, error: "Error interno." };
  }
}
