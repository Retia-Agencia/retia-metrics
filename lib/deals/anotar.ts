import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { trabajaLeads } from "@/lib/auth/roles";
import { crearConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { calls, cohorts, dealActividades, deals } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { exigirTextoDelMotivo } from "@/lib/deals/motivo-con-texto";
import { normalizando } from "@/lib/errors-zod";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { cambiarDuenoDeal } from "./cambiar-dueno";
import { pendientesParaAnotar, type EtapaDeal, type PendienteDeal } from "./etapas";
import { dealBloqueadoConLead } from "./leer-deal";
import { moverEtapa } from "./mover-etapa";
import { puedeTrabajarDeal, type ActorDeDeal } from "./permiso";
import type { CambioHecho } from "./resumen-del-cambio";
import { columnasCohorteConEstado } from "@/lib/cohortes/estado";
import { hoyEnBogota } from "@/lib/format";

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe ser YYYY-MM-DD.");
const comentario = z.string().trim().max(4000, "El comentario es muy largo.").optional();

export const esquemaAnotar = z.object({
  dealId: z.string().uuid("El deal no es válido."),
  comentario,
  proximoContacto: dia.optional(),
  proximaCohorte: z.union([
    z.object({ cohorteDestinoId: z.string().uuid("La cohorte destino no es válida.") }).strict(),
    z.object({
      textoCohorte: z.string().trim().min(1, "Escribe a qué cohorte quiere entrar.").max(120, "La cohorte es muy larga."),
    }).strict(),
  ]).optional(),
  reagenda: z.object({
    motivoId: z.string().uuid("El motivo de re-agenda no es válido."),
  }).strict().optional(),
}).superRefine((datos, ctx) => {
  const cuantos = Number(datos.proximoContacto !== undefined)
    + Number(datos.proximaCohorte !== undefined)
    + Number(datos.reagenda !== undefined);
  if (cuantos > 1) ctx.addIssue({ code: "custom", message: "Una anotación solo puede dejar un pendiente." });
  if ((cuantos === 0 || datos.proximoContacto !== undefined) && !datos.comentario) {
    ctx.addIssue({ code: "custom", path: ["comentario"], message: "Escribe un comentario." });
  }
});

export type DatosAnotar = z.input<typeof esquemaAnotar>;

export interface AnotacionHecha {
  /** La nota que dejó la anotación (`deal_actividades`); `null` si solo movió la cohorte sin comentario. */
  actividadId: string | null;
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
        : datos.proximaCohorte !== undefined
          ? "proxima_cohorte"
          : datos.reagenda !== undefined
            ? "reagenda"
            : null;
      if (opcionSolicitada && !pendientesParaAnotar(original.etapa, original.pendiente).includes(opcionSolicitada)) {
        throw new ErrorDeApp("Ese próximo paso no está permitido desde la etapa actual.", 409);
      }
      if (datos.reagenda) {
        await exigirTextoDelMotivo(tx, datos.reagenda.motivoId, "reagenda", datos.comentario);
      }

      let actividadId: string | null = null;
      if (!datos.proximaCohorte || datos.comentario) {
        actividadId = await crearConRastro(
          { db: tx, tabla: dealActividades, nombreTabla: "deal_actividades", actorId: actor.userId, etiqueta: emailLead, origen: opciones.origen ?? "app" },
          {
            dealId: original.id,
            tipo: "nota",
            canal: null,
            userId: actor.userId,
            fecha: new Date(),
            nota: datos.comentario ?? null,
            proximoContacto: datos.proximoContacto ?? null,
            pendientePuesto: datos.proximaCohorte ? null : opcionSolicitada,
          },
        );
      }

      if (datos.proximaCohorte && "textoCohorte" in datos.proximaCohorte) {
        await crearConRastro(
          { db: tx, tabla: dealActividades, nombreTabla: "deal_actividades", actorId: actor.userId, etiqueta: emailLead, origen: opciones.origen ?? "app" },
          {
            dealId: original.id,
            tipo: "nota",
            userId: null,
            nota: `Esperando cohorte: ${datos.proximaCohorte.textoCohorte}`,
          },
        );
      }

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
      } else if (datos.proximaCohorte) {
        if ("textoCohorte" in datos.proximaCohorte) {
          const mov = await moverEtapa(tx, {
            dealId: original.id,
            a: etapa,
            pendiente: "proxima_cohorte",
            actor: { tipo: "usuario", userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser },
            datos: { cohorteDestinoId: null, cohorteDestinoTexto: datos.proximaCohorte.textoCohorte },
            origen: opciones.origen,
          });
          pendiente = mov.pendienteA;
        } else {
        const [destino] = await tx
          .select(columnasCohorteConEstado(hoyEnBogota()))
          .from(cohorts)
          .where(eq(cohorts.id, datos.proximaCohorte.cohorteDestinoId));
        if (!destino || destino.programId !== original.programId) {
          throw new ErrorDeApp("La cohorte destino no existe o es de otro programa.", 422);
        }
        if (destino.id === original.cohortId) {
          throw new ErrorDeApp("La cohorte destino tiene que ser distinta a la actual.", 422);
        }
        if (destino.estado !== "futuro") {
          throw new ErrorDeApp("Próxima cohorte solo admite una cohorte futura.", 409);
        }
        const mov = await moverEtapa(tx, {
          dealId: original.id,
          a: etapa,
          pendiente: "proxima_cohorte",
          actor: { tipo: "usuario", userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser },
          datos: { cohorteDestinoId: destino.id, cohorteDestinoTexto: null },
          origen: opciones.origen,
        });
        await crearConRastro(
          { db: tx, tabla: dealActividades, nombreTabla: "deal_actividades", actorId: actor.userId, etiqueta: emailLead, origen: opciones.origen ?? "app" },
          { dealId: original.id, tipo: "nota", userId: null, nota: `Cohorte asignada: ${destino.codigo}` },
        );
        pendiente = mov.pendienteA;
        }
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
