import { z } from "zod";
import { dealActividades } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { and, eq } from "drizzle-orm";
import { incluyendoAnulados } from "@/lib/queries/vigente";
import { trabajaLeads } from "@/lib/auth/roles";
import { dealBloqueadoConLead } from "./leer-deal";
import { puedeTrabajarDeal, type ActorDeDeal } from "./permiso";
import { moverEtapa } from "./mover-etapa";
import { etapaTrasActividad } from "./actividad-mueve";
import { cambiarDuenoDeal } from "./cambiar-dueno";

/**
 * Registrar una actividad de un deal: contacto o nota.
 *
 * - La primera actividad comercial mueve Potencial/Registrado a En gestión; un contacto
 *   logrado continúa a Contactado. Una nota de una persona deja Potencial/Registrado
 *   en En gestión.
 * - **`canal` es texto libre**, no catalogo: la UI sugiere WhatsApp, Llamada, Correo con un
 *   `datalist` y deja escribir otro. Si algun dia hay que reportar por canal, pasa a molde.
 * - Quien la registra sale de la sesion (`userId` = el actor), nunca del input. Un contacto
 *   siempre es de una persona (CHECK `deal_actividades_contacto_con_usuario`).
 * - Solo sobre un deal vigente. Puede quien trabaja el deal (dueño o administrador). Un deal
 *   cerrado si admite notas: "por que se perdio" se escribe DESPUES de cerrar.
 *
 * `fecha` es un INSTANTE; ausente = ahora. La arma quien llama, en Bogota (`-05:00`).
 */
const esquemaRegistrarActividad = z.object({
  dealId: z.string().uuid("El deal no es válido."),
  tipo: z.enum(["contacto", "nota"], { message: "El tipo tiene que ser contacto o nota." }),
  canal: z.string().trim().max(60, "El canal es muy largo.").optional(),
  fecha: z.date({ message: "La fecha no es válida." }).optional(),
  nota: z.string().trim().min(1, "Escribe qué pasó.").max(4000, "La nota es muy larga."),
});
export type DatosRegistrarActividad = z.input<typeof esquemaRegistrarActividad>;

const vacioAUndefined = (valor: unknown) =>
  typeof valor === "string" && valor.trim() === "" ? undefined : valor;
export const esquemaActividad = z.object({
  dealId: z.string().uuid("Deal inválido."),
  tipo: z.enum(["contacto", "nota"]),
  canal: z.preprocess(vacioAUndefined, z.string().max(60).optional()),
  nota: z.string(),
});
export type EntradaActividad = z.input<typeof esquemaActividad>;

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

export async function registrarActividad(
  db: Db,
  actor: ActorDeDeal,
  datos: DatosRegistrarActividad,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<string> {
  return normalizando(async () => {
    const { dealId, tipo, canal, fecha, nota } = esquemaRegistrarActividad.parse(datos);

    return (db as unknown as Transaccion).transaction(async (tx) => {
      const { deal, emailLead } = await dealBloqueadoConLead(tx, dealId);
      if (deal.anuladoEn) throw new ErrorDeApp("El deal está anulado: no recibe actividades.", 409);
      const seAdueña = deal.ownerUserId == null && trabajaLeads(actor);
      if (!seAdueña && !puedeTrabajarDeal(actor, deal)) {
        throw new ErrorDeApp(
          deal.ownerUserId == null
            ? "Este deal no tiene dueño: reclámalo antes de registrar una actividad."
            : "Solo el dueño del deal o un administrador registran sus actividades.",
          403,
        );
      }

      if (seAdueña) {
        await cambiarDuenoDeal(tx, {
          dealId: deal.id,
          ownerActual: null,
          ownerNuevo: actor.userId,
          actorId: actor.userId,
          etiqueta: emailLead,
          origen: opciones.origen,
        });
      }

      const actividadId = await crearConRastro(
        { db: tx, tabla: dealActividades, nombreTabla: "deal_actividades", actorId: actor.userId, etiqueta: emailLead, origen: opciones.origen ?? "app" },
        {
          dealId: deal.id,
          tipo,
          canal: canal ? canal : null,
          userId: actor.userId,
          fecha: fecha ?? new Date(),
          nota,
        },
      );

      let etapa = deal.etapa;
      const sistema = { tipo: "sistema", porUsuario: actor.userId } as const;
      // A dónde va lo decide `etapaTrasActividad`, la misma regla con la que la ficha lo explica.
      const destino = etapaTrasActividad(etapa, tipo);
      if (destino !== etapa && etapa !== "en_gestion") {
        const hecho = await moverEtapa(tx, { dealId: deal.id, a: "en_gestion", actor: sistema, origen: opciones.origen });
        etapa = hecho.a;
      }
      if (destino === "contactado" && etapa === "en_gestion") {
        const hecho = await moverEtapa(tx, { dealId: deal.id, a: "contactado", actor: sistema, origen: opciones.origen });
        etapa = hecho.a;
      }
      return actividadId;
    });
  });
}

/** Anula una actividad mal registrada; desde ese instante deja de contar como gestión o contacto. */
export async function anularActividad(
  db: Db,
  actor: ActorDeDeal,
  datos: { actividadId: string; motivo?: string | null },
  contexto: { reversionId?: string; permisoValidado?: true; origen?: OrigenOperativo } = {},
): Promise<void> {
  return normalizando(async () => {
    const motivo = datos.motivo?.trim() || null;
    return (db as unknown as Transaccion).transaction(async (tx) => {
      const [actividad] = await tx.select().from(dealActividades)
        .where(and(eq(dealActividades.id, datos.actividadId), incluyendoAnulados(dealActividades)));
      if (!actividad) throw new ErrorDeApp("No existe la actividad.", 404);
      const { deal, emailLead } = await dealBloqueadoConLead(tx, actividad.dealId);
      if (actividad.anuladoEn) throw new ErrorDeApp("La actividad ya está anulada.", 409);
      if (!contexto?.permisoValidado && !puedeTrabajarDeal(actor, deal)) throw new ErrorDeApp("No puedes anular esta actividad.", 403);
      await editarConRastro(
        { db: tx, tabla: dealActividades, nombreTabla: "deal_actividades", actorId: actor.userId, etiqueta: emailLead, reversionId: contexto.reversionId, operacionId: crypto.randomUUID(), origen: contexto.origen ?? "app" },
        actividad.id,
        { anuladoEn: new Date(), anuladoPor: actor.userId, motivoAnulacion: motivo },
      );
    });
  });
}
