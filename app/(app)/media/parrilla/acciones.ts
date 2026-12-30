"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { esRolValido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";
import { activarTipo, borrarTipo, crearTipo, editarTipo, type EntradaTipo } from "@/lib/media/catalogo-de-tipos";
import { asignarEncargado } from "@/lib/media/creadores";
import { cambiarCadaSemana, cambiarUnDia, guardarNorma, quitarCambioDeUnDia, quitarNorma, retomarNorma, type EntradaCadaSemana, type EntradaCambio, type EntradaNorma } from "@/lib/media/normas";
import type { ActorDeMedia } from "@/lib/media/piezas";
import { moverAEspacio, pasarAlProximoEspacio, type Destino } from "@/lib/media/publicacion-de-pieza";
import { guardarReglas, type ReglasDeParrilla } from "@/lib/media/reglas-de-parrilla";

/**
 * La parrilla: sus espacios y normas (ticket 334) y en cuál sale cada pieza (ticket 326). El rol se exige en cada acción; de qué creador puede tocar cada quien
 * decide `lib/media/` contra la base.
 */
export type ResultadoDeParrilla = { ok: true } | { ok: false; error: string };

async function ejecutar(fn: (actor: ActorDeMedia) => Promise<unknown>): Promise<ResultadoDeParrilla> {
  const r = await conDato(fn);
  return r.ok ? { ok: true } : r;
}

async function conDato<T>(fn: (actor: ActorDeMedia) => Promise<T>): Promise<{ ok: true; dato: T } | { ok: false; error: string }> {
  try {
    const session = await requireRole("media", "gerente");
    const rol = await rolDeVista(session);
    if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
    const dato = await fn({ id: session.user.id, rol });
    for (const ruta of ["/media", "/media/inicio", "/media/parrilla", "/media/edicion", "/media/ajustes"]) revalidatePath(ruta);
    return { ok: true, dato };
  } catch (error) {
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[parrilla] error no controlado", error);
    return { ok: false, error: "Error interno." };
  }
}

export async function guardarNormaAccion(entrada: EntradaNorma): Promise<ResultadoDeParrilla> {
  return ejecutar((actor) => guardarNorma(actor, entrada, db));
}
export async function retomarNormaAccion(id: string, desde: string): Promise<ResultadoDeParrilla> {
  return ejecutar((actor) => retomarNorma(actor, id, desde, db));
}
export async function quitarNormaAccion(id: string): Promise<ResultadoDeParrilla> {
  return ejecutar((actor) => quitarNorma(actor, id, db));
}
export async function cambiarUnDiaAccion(entrada: EntradaCambio): Promise<ResultadoDeParrilla> {
  return ejecutar((actor) => cambiarUnDia(actor, entrada, db));
}
export async function cambiarCadaSemanaAccion(entrada: EntradaCadaSemana): Promise<ResultadoDeParrilla> {
  return ejecutar((actor) => cambiarCadaSemana(actor, entrada, db));
}
export async function quitarCambioDeUnDiaAccion(id: string): Promise<ResultadoDeParrilla> {
  return ejecutar((actor) => quitarCambioDeUnDia(actor, id, db));
}
export async function guardarReglasAccion(entrada: ReglasDeParrilla): Promise<ResultadoDeParrilla> {
  return ejecutar((actor) => guardarReglas(actor, entrada, db));
}
export async function asignarEncargadoAccion(creadorId: string, encargadoId: string | null): Promise<ResultadoDeParrilla> {
  return ejecutar((actor) => asignarEncargado(actor, creadorId, encargadoId, db));
}
export async function crearTipoAccion(entrada: EntradaTipo): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const r = await conDato((actor) => crearTipo(actor, entrada, db));
  return r.ok ? { ok: true, id: r.dato } : r;
}
export async function editarTipoAccion(id: string, entrada: EntradaTipo): Promise<ResultadoDeParrilla> {
  return ejecutar((actor) => editarTipo(actor, id, entrada, db));
}
export async function activarTipoAccion(id: string, activo: boolean): Promise<ResultadoDeParrilla> {
  return ejecutar((actor) => activarTipo(actor, id, activo, db));
}
export async function borrarTipoAccion(id: string): Promise<ResultadoDeParrilla> {
  return ejecutar((actor) => borrarTipo(actor, id, db));
}
export async function moverAEspacioAccion(piezaId: string, destino: Destino): Promise<ResultadoDeParrilla> {
  return ejecutar((actor) => moverAEspacio(actor, piezaId, destino, db));
}
export async function pasarAlProximoEspacioAccion(piezaId: string): Promise<ResultadoDeParrilla> {
  return ejecutar((actor) => pasarAlProximoEspacio(actor, piezaId, db));
}
