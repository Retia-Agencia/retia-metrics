import { z } from "zod";
import { editarConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { leads } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { normalizando } from "@/lib/errors-zod";
import { LARGO_MAXIMO_DE_CEDULA, normalizarCedula } from "@/lib/leads/cedula";
import { bloquearLeadParaEscribir, type ActorEnLaPersona, type Transaccion } from "@/lib/leads/escribir-en-la-persona";

/** La única escritura de `leads.cedula` (ticket 517). La normalización vive en `./cedula`. */

/** Vacío después de normalizar = borrar la cédula (`null`). */
const esquemaFijarCedula = z.object({
  leadId: z.string().uuid("La persona no es válida."),
  cedula: z.string().max(60, "La cédula es demasiado larga.").transform(normalizarCedula)
    .refine((c) => c.length <= LARGO_MAXIMO_DE_CEDULA, `La cédula no puede pasar de ${LARGO_MAXIMO_DE_CEDULA} caracteres.`),
});
export type DatosFijarCedula = z.input<typeof esquemaFijarCedula>;

/**
 * Escribe (o borra) la cédula de un lead y deja rastro en `change_log` con el actor, el valor
 * anterior y el nuevo. Es la ÚNICA escritura de `leads.cedula`. El actor sale de la sesión, nunca
 * del input; el lead de un programa fuera del alcance responde 404 igual que uno inexistente
 * (ADR 0048). Devuelve la cédula guardada, o `null` si quedó vacía. Con `soloSiFalta` respeta la que ya
 * exista: se decide con el lead bloqueado, porque el formulario que la pidió pudo abrirse antes de que otro la guardara.
 * `operacionId` la pasa la corrección de la persona (`corregir-persona.ts`), que escribe la cédula junto con los demás datos.
 */
export async function fijarCedula(
  db: Db,
  actor: ActorEnLaPersona,
  datos: DatosFijarCedula,
  opciones: { soloSiFalta?: boolean; operacionId?: string; origen?: OrigenOperativo } = {},
): Promise<{ cedula: string | null }> {
  return normalizando(async () => {
    const { leadId, cedula } = esquemaFijarCedula.parse(datos);
    return (db as unknown as Transaccion).transaction(async (tx) => {
      const lead = await bloquearLeadParaEscribir(tx, actor, leadId);
      if (opciones.soloSiFalta && lead.cedula) return { cedula: lead.cedula };
      const valor = cedula === "" ? null : cedula;
      await editarConRastro(
        { db: tx, tabla: leads, nombreTabla: "leads", actorId: actor.userId, etiqueta: lead.email, operacionId: opciones.operacionId, origen: opciones.origen },
        lead.id,
        { cedula: valor },
      );
      return { cedula: valor };
    });
  });
}
