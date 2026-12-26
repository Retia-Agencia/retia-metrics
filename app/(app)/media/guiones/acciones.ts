"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { esRolValido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";
import {
  agregarVideos,
  archivarColeccion,
  crearColeccion,
  editarColeccion,
  linksSinTranscribir,
  pasarAGuiones,
  quitarVideos,
  type EntradaColeccion,
  type VideoElegido,
} from "@/lib/media/colecciones";
import { empujarTranscripciones } from "@/lib/media/empujar-transcripciones";
import { corregirGuion, quitarGuion, type CambiosDeGuion } from "@/lib/media/guiones-por-grabar";
import type { ActorDeMedia } from "@/lib/media/piezas";
import { transcribirLinks } from "@/lib/media/transcribir-links";

/** Colecciones y guiones por grabar (ticket 325). El rol se exige en cada acción; qué puede tocar cada quien lo decide `lib/media/`. */
type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function ejecutar<T extends object>(fn: (actor: ActorDeMedia) => Promise<T | void>): Promise<Resultado<T>> {
  try {
    const session = await requireRole("media", "gerente");
    const rol = await rolDeVista(session);
    if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
    const resultado = await fn({ id: session.user.id, rol });
    for (const ruta of ["/media/guiones/colecciones", "/media/guiones/por-grabar", "/media/guiones/transcribir"]) revalidatePath(ruta);
    // Un guion nuevo, corregido o quitado cambia los que se pueden llevar a una grabación.
    for (const ruta of ["/media/guiones/colecciones/[id]", "/media/grabaciones/[id]"]) revalidatePath(ruta, "page");
    return { ok: true, ...resultado } as Resultado<T>;
  } catch (error) {
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[guiones] error no controlado", error);
    return { ok: false, error: "Error interno." };
  }
}

export async function crearColeccionAccion(entrada: EntradaColeccion): Promise<Resultado<{ id: string }>> {
  return ejecutar(async (actor) => ({ id: await crearColeccion(actor, entrada, db) }));
}
export async function editarColeccionAccion(id: string, entrada: EntradaColeccion): Promise<Resultado> {
  return ejecutar((actor) => editarColeccion(actor, id, entrada, db));
}
export async function archivarColeccionAccion(id: string, archivada: boolean): Promise<Resultado> {
  return ejecutar((actor) => archivarColeccion(actor, id, archivada, db));
}
export async function agregarVideosAccion(id: string, texto: string): Promise<Resultado<{ agregados: number; repetidos: number; rechazados: number }>> {
  return ejecutar((actor) => agregarVideos(actor, id, texto, db));
}
export async function quitarVideosAccion(id: string, videos: VideoElegido[]): Promise<Resultado> {
  return ejecutar((actor) => quitarVideos(actor, id, videos, db));
}
export async function transcribirColeccionAccion(id: string): Promise<Resultado> {
  return ejecutar(async (actor) => {
    await transcribirLinks(actor, await linksSinTranscribir(actor, id, db), db);
    empujarTranscripciones();
  });
}
export async function pasarAGuionesAccion(id: string, videos: VideoElegido[]): Promise<Resultado<{ creados: number; yaEstaban: number }>> {
  return ejecutar((actor) => pasarAGuiones(actor, id, videos, db));
}
export async function corregirGuionAccion(id: string, cambios: CambiosDeGuion): Promise<Resultado> {
  return ejecutar((actor) => corregirGuion(actor, id, cambios, db));
}
export async function quitarGuionAccion(id: string): Promise<Resultado> {
  return ejecutar((actor) => quitarGuion(actor, id, db));
}
