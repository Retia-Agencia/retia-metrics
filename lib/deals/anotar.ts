import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { esquemaDiaDeCalendario } from "@/lib/rangos";
import { trabajaLeads } from "@/lib/auth/roles";
import { crearConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { calls, dealActividades, deals } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { exigirTextoDelMotivo } from "@/lib/deals/motivo-con-texto";
import { normalizando } from "@/lib/errors-zod";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { cambiarDuenoDeal } from "./cambiar-dueno";
import { ETAPAS, NOMBRE_DE_ETAPA, NOMBRE_DE_PENDIENTE, pendientesParaAnotar, type EtapaDeal, type PendienteDeal } from "./etapas";
import { dealBloqueadoConLead } from "./leer-deal";
import { moverEtapa } from "./mover-etapa";
import { puedeTrabajarDeal, type ActorDeDeal } from "./permiso";
import type { CambioHecho } from "./resumen-del-cambio";

const dia = esquemaDiaDeCalendario;
const comentario = z.string().trim().max(4000, "El comentario es muy largo.").optional();

export const esquemaAnotar = z.object({
  dealId: z.string().uuid("El deal no es válido."),
  comentario,
  proximoContacto: dia.optional(),
  reagenda: z.object({
    motivoId: z.string().uuid("El motivo de re-agenda no es válido."),
  }).strict().optional(),
}).superRefine((datos, ctx) => {
  const cuantos = Number(datos.proximoContacto !== undefined)
    + Number(datos.reagenda !== undefined);
  if (cuantos > 1) ctx.addIssue({ code: "custom", message: "Una anotación solo puede dejar un pendiente." });
  if ((cuantos === 0 || datos.proximoContacto !== undefined) && !datos.comentario) {
    ctx.addIssue({ code: "custom", path: ["comentario"], message: "Escribe un comentario." });
  }
});

export type DatosAnotar = z.input<typeof esquemaAnotar>;

export interface AnotacionHecha {
  /** La nota que dejó la anotación (`deal_actividades`). */
  actividadId: string;
  etapaAntes: EtapaDeal;
  etapaDespues: EtapaDeal;
  pendientePuesto: PendienteDeal | null;
  fecha: string | null;
  cambio: CambioHecho;
}

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

export async function anotar(
  db: Db,
  actor: ActorDeDeal,
  entrada: DatosAnotar,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<AnotacionHecha> {
  return normalizando(async () => {
    const datos = esquemaAnotar.parse(entrada);
    return (db as unknown as Transaccion).transaction(async (tx) => {
      const { deal: original, emailLead } = await dealBloqueadoConLead(tx, datos.dealId);
      if (original.anuladoEn) throw new ErrorDeApp("El deal está anulado: no recibe anotaciones.", 409);

      const seAduena = original.ownerUserId == null && trabajaLeads(actor);
      if (!seAduena && !puedeTrabajarDeal(actor, original)) {
        throw new ErrorDeApp(
          original.ownerUserId == null
            ? "Este deal no tiene dueño: reclámalo antes de anotar."
            : "Solo el dueño del deal o un administrador pueden anotarlo.",
          403,
        );
      }
      if (seAduena) {
        await cambiarDuenoDeal(tx, {
          dealId: original.id,
          ownerActual: null,
          ownerNuevo: actor.userId,
          actorId: actor.userId,
          etiqueta: emailLead,
          origen: opciones.origen,
        });
      }

      if (datos.reagenda) {
        const [citaViva] = await tx
          .select({ id: calls.id })
          .from(calls)
          .where(and(eq(calls.dealId, original.id), eq(calls.resultado, "agendada"), vigente(calls)));
        if (citaViva) {
          throw new ErrorDeApp("Esta cita se resuelve desde Resultado, en la llamada.", 409);
        }
      }

      const opcionSolicitada: PendienteDeal | null = datos.proximoContacto !== undefined
        ? "seguimiento"
        : datos.reagenda !== undefined
          ? "reagenda"
          : null;
      if (opcionSolicitada && !pendientesParaAnotar(original.etapa).includes(opcionSolicitada)) {
        const permitidas = ETAPAS.filter((etapa) => pendientesParaAnotar(etapa).includes(opcionSolicitada)).map((etapa) => NOMBRE_DE_ETAPA[etapa]);
        throw new ErrorDeApp(
          `Ese próximo paso (${NOMBRE_DE_PENDIENTE[opcionSolicitada]}) no está permitido desde la etapa actual (${NOMBRE_DE_ETAPA[original.etapa]}).${permitidas.length ? ` Solo se puede en: ${permitidas.join(", ")}.` : ""} Para otra etapa, mueve el deal con su fecha de seguimiento.`,
          409,
        );
      }
      if (datos.reagenda) {
        await exigirTextoDelMotivo(tx, datos.reagenda.motivoId, "reagenda", datos.comentario);
      }

      const actividadId = await crearConRastro(
        { db: tx, tabla: dealActividades, nombreTabla: "deal_actividades", actorId: actor.userId, etiqueta: emailLead, origen: opciones.origen ?? "app" },
        {
          dealId: original.id,
          tipo: "nota",
          canal: null,
          userId: actor.userId,
          fecha: new Date(),
          nota: datos.comentario ?? null,
          proximoContacto: datos.proximoContacto ?? null,
          pendientePuesto: opcionSolicitada,
        },
      );

      const etapa = original.etapa;
      let pendiente: PendienteDeal | null = original.pendiente;
      // Anotar NUNCA mueve de etapa (ticket 228, Mani 9-oct): la tarjeta Transición ya decía
      // que Anotar "deja un comentario o el próximo paso sin cambiar la etapa". Pasar de
      // Potencial/Registrado a En gestión es ahora una respuesta de "Mover a" (E1, pasó de
      // sistema a ambos), con comentario obligatorio dentro del diálogo de mover.

      if (datos.proximoContacto) {
        const mov = await moverEtapa(tx, {
          dealId: original.id,
          a: etapa,
          pendiente: "seguimiento",
          actor: { tipo: "usuario", userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser },
          datos: { fechaSeguimiento: datos.proximoContacto },
          origen: opciones.origen,
        });
        pendiente = mov.pendienteA;
      } else if (datos.reagenda) {
        // En Agendado sin cita viva, Re-agenda ya quedó puesta al resolver la cita anterior.
        // En las demás etapas, Anotar deja el pendiente sin crear ni mover ninguna cita.
        if (original.etapa !== "agendado") {
          const mov = await moverEtapa(tx, {
            dealId: original.id,
            a: etapa,
            pendiente: "reagenda",
            motivoId: datos.reagenda.motivoId,
            actor: { tipo: "usuario", userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser },
            origen: opciones.origen,
          });
          pendiente = mov.pendienteA;
        }
      }

      // El aviso se arma desde lo que quedó ESCRITO en el deal al final de la transacción.
      const [final] = await tx
        .select({ etapa: deals.etapa, pendiente: deals.pendiente, fechaSeguimiento: deals.fechaSeguimiento })
        .from(deals)
        .where(and(eq(deals.id, original.id), incluyendoAnulados(deals)));
      if (!final) throw new ErrorDeApp("No existe el deal.", 404);

      const cambio: CambioHecho = {
        etapaAntes: original.etapa,
        etapaDespues: final.etapa,
        pendienteAntes: original.pendiente,
        pendienteDespues: final.pendiente,
        fechaPendiente: final.pendiente === "seguimiento" ? final.fechaSeguimiento : null,
        llamadaCreada: null,
        abonoRegistrado: null,
        cohorteCambiada: null,
      };

      return {
        actividadId,
        etapaAntes: original.etapa,
        etapaDespues: etapa,
        pendientePuesto: pendiente,
        fecha: datos.proximoContacto ?? null,
        cambio,
      };
    });
  });
}
