import { requireRole } from "@/lib/auth/guards";
import { esRolValido, type Rol } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { ErrorDeApp } from "@/lib/errors";
import type { ActorDeMedia } from "@/lib/media/piezas";

export const DE_MEDIA = ["media", "gerente"] as const satisfies readonly Rol[];

/** Corre algo con el rol exigido y dice qué salió mal en palabras de la persona. No refresca nada. */
export async function conRol<T>(roles: readonly Rol[], fn: (actor: ActorDeMedia) => Promise<T>): Promise<{ ok: true; valor: T } | { ok: false; error: string }> {
  try {
    const session = await requireRole(...roles);
    const rol = await rolDeVista(session);
    if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
    return { ok: true, valor: await fn({ id: session.user.id, rol }) };
  } catch (error) {
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[grabaciones] error no controlado", error);
    return { ok: false, error: "Error interno." };
  }
}
