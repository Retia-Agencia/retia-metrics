"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { programaDeObjeto } from "@/lib/auth/alcance";
import { requireRole } from "@/lib/auth/guards";
import { rolDeVista } from "@/lib/auth/vista";
import { esRolValido } from "@/lib/auth/roles";
import { exigirAccesoAlPrograma } from "@/lib/catalogo/acceso-programa";
import { db } from "@/lib/db";
import { tipoIntegracionEnum, type TipoIntegracion } from "@/lib/db/schema";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota } from "@/lib/format";
import { configurarMetaCapi, guardarIntegracion, probarIntegracionGuardada, tokensMeta } from "@/lib/integraciones";
import type { ConfigIntegracion } from "@/lib/integraciones/registro";
import { conectarCalendly } from "@/lib/calendly/suscripcion";
import { mandarPruebaMetaCapi } from "@/lib/meta-capi/prueba";
import { guardarRoundRobin } from "@/lib/calendly/round-robin";
import { sincronizarPauta, type ResumenSincronizacionPauta } from "@/lib/pauta/sincronizar";
import type { ResultadoAccion } from "./acciones-programa";

const esquemaTipo = z.enum(tipoIntegracionEnum.enumValues);

type ResultadoGuardarIntegracion =
  | { ok: true; avisoWebhook?: string }
  | { ok: false; error: string };

async function actorGerente(programId: string) {
  const session = await requireRole("gerente");
  const rol = await rolDeVista(session);
  if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
  if (!(await programaDeObjeto(db, "programa", programId))) throw new ErrorDeApp("No existe el programa.", 404);
  await exigirAccesoAlPrograma(db, { id: session.user.id, rol }, programId, "No puedes administrar este programa.");
  return session.user.id;
}

function fallo(error: unknown): { ok: false; error: string } {
  if (error instanceof ErrorDeApp) return { ok: false, error: error.message };
  console.error("[integraciones] error no controlado");
  return { ok: false, error: "Error interno." };
}

export async function guardarIntegracionAccion(
  programId: string, tipoCrudo: TipoIntegracion, valor: string, identificador?: string,
): Promise<ResultadoGuardarIntegracion> {
  try {
    const actorId = await actorGerente(programId);
    const tipoLeido = esquemaTipo.safeParse(tipoCrudo);
    if (!tipoLeido.success) throw new ErrorDeApp("Integración inválida.", 400);
    const tipo = tipoLeido.data;
    const config: ConfigIntegracion | undefined = tipo === "meta_capi" ? { datasetId: identificador ?? "" }
      : tipo === "kapso" ? { phoneNumberId: identificador ?? "" }
        : undefined;
    await guardarIntegracion(db, actorId, programId, tipo, valor, globalThis.fetch, config);
    let avisoWebhook: string | undefined;
    if (tipo === "calendly") {
      try {
        await conectarCalendly(db, actorId, programId, { urlBase: process.env.AUTH_URL });
      } catch (error) {
        avisoWebhook = error instanceof ErrorDeApp
          ? error.message
          : "No se pudo conectar el webhook.";
      }
    }
    revalidatePath("/p/[programa]/programa", "page");
    return avisoWebhook ? { ok: true, avisoWebhook } : { ok: true };
  } catch (error) {
    return fallo(error);
  }
}

export async function configurarMetaCapiAccion(
  programId: string, input: { encendido: boolean },
): Promise<ResultadoAccion> {
  try {
    const actorId = await actorGerente(programId);
    await configurarMetaCapi(db, actorId, programId, input);
    revalidatePath("/p/[programa]/programa", "page");
    return { ok: true };
  } catch (error) {
    return fallo(error);
  }
}

export async function mandarPruebaMetaCapiAccion(
  programId: string, testEventCode: string,
): Promise<ResultadoAccion> {
  try {
    const actorId = await actorGerente(programId);
    await mandarPruebaMetaCapi(db, actorId, programId, testEventCode);
    revalidatePath("/p/[programa]/programa", "page");
    return { ok: true };
  } catch (error) {
    return fallo(error);
  }
}

/**
 * El round robin del programa en Integraciones › Calendly (ADR 0098, ticket 289): su URL de
 * agenda y la marca de org compartida. Mismo enforce que el resto de Integraciones
 * (`actorGerente`: `requireRole("gerente")` + acceso al programa). El programa se resuelve
 * desde la fila por su id; el resultado es serializable.
 */
export async function guardarRoundRobinAccion(
  programId: string,
  input: { calendlyUrl: string; orgCompartida: boolean },
): Promise<ResultadoAccion> {
  try {
    const actorId = await actorGerente(programId);
    await guardarRoundRobin(db, actorId, programId, input);
    revalidatePath("/p/[programa]/programa", "page");
    return { ok: true };
  } catch (error) {
    return fallo(error);
  }
}

export async function probarIntegracionAccion(
  programId: string, tipoCrudo: TipoIntegracion,
): Promise<ResultadoAccion> {
  try {
    const actorId = await actorGerente(programId);
    const tipoLeido = esquemaTipo.safeParse(tipoCrudo);
    if (!tipoLeido.success) throw new ErrorDeApp("Integración inválida.", 400);
    const tipo = tipoLeido.data;
    await probarIntegracionGuardada(db, actorId, programId, tipo);
    revalidatePath("/p/[programa]/programa", "page");
    return { ok: true };
  } catch (error) {
    return fallo(error);
  }
}

export type ResultadoSincronizarPrograma =
  | ({ ok: true } & ResumenSincronizacionPauta)
  | { ok: false; error: string };

export async function sincronizarMetaDelProgramaAccion(programId: string): Promise<ResultadoSincronizarPrograma> {
  try {
    await actorGerente(programId);
    const resumen = await sincronizarPauta(db, {
      tokens: await tokensMeta(db), hoy: hoyEnBogota(), disparadaPor: "manual", programId,
    });
    revalidatePath("/p/[programa]/programa", "page");
    return { ok: true, ...resumen };
  } catch (error) {
    return fallo(error);
  }
}
