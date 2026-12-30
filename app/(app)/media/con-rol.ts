import { revalidatePath } from "next/cache";
import { requireRole, requireRoleDeLectura } from "@/lib/auth/guards";
import { esRolValido, type Rol } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { ErrorDeApp } from "@/lib/errors";
import type { ActorDeMedia } from "@/lib/media/piezas";

/**
 * Lo común de las acciones de Media. El rol se exige aquí, en el servidor; de qué creador puede tocar cada quien lo decide `lib/media/`
 * contra la base. El actor sale de la sesión y del rol de VISTA (ADR 0028), nunca del input.
 */
export const DE_MEDIA = ["media", "gerente"] as const satisfies readonly Rol[];

type Resultado<T> = { ok: true; valor: T } | { ok: false; error: string };

/** Corre algo con el rol exigido y dice qué salió mal en palabras de la persona. No refresca nada. */
export async function conRol<T>(roles: readonly Rol[], fn: (actor: ActorDeMedia) => Promise<T>, exigir: typeof requireRole = requireRole): Promise<Resultado<T>> {
  try {
    const session = await exigir(...roles);
    const rol = await rolDeVista(session);
    if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
    return { ok: true, valor: await fn({ id: session.user.id, rol }) };
  } catch (error) {
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[media] error no controlado", error);
    return { ok: false, error: "Error interno." };
  }
}

/** Para lo que no escribe: también entra quien solo mira. */
export const leerConRol = <T>(roles: readonly Rol[], fn: (actor: ActorDeMedia) => Promise<T>) => conRol(roles, fn, requireRoleDeLectura);

/** Una pieza, un guion o un creador se ve en casi todas: una sola lista evita que una pantalla se quede con lo viejo. */
const PANTALLAS = [
  "/media", "/media/inicio", "/media/guiones/colecciones", "/media/guiones/por-grabar", "/media/guiones/transcribir", "/media/grabaciones",
  "/media/edicion", "/media/parrilla", "/media/resultados", "/media/ajustes", "/edicion", "/grabaciones",
];
const FICHAS = ["/media/guiones/colecciones/[id]", "/media/grabaciones/[id]"];

/** `conRol` para lo que escribe: si salió bien, refresca las pantallas de Media. */
export async function escribirConRol<T>(roles: readonly Rol[], fn: (actor: ActorDeMedia) => Promise<T>): Promise<Resultado<T>> {
  const resultado = await conRol(roles, fn);
  if (resultado.ok) {
    for (const ruta of PANTALLAS) revalidatePath(ruta);
    for (const ruta of FICHAS) revalidatePath(ruta, "page");
  }
  return resultado;
}
