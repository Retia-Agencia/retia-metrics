import { programaOperativo, type ActorDeOperacion } from "@/lib/auth/operacion";
import { puedeTocarMembresia } from "@/lib/auth/roles";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { ErrorDeCalendly, type FetchLike } from "./cita";
import { membresiaActivaConCuenta } from "./cuentas";
import { eventosDelUsuario, tokenDeCalendlyDelPrograma, type TipoDeEventoCalendly } from "./escritura";

/** La membresía activa que este actor puede configurar: la suya o, si administra, la del equipo de un programa a su alcance. Una ajena responde como una que no existe. */
export async function exigirMembresiaConfigurable(db: Db, actor: ActorDeOperacion, membresiaId: string) {
  const membresia = await membresiaActivaConCuenta(db, membresiaId);
  if (!membresia || !puedeTocarMembresia(actor.rol, actor.userId, membresia.userId) || !(await programaOperativo(db, actor, membresia.programId))) {
    throw new ErrorDeApp("No existe esa membresía activa.", 404);
  }
  return membresia;
}

/** Los tipos de evento individuales de la cuenta de Calendly de una membresía. Solo lee. */
export async function eventosDeMembresia(
  db: Db, actor: ActorDeOperacion, membresiaId: string, opciones: { fetch?: FetchLike } = {},
): Promise<TipoDeEventoCalendly[]> {
  const { programId, email } = await exigirMembresiaConfigurable(db, actor, membresiaId);
  if (!email) throw new ErrorDeApp("Vincula primero la cuenta de Calendly.", 422);
  const token = await tokenDeCalendlyDelPrograma(db, programId);
  try {
    return await eventosDelUsuario(token, email, opciones.fetch);
  } catch (error) {
    if (error instanceof ErrorDeCalendly) throw new ErrorDeApp(error.message, 502);
    throw error;
  }
}
