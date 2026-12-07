import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { programaDeFichaDeLead } from "@/lib/auth/operacion";
import { fijaCedula, type Rol } from "@/lib/auth/roles";
import { editarConRastro } from "@/lib/crm/rastro";
import { deals, leads } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { puedeTrabajarDeal } from "@/lib/deals/permiso";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { LARGO_MAXIMO_DE_CEDULA, normalizarCedula } from "@/lib/leads/cedula";
import { vigente } from "@/lib/queries/vigente";

/** La única escritura de `leads.cedula` (ticket 517). La normalización vive en `./cedula`. */

/** Vacío después de normalizar = borrar la cédula (`null`). */
export const esquemaFijarCedula = z.object({
  leadId: z.string().uuid("La persona no es válida."),
  cedula: z.string().max(60, "La cédula es demasiado larga.").transform(normalizarCedula)
    .refine((c) => c.length <= LARGO_MAXIMO_DE_CEDULA, `La cédula no puede pasar de ${LARGO_MAXIMO_DE_CEDULA} caracteres.`),
});
export type DatosFijarCedula = z.input<typeof esquemaFijarCedula>;

export interface ActorDeCedula {
  userId: string;
  rol: Rol;
  operaComoCloser: boolean;
}

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

/**
 * ¿Puede este actor escribir la cédula de ESTE lead? UNA sola respuesta, para la reja del
 * servidor y para la proyección de las pantallas. La decisión es por capacidad (`fijaCedula`,
 * `lib/auth/roles.ts`); aquí solo se traducen los hechos del lead: si el actor trabaja alguno
 * de sus deals vigentes (`puedeTrabajarDeal`) y si el programa está en su alcance (para el
 * customer success, su membresía activa).
 */
export function puedeFijarCedulaDelLead(
  actor: ActorDeCedula,
  dealsDelLead: ReadonlyArray<{ ownerUserId: string | null }>,
  programaEnSuAlcance: boolean,
): boolean {
  return fijaCedula(actor, {
    trabajaUnDealDelLead: dealsDelLead.some((deal) => puedeTrabajarDeal(actor, deal)),
    membresiaActiva: programaEnSuAlcance,
  });
}

/**
 * Escribe (o borra) la cédula de un lead y deja rastro en `change_log` con el actor, el valor
 * anterior y el nuevo. Es la ÚNICA escritura de `leads.cedula`. El actor sale de la sesión, nunca
 * del input; el lead de un programa fuera del alcance responde 404 igual que uno inexistente
 * (ADR 0048). Devuelve la cédula guardada, o `null` si quedó vacía.
 */
export async function fijarCedula(db: Db, actor: ActorDeCedula, datos: DatosFijarCedula): Promise<{ cedula: string | null }> {
  return normalizando(async () => {
    const { leadId, cedula } = esquemaFijarCedula.parse(datos);
    return (db as unknown as Transaccion).transaction(async (tx) => {
      const [lead] = await tx
        .select({ id: leads.id, programId: leads.programId, email: leads.emailNormalizado })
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
      if (!puedeFijarCedulaDelLead(actor, dealsDelLead, true)) {
        throw new ErrorDeApp("Solo quien trabaja a esta persona, un administrador o un customer success del programa pueden escribir su cédula.", 403);
      }
      const valor = cedula === "" ? null : cedula;
      await editarConRastro(
        { db: tx, tabla: leads, nombreTabla: "leads", actorId: actor.userId, etiqueta: lead.email },
        lead.id,
        { cedula: valor },
      );
      return { cedula: valor };
    });
  });
}
