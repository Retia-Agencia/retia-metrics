"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota } from "@/lib/format";
import { COLUMNAS_DEL_TABLERO, masDelTablero, type TarjetaDelTablero } from "@/lib/media/cargar-tablero";
import { activarCreador, crearCreador, editarCreador, type CambiosDeCreador, type EntradaNuevoCreador } from "@/lib/media/creadores";
import { guardarGuionDePieza, type EntradaGuion } from "@/lib/media/guion-de-pieza";
import {
  crearPieza,
  crearLinkFijoDeCreador,
  anularPieza,
  editarPieza,
  linksDeLaPieza,
  type ActorDeMedia,
  type EdicionPieza,
  type EntradaLinkFijo,
  type EntradaPieza,
} from "@/lib/media/piezas";
import { marcarPublicada, quitarPublicada, salioAyer, type EntradaPublicacion } from "@/lib/media/publicacion-de-pieza";
import type { LinkDeRed } from "@/lib/atribucion/link-de-pieza";
import { DE_MEDIA, escribirConRol, leerConRol } from "./con-rol";

/** Las acciones de creadores y piezas (tickets 316 y 317, ADR 0107). El programa de una pieza sale de su creador, nunca del input. */

/**
 * `links` y `sinLink` solo los llena crear una pieza: un link con su UTM por red, armado por el servidor
 * (`linksDeLaPieza`, nunca a mano), o el porque no hay (creador sin programa, sin fuente principal).
 */
export type ResultadoAccion = { ok: true; links?: LinkDeRed[]; sinLink?: string } | { ok: false; error: string };

async function ejecutar(fn: (actor: ActorDeMedia) => Promise<unknown>): Promise<ResultadoAccion> {
  const resultado = await escribirConRol(DE_MEDIA, fn);
  return resultado.ok ? { ok: true } : resultado;
}

export async function crearCreadorAccion(entrada: EntradaNuevoCreador): Promise<ResultadoAccion> {
  return ejecutar((a) => crearCreador(a, entrada, db));
}
export async function editarCreadorAccion(id: string, entrada: CambiosDeCreador): Promise<ResultadoAccion> {
  return ejecutar((a) => editarCreador(a, id, entrada, db));
}
export async function activarCreadorAccion(id: string, activo: boolean): Promise<ResultadoAccion> {
  return ejecutar((a) => activarCreador(a, id, activo, db));
}
export async function crearPiezaAccion(entrada: EntradaPieza): Promise<ResultadoAccion> {
  const resultado = await escribirConRol(DE_MEDIA, async (actor) => {
    const id = await crearPieza(actor, entrada, db);
    // Desde aquí ya existe: se ve aunque lo que sigue falle, y nadie la crea dos veces.
    revalidatePath("/media");
    // La pieza ya existe: si el link no se puede armar (422), se dice por que y no se deshace nada.
    try {
      return { links: await linksDeLaPieza(actor, id, db) };
    } catch (error) {
      if (error instanceof ErrorDeApp) return { sinLink: error.message };
      throw error;
    }
  });
  return resultado.ok ? { ok: true, ...resultado.valor } : resultado;
}
export async function crearLinkFijoAccion(entrada: EntradaLinkFijo): Promise<ResultadoAccion> {
  return ejecutar((a) => crearLinkFijoDeCreador(a, entrada, db));
}
export async function editarPiezaAccion(id: string, entrada: EdicionPieza): Promise<ResultadoAccion> {
  return ejecutar((a) => editarPieza(a, id, entrada, db));
}
export async function marcarPublicadaAccion(id: string, entrada: EntradaPublicacion): Promise<ResultadoAccion> {
  return ejecutar((a) => marcarPublicada(a, id, entrada, db));
}
export async function quitarPublicadaAccion(id: string): Promise<ResultadoAccion> {
  return ejecutar((a) => quitarPublicada(a, id, db));
}
export async function salioAyerAccion(id: string): Promise<ResultadoAccion> {
  return ejecutar((a) => salioAyer(a, id, db));
}
export async function guardarGuionAccion(id: string, entrada: EntradaGuion): Promise<ResultadoAccion> {
  return ejecutar((a) => guardarGuionDePieza(a, id, entrada, db));
}
export async function anularPiezaAccion(id: string, motivo: string): Promise<ResultadoAccion> {
  return ejecutar((a) => anularPieza(a, id, motivo, db));
}

const esquemaMasDelTablero = z.object({
  /** Los filtros de la pantalla: se vuelven a leer aquí, y uno que no vale no filtra. */
  pedido: z.record(z.string(), z.string().max(500).optional()),
  columna: z.enum(COLUMNAS_DEL_TABLERO),
  offset: z.number().int().min(0).max(1_000_000),
});

/** Las siguientes tarjetas de una columna del Tablero, al bajar. Solo lee; el alcance sale de la sesión. */
export async function masDelTableroAccion(
  entrada: z.input<typeof esquemaMasDelTablero>,
): Promise<{ ok: true; tarjetas: TarjetaDelTablero[]; siguienteOffset: number; hayMas: boolean; extra: undefined } | { ok: false; error: string }> {
  const resultado = await leerConRol(DE_MEDIA, ({ id: userId, rol }) => {
    const pedido = esquemaMasDelTablero.safeParse(entrada);
    if (!pedido.success) throw new ErrorDeApp("No se pudieron traer más videos. Recarga la página.", 400);
    return masDelTablero(db, { userId, rol, hoy: hoyEnBogota(), ...pedido.data });
  });
  return resultado.ok ? { ok: true, ...resultado.valor, extra: undefined } : resultado;
}
