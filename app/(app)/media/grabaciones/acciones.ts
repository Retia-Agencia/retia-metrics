"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { esRolValido, type Rol } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";
import {
  agendarGrabacion,
  agregarGuion,
  anularGrabacion,
  cambiarGrabacion,
  confirmarGrabacion,
  corregirCrudo,
  llevarGuiones,
  pegarCrudo,
  quitarCrudo,
  type CambiosDeGrabacion,
  type DecisionDeGuion,
  type EntradaGrabacion,
  type EntradaGuionNuevo,
} from "@/lib/media/grabaciones";
import type { ActorDeMedia } from "@/lib/media/piezas";

/**
 * Agendar, llevar guiones, pegar crudos y confirmar. El rol se exige en cada acción y solo las de los crudos admiten a
 * audiovisual; qué grabación puede tocar cada quien lo decide `lib/media/grabaciones.ts` contra la base.
 */
/** `id` solo lo llena agendar: la pantalla abre la grabación recién creada. */
export type ResultadoDeGrabacion = { ok: true; id?: string } | { ok: false; error: string };

const DE_MEDIA = ["media", "gerente"] as const satisfies readonly Rol[];
const DE_CRUDOS = [...DE_MEDIA, "audiovisual"] as const satisfies readonly Rol[];

async function ejecutar(roles: readonly Rol[], fn: (actor: ActorDeMedia) => Promise<unknown>): Promise<ResultadoDeGrabacion> {
  try {
    const session = await requireRole(...roles);
    const rol = await rolDeVista(session);
    if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
    await fn({ id: session.user.id, rol });
    // Confirmar crea piezas y corregir un link las cambia: también se ven en el Tablero, en Edición y en la cola del editor.
    for (const ruta of ["/media", "/media/inicio", "/media/ajustes", "/media/parrilla", "/media/grabaciones", "/media/edicion", "/edicion", "/grabaciones"]) revalidatePath(ruta);
    revalidatePath("/media/grabaciones/[id]", "page");
    return { ok: true };
  } catch (error) {
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[grabaciones] error no controlado", error);
    return { ok: false, error: "Error interno." };
  }
}

export async function agendarGrabacionAccion(entrada: EntradaGrabacion): Promise<ResultadoDeGrabacion> {
  let id: string | undefined;
  const resultado = await ejecutar(DE_MEDIA, async (actor) => {
    id = await agendarGrabacion(actor, entrada, db);
  });
  return resultado.ok ? { ok: true, id } : resultado;
}
export async function cambiarGrabacionAccion(id: string, entrada: CambiosDeGrabacion): Promise<ResultadoDeGrabacion> {
  return ejecutar(DE_MEDIA, (actor) => cambiarGrabacion(actor, id, entrada, db));
}
export async function anularGrabacionAccion(id: string, motivo: string): Promise<ResultadoDeGrabacion> {
  return ejecutar(DE_MEDIA, (actor) => anularGrabacion(actor, id, motivo, db));
}
export async function agregarGuionAccion(id: string, entrada: EntradaGuionNuevo): Promise<ResultadoDeGrabacion> {
  return ejecutar(DE_MEDIA, (actor) => agregarGuion(actor, id, entrada, db));
}
export async function llevarGuionesAccion(id: string, guionIds: string[]): Promise<ResultadoDeGrabacion> {
  return ejecutar(DE_MEDIA, (actor) => llevarGuiones(actor, id, guionIds, db));
}
export async function confirmarGrabacionAccion(id: string, decisiones: DecisionDeGuion[]): Promise<ResultadoDeGrabacion> {
  return ejecutar(DE_MEDIA, (actor) => confirmarGrabacion(actor, id, decisiones, db));
}
export async function pegarCrudoAccion(id: string, url: string): Promise<ResultadoDeGrabacion> {
  return ejecutar(DE_CRUDOS, (actor) => pegarCrudo(actor, id, url, db));
}
export async function corregirCrudoAccion(id: string, crudoId: string, url: string): Promise<ResultadoDeGrabacion> {
  return ejecutar(DE_CRUDOS, (actor) => corregirCrudo(actor, id, crudoId, url, db));
}
export async function quitarCrudoAccion(id: string, crudoId: string): Promise<ResultadoDeGrabacion> {
  return ejecutar(DE_CRUDOS, (actor) => quitarCrudo(actor, id, crudoId, db));
}
