"use server";

import { requireOperacion } from "@/lib/auth/guards";
import type { ActorDeOperacion } from "@/lib/auth/operacion";
import { esRolValido } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { ErrorDeApp } from "@/lib/errors";
import { asignarEventoDeMembresia } from "@/lib/catalogo/usuarios";
import type { TipoDeEventoCalendly } from "@/lib/calendly/escritura";
import { eventosDeMembresia, exigirMembresiaConfigurable } from "@/lib/calendly/eventos-de-membresia";

async function actorDeLaSesion(): Promise<ActorDeOperacion> {
  const session = await requireOperacion();
  const rol = await rolDeVista(session);
  if (!esRolValido(rol)) throw new ErrorDeApp("Rol inválido.", 403);
  return { userId: session.user.id, rol, operaComoCloser: session.user.operaComoCloser };
}

export async function eventosDeMembresiaAccion(membresiaId: string): Promise<{ ok: true; eventos: TipoDeEventoCalendly[] } | { ok: false; error: string }> {
  try {
    return { ok: true, eventos: await eventosDeMembresia(db, await actorDeLaSesion(), membresiaId) };
  } catch (error) {
    return { ok: false, error: error instanceof ErrorDeApp ? error.message : "No se pudieron leer los eventos." };
  }
}

export async function asignarEventoDeMembresiaAccion(input: { membresiaId: string; calendlyEventType: string | null }): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const actor = await actorDeLaSesion();
    await exigirMembresiaConfigurable(db, actor, input.membresiaId);
    await asignarEventoDeMembresia(db, actor.userId, input);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "No se pudo guardar el evento." };
  }
}
