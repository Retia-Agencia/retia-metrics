import { programaOperativo, type ActorDeOperacion } from "@/lib/auth/operacion";
import { administraUsuarios, puedeTocarMembresia, trabajaLeads } from "@/lib/auth/roles";
import { exigirAccesoAlPrograma } from "@/lib/catalogo/acceso-programa";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import type { FetchLike } from "./cita";
import { membresiaActivaConCuenta } from "./cuentas";
import { eventosDeCuenta, type TipoDeEventoCalendly } from "./escritura";

const MEMBRESIA_AUSENTE = "No existe esa membresía activa.";

/** La membresía activa que este actor puede configurar: la suya o, si administra, la del equipo de un programa a su alcance. Una ajena responde como una que no existe. */
export async function exigirMembresiaConfigurable(db: Db, actor: ActorDeOperacion, membresiaId: string) {
  const membresia = await membresiaActivaConCuenta(db, membresiaId);
  if (!membresia || !puedeTocarMembresia(actor.rol, actor.userId, membresia.userId) || !(await programaOperativo(db, actor, membresia.programId))) {
    throw new ErrorDeApp(MEMBRESIA_AUSENTE, 404);
  }
  return membresia;
}

/**
 * La membresía activa cuyas cuentas de Calendly puede cambiar este actor: la suya si trabaja leads (ADR 0074) o, si administra
 * usuarios, la de un programa a su alcance, también inactivo: el equipo se arma antes de activarlo (ADR 0094 punto 4, ADR 0132).
 * Las cuentas adicionales son solo de quien administra.
 */
export async function exigirMembresiaParaCuenta(
  db: Db, actor: ActorDeOperacion, membresiaId: string, { soloAdministracion = false } = {},
): Promise<void> {
  const membresia = await membresiaActivaConCuenta(db, membresiaId);
  if (!membresia) throw new ErrorDeApp(MEMBRESIA_AUSENTE, 404);
  if (!soloAdministracion && membresia.userId === actor.userId && trabajaLeads(actor)) return;
  if (!actor.rol || !administraUsuarios(actor.rol)) throw new ErrorDeApp(MEMBRESIA_AUSENTE, 404);
  await exigirAccesoAlPrograma(db, { id: actor.userId, rol: actor.rol }, membresia.programId, MEMBRESIA_AUSENTE);
}

/** Los tipos de evento individuales de la cuenta de Calendly de una membresía. Solo lee. */
export async function eventosDeMembresia(
  db: Db, actor: ActorDeOperacion, membresiaId: string, opciones: { fetch?: FetchLike } = {},
): Promise<TipoDeEventoCalendly[]> {
  const { programId, email } = await exigirMembresiaConfigurable(db, actor, membresiaId);
  if (!email) throw new ErrorDeApp("Vincula primero la cuenta de Calendly.", 422);
  return eventosDeCuenta(db, programId, email, opciones.fetch);
}
