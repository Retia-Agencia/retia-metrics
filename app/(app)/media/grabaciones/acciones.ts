"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/guards";
import { esRolValido, type Rol } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota } from "@/lib/format";
import { cargarMasConfirmadas, cargarTextoDeGuion } from "@/lib/media/cargar-grabaciones";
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
import { guionesParaAgendar } from "@/lib/media/guiones-por-grabar";
import type { GrabacionEnLista, GuionLibre } from "@/lib/media/tipos-de-grabacion";
import type { ActorDeMedia } from "@/lib/media/piezas";
import { leerConRol } from "../con-rol";

/**
 * Agendar, llevar guiones, pegar crudos y confirmar. El rol se exige en cada acción y solo las de los crudos admiten a
 * audiovisual; qué grabación puede tocar cada quien lo decide `lib/media/grabaciones.ts` contra la base.
 */
/** `id` solo lo llena agendar: la pantalla abre la grabación recién creada. */
export type ResultadoDeGrabacion = { ok: true; id?: string } | { ok: false; error: string };

const DE_MEDIA = ["media", "gerente"] as const satisfies readonly Rol[];
const DE_CRUDOS = [...DE_MEDIA, "audiovisual"] as const satisfies readonly Rol[];

/** Corre algo con el rol exigido y dice qué salió mal en palabras de la persona. No refresca nada. */
async function conRol<T>(roles: readonly Rol[], fn: (actor: ActorDeMedia) => Promise<T>): Promise<{ ok: true; valor: T } | { ok: false; error: string }> {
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

async function ejecutar(roles: readonly Rol[], fn: (actor: ActorDeMedia) => Promise<unknown>): Promise<ResultadoDeGrabacion> {
  const resultado = await conRol(roles, fn);
  if (!resultado.ok) return resultado;
  // Confirmar crea piezas y corregir un link las cambia: también se ven en el Tablero, en Edición y en la cola del editor.
  for (const ruta of ["/media", "/media/inicio", "/media/ajustes", "/media/parrilla", "/media/grabaciones", "/media/edicion", "/edicion", "/grabaciones"]) revalidatePath(ruta);
  revalidatePath("/media/grabaciones/[id]", "page");
  return { ok: true };
}

export async function agendarGrabacionAccion(entrada: EntradaGrabacion): Promise<ResultadoDeGrabacion> {
  let id: string | undefined;
  const resultado = await ejecutar(DE_MEDIA, async (actor) => {
    id = await agendarGrabacion(actor, entrada, db);
  });
  return resultado.ok ? { ok: true, id } : resultado;
}
/** Los guiones que se le pueden llevar a una grabación nueva: se piden al escoger el creador, no con la pantalla. */
export async function guionesParaAgendarAccion(creadorId: string): Promise<{ ok: true; guiones: GuionLibre[] } | { ok: false; error: string }> {
  const resultado = await conRol(DE_MEDIA, (actor) => guionesParaAgendar(actor, creadorId, db));
  return resultado.ok ? { ok: true, guiones: resultado.valor } : resultado;
}
/** La página que sigue de «En edición», al bajar en su columna. */
export async function masGrabacionesConfirmadasAccion(creador: string | undefined, offset: number): Promise<{ ok: true; tarjetas: GrabacionEnLista[]; siguienteOffset: number; hayMas: boolean; extra: undefined } | { ok: false; error: string }> {
  const resultado = await conRol(DE_MEDIA, ({ id, rol }) => cargarMasConfirmadas(db, { userId: id, rol, creador, offset, hoy: hoyEnBogota() }));
  return resultado.ok ? { ok: true, ...resultado.valor, extra: undefined } : resultado;
}
/** Un guion entero: se pide al abrirlo, no con la pantalla. */
export async function textoDeGuionAccion(guionId: string): Promise<{ ok: true; texto: string } | { ok: false; error: string }> {
  const resultado = await leerConRol(DE_MEDIA, ({ id, rol }) => cargarTextoDeGuion(db, { userId: id, rol, guionId }));
  return resultado.ok ? { ok: true, texto: resultado.valor } : resultado;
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
/** Con `editorId`, lo grabado queda de una vez en su cola. `creadas`: cuántas piezas nacieron; las que ya existían no se tocan. */
export async function confirmarGrabacionAccion(id: string, decisiones: DecisionDeGuion[], editorId: string | null = null): Promise<{ ok: true; creadas: number } | { ok: false; error: string }> {
  let creadas = 0;
  const resultado = await ejecutar(DE_MEDIA, async (actor) => {
    creadas = await confirmarGrabacion(actor, id, decisiones, editorId, db);
  });
  return resultado.ok ? { ok: true, creadas } : resultado;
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
