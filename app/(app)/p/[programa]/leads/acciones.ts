"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { programaDeObjeto } from "@/lib/auth/alcance";
import { requireFichaDeLead, requireOperacion } from "@/lib/auth/guards";
import { esRolValido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { programaOperativo, programaOperativoPorSlug, type ActorDeOperacion } from "@/lib/auth/operacion";
import { db } from "@/lib/db";
import { abreDealPorId } from "@/lib/deals/alcance";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { confirmarCorreo, EnvioConDealVigenteError, esquemaContacto, separarCorreo } from "@/lib/ingesta/separar";
import { almacenDeArchivos } from "@/lib/archivos";
import type { TipoPermitido } from "@/lib/archivos/reglas";
import type { ActorEnLaPersona } from "@/lib/leads/escribir-en-la-persona";
import { agregarArchivo, agregarNota, pedirSubidaDeAnexo, quitarAnexo } from "@/lib/leads/anexos";
import { fijarCedula } from "@/lib/leads/fijar-cedula";
import { corregirPersona, type DatosCorregirPersona } from "@/lib/leads/corregir-persona";
import { deshacerCorreccionDePersona } from "@/lib/deshacer/persona";
import { buscarLeads, type LeadEncontrado } from "@/lib/queries/leads";

/**
 * Server actions de la tab Leads (ticket 072): confirmar o separar un correo que entró por
 * teléfono. Mismo patrón que las acciones de la ficha del deal:
 *
 * - `requireOperacion()` (ADR 0149) es el acceso a la acción (el developer pasa por
 *   `esAccesoTotal`). QUIÉN puede tocar ESTE contacto lo decide `lib/ingesta/separar.ts`
 *   (`exigirAccesoAlPrograma`): esconder un botón no es seguridad.
 * - 🔒 El actor sale de la sesión (id y rol de VISTA), nunca del input.
 * - Un contacto de un programa fuera del alcance de la sesión responde 404, como si no existiera
 *   (ADR 0048). La pantalla se refresca en el cliente con `router.refresh()`.
 */

export type ResultadoLeads = { ok: true } | { ok: false; error: string; dealId?: string };
export type ResultadoBusquedaLeads =
  | { ok: true; leads: LeadEncontrado[] }
  | { ok: false; error: string };

const esquemaBusqueda = z.object({
  programaSlug: z.string().min(1, "Programa inválido."),
  texto: z.string(),
});

export async function buscarLeadsAccion(entrada: {
  programaSlug: string;
  texto: string;
}): Promise<ResultadoBusquedaLeads> {
  try {
    return await normalizando(async () => {
      const datos = esquemaBusqueda.parse(entrada);
      const session = await requireOperacion();
      const rol = await rolDeVista(session);
      // El programa OPERATIVO (ADR 0149): sin membresía, quien opera solo por la capacidad no busca.
      const programa = await programaOperativoPorSlug(db, { userId: session.user.id, rol, operaComoCloser: session.user.operaComoCloser }, datos.programaSlug);
      if (!programa) return { ok: false, error: "Ese programa no existe." };
      return { ok: true, leads: await buscarLeads(db, programa.id, datos.texto) };
    });
  } catch (error) {
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[buscarLeads] error no controlado", error);
    return { ok: false, error: "Error interno." };
  }
}

async function correr(entrada: unknown, accion: "confirmar" | "separar"): Promise<ResultadoLeads> {
  let operador: ActorDeOperacion | null = null;
  try {
    const session = await requireOperacion();
    await normalizando(async () => {
      const rol = await rolDeVista(session);
      if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
      operador = { userId: session.user.id, rol, operaComoCloser: session.user.operaComoCloser };
      const datos = esquemaContacto.parse(entrada);
      const programId = await programaDeObjeto(db, "contacto", datos.contactoId);
      if (!programId || !(await programaOperativo(db, operador, programId))) {
        throw new ErrorDeApp("No existe ese contacto.", 404);
      }
      const actor = { id: session.user.id, rol };
      if (accion === "confirmar") await confirmarCorreo(db, actor, datos);
      else await separarCorreo(db, actor, datos);
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof EnvioConDealVigenteError) {
      const abre = operador != null && (await abreDealPorId(db, operador, error.dealId));
      return { ok: false, error: error.message, ...(abre ? { dealId: error.dealId } : {}) };
    }
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[leads] error no controlado", error);
    return { ok: false, error: "Error interno." };
  }
}

export async function confirmarCorreoAccion(entrada: { contactoId: string }): Promise<ResultadoLeads> {
  return correr(entrada, "confirmar");
}

export async function separarCorreoAccion(entrada: { contactoId: string }): Promise<ResultadoLeads> {
  return correr(entrada, "separar");
}

type ResultadoEnLaPersona<T> = ({ ok: true } & T) | { ok: false; error: string };

/**
 * La guarda común de lo que se escribe en una persona: la misma de la ficha del lead
 * (`requireFichaDeLead`, ADR 0149: quien abre la operación o la ve por su rol). El programa y QUIÉN puede
 * sobre ESTA persona los decide `bloquearLeadParaEscribir` (`programaDeFichaDeLead` y `escribeEnLaPersona`):
 * esconder el control no es seguridad. El actor sale de la sesión, nunca del input.
 */
async function escribiendoEnLaPersona<T extends object>(
  escribir: (actor: ActorEnLaPersona) => Promise<T>,
): Promise<ResultadoEnLaPersona<T>> {
  try {
    const session = await requireFichaDeLead();
    const rol = await rolDeVista(session);
    if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
    return { ok: true, ...(await escribir({ userId: session.user.id, rol, operaComoCloser: session.user.operaComoCloser })) };
  } catch (error) {
    if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
    console.error("[leads] error no controlado", error);
    return { ok: false, error: "Error interno." };
  }
}

/** Escribe o borra la cédula de una persona. Solo viaja el id de la persona y el texto. */
export async function fijarCedulaAccion(
  entrada: { leadId: string; cedula: string },
): Promise<{ ok: true; cedula: string | null } | { ok: false; error: string }> {
  return escribiendoEnLaPersona(async (actor) => {
    const { cedula } = await fijarCedula(db, actor, entrada);
    // Students y las listas leen la cédula: su caché de ruta queda vieja (por PATRÓN, AGENTS.md).
    revalidatePath("/p/[programa]/students", "page");
    return { cedula };
  });
}

export async function agregarNotaAccion(entrada: { leadId: string; nota: string }) {
  return escribiendoEnLaPersona((actor) => agregarNota(db, actor, entrada));
}

/** Prepara la subida de UN archivo; la forma de la respuesta es la que espera `SubirArchivo`. */
export async function pedirSubidaDeAnexoAccion(entrada: { leadId: string; tipoMime: TipoPermitido; bytes: number }) {
  return escribiendoEnLaPersona((actor) => pedirSubidaDeAnexo(db, almacenDeArchivos(), actor, entrada));
}

export async function agregarArchivoAccion(entrada: { leadId: string; archivoId: string; nombre: string }) {
  return escribiendoEnLaPersona((actor) => agregarArchivo(db, almacenDeArchivos(), actor, entrada));
}

export async function quitarAnexoAccion(entrada: { anexoId: string }) {
  return escribiendoEnLaPersona(async (actor) => {
    await quitarAnexo(db, actor, entrada);
    return {};
  });
}

/**
 * Corrige nombre, correo, teléfono y cédula de la persona en un paso (ticket 546). Devuelve la operación para que el
 * aviso ofrezca deshacerla. Students y las listas leen esos datos: su caché de ruta queda vieja.
 */
export async function corregirPersonaAccion(entrada: DatosCorregirPersona) {
  return escribiendoEnLaPersona(async (actor) => {
    const { operacionId, campos } = await corregirPersona(db, actor, entrada);
    revalidatePath("/p/[programa]/students", "page");
    return { operacionId, campos };
  });
}

export async function deshacerCorreccionDePersonaAccion(entrada: { leadId: string; operacionId: string }) {
  return escribiendoEnLaPersona(async (actor) => {
    await deshacerCorreccionDePersona(db, actor, entrada);
    revalidatePath("/p/[programa]/students", "page");
    return {};
  });
}
