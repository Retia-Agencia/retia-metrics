"use server";

import type { Rol } from "@/lib/auth/roles";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { aprobarPieza, entregarPieza, enviarAEditor, intercambiarEnCola, pedirCorreccion, type EntradaEnvio } from "@/lib/media/edicion-de-pieza";
import { masDeEdicion } from "@/lib/media/cargar-edicion";
import { guardarCapacidad, type EntradaCapacidad } from "@/lib/media/editores";
import { validar, type ActorDeMedia } from "@/lib/media/piezas";
import { z } from "zod";
import { DE_MEDIA, escribirConRol, leerConRol } from "../con-rol";

/**
 * Repartir, entregar y aprobar (ticket 580). El rol se exige en cada acción, y solo `entregarAccion` admite al editor; qué
 * pieza puede tocar cada quien lo decide `lib/media/` contra la base.
 */
export type ResultadoDeEdicion = { ok: true } | { ok: false; error: string };

async function ejecutar(roles: readonly Rol[], fn: (actor: ActorDeMedia) => Promise<unknown>): Promise<ResultadoDeEdicion> {
  const resultado = await escribirConRol(roles, fn);
  return resultado.ok ? { ok: true } : resultado;
}

export async function enviarAEditorAccion(entrada: EntradaEnvio): Promise<ResultadoDeEdicion> {
  return ejecutar(DE_MEDIA, (actor) => enviarAEditor(actor, entrada, db));
}
export async function intercambiarEnColaAccion(piezaId: string, conId: string): Promise<ResultadoDeEdicion> {
  return ejecutar(DE_MEDIA, (actor) => intercambiarEnCola(actor, piezaId, conId, db));
}
export async function entregarAccion(piezaId: string, url: string): Promise<ResultadoDeEdicion> {
  return ejecutar([...DE_MEDIA, "editor"], (actor) => entregarPieza(actor, piezaId, url, db));
}
export async function aprobarAccion(piezaId: string): Promise<ResultadoDeEdicion> {
  return ejecutar(DE_MEDIA, (actor) => aprobarPieza(actor, piezaId, db));
}
export async function pedirCorreccionAccion(piezaId: string, nota: string): Promise<ResultadoDeEdicion> {
  return ejecutar(DE_MEDIA, (actor) => pedirCorreccion(actor, piezaId, nota, db));
}
export async function guardarCapacidadAccion(entrada: EntradaCapacidad): Promise<ResultadoDeEdicion> {
  return ejecutar(DE_MEDIA, (actor) => guardarCapacidad(actor, entrada, db));
}

const esquemaDeMas = z.object({ clave: z.string().min(1).max(64), creador: z.string().uuid().nullable(), offset: z.number().int().min(0) });

/** Los videos que siguen en una columna. Solo lee. */
export async function masVideosDeEdicionAccion(entrada: z.input<typeof esquemaDeMas>) {
  const resultado = await leerConRol(DE_MEDIA, ({ id, rol }) => {
    const { clave, creador, offset } = validar(esquemaDeMas, entrada);
    return masDeEdicion(db, { userId: id, rol, pedido: { creador: creador ?? undefined }, hoy: hoyEnBogota(), clave, offset });
  });
  return resultado.ok ? { ok: true as const, ...resultado.valor, extra: undefined } : resultado;
}
