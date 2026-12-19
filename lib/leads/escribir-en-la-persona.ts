import { and, eq } from "drizzle-orm";
import { programaDeFichaDeLead } from "@/lib/auth/operacion";
import { corrigeLaPersona, escribeEnLaPersona, type Rol } from "@/lib/auth/roles";
import { deals, leads } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { puedeTrabajarDeal } from "@/lib/deals/permiso";
import { ErrorDeApp } from "@/lib/errors";
import { vigente } from "@/lib/queries/vigente";

/** Lo que el equipo escribe en una persona (su cédula, sus notas y archivos) comparte una sola puerta. */

export interface ActorEnLaPersona {
  userId: string;
  rol: Rol;
  operaComoCloser: boolean;
}

export type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

/**
 * ¿Puede este actor escribir en ESTA persona? UNA sola respuesta, para la reja del servidor y para
 * la proyección de las pantallas. La decisión es por capacidad (`escribeEnLaPersona`,
 * `lib/auth/roles.ts`); aquí solo se traducen los hechos del lead: si el actor trabaja alguno de
 * sus deals vigentes (`puedeTrabajarDeal`) y si el programa está en su alcance (para el customer
 * success, su membresía activa).
 */
export function puedeEscribirEnElLead(
  actor: ActorEnLaPersona,
  dealsDelLead: ReadonlyArray<{ ownerUserId: string | null }>,
  programaEnSuAlcance: boolean,
): boolean {
  return escribeEnLaPersona(actor, {
    trabajaUnDealDelLead: dealsDelLead.some((deal) => puedeTrabajarDeal(actor, deal)),
    membresiaActiva: programaEnSuAlcance,
  });
}

/** ¿Puede este actor corregir la identidad de ESTA persona? (`corrigeLaPersona`), para la reja y para la ficha. */
export function puedeCorregirElLead(actor: ActorEnLaPersona, dealsDelLead: ReadonlyArray<{ ownerUserId: string | null }>): boolean {
  return corrigeLaPersona(actor, { trabajaUnDealDelLead: dealsDelLead.some((deal) => puedeTrabajarDeal(actor, deal)) });
}

/**
 * Dentro de la transacción: bloquea el lead (`FOR UPDATE`), responde 404 si no existe o su programa
 * está fuera del alcance del actor (ADR 0048, ADR 0149), lee sus deals vigentes y responde 403 si el
 * actor no puede escribir en la persona. Devuelve el lead para escribir sobre él. Con `para: "corregir"` la pregunta es
 * la más estrecha, `puedeCorregirElLead` (corregir su identidad, ticket 546).
 */
export async function bloquearLeadParaEscribir(tx: Db, actor: ActorEnLaPersona, leadId: string, opciones: { para?: "escribir" | "corregir" } = {}) {
  const [lead] = await tx
    .select({ id: leads.id, programId: leads.programId, email: leads.emailNormalizado, cedula: leads.cedula })
    .from(leads)
    .where(eq(leads.id, leadId))
    .for("update");
  // El programa de la ficha del lead (ADR 0149): operativo para quien opera, alcance para quien la ve por rol.
  if (!lead || !(await programaDeFichaDeLead(tx, actor, lead.programId))) {
    throw new ErrorDeApp("No existe la persona.", 404);
  }
  const dealsDelLead = await tx
    .select({ ownerUserId: deals.ownerUserId })
    .from(deals)
    .where(and(eq(deals.leadId, lead.id), eq(deals.programId, lead.programId), vigente(deals)));
  // `programaDeFichaDeLead` ya es cierto aquí (arriba): para el customer success es su membresía.
  if (opciones.para === "corregir" && !puedeCorregirElLead(actor, dealsDelLead)) {
    throw new ErrorDeApp("Solo quien trabaja un deal de esta persona o un administrador pueden corregir sus datos.", 403);
  }
  if (!puedeEscribirEnElLead(actor, dealsDelLead, true)) {
    throw new ErrorDeApp("Solo quien trabaja a esta persona, un administrador o un customer success del programa pueden escribir en ella.", 403);
  }
  return lead;
}
