"use server";

import { db } from "@/lib/db";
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
import { empujarFichas, empujarTranscripciones } from "@/lib/media/empujar-colas";
import { corregirGuion, quitarGuion, type CambiosDeGuion } from "@/lib/media/guiones-por-grabar";
import type { ActorDeMedia } from "@/lib/media/piezas";
import { transcribirLinks } from "@/lib/media/transcribir-links";
import { DE_MEDIA, escribirConRol } from "../con-rol";

/** Colecciones y guiones por grabar (ticket 325). El rol se exige en cada acción; qué puede tocar cada quien lo decide `lib/media/`. */
type Resultado<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function ejecutar<T extends object>(fn: (actor: ActorDeMedia) => Promise<T | void>): Promise<Resultado<T>> {
  const resultado = await escribirConRol(DE_MEDIA, fn);
  return resultado.ok ? ({ ok: true, ...resultado.valor } as Resultado<T>) : resultado;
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
  return ejecutar(async (actor) => {
    const resultado = await agregarVideos(actor, id, texto, db);
    if (resultado.agregados > 0) empujarFichas();
    return resultado;
  });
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
