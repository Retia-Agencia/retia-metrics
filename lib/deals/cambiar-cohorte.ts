import { eq } from "drizzle-orm";
import { cohorts, dealActividades, deals } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { crearConRastro, editarConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { fechaLimiteMaxima } from "./pago";
import { limpiarPendientePorCambioDeCohorte } from "./mover-etapa";
import { cambiarSkuDeLineaConCupo } from "./lineas";

type FilaDeal = typeof deals.$inferSelect;
type FilaCohorte = typeof cohorts.$inferSelect;

export interface CambioDeCohorteEscrito {
  origenCodigo: string;
  destinoCodigo: string;
  fechaLimiteAjustada: string | null;
}

/**
 * La unica escritura de un cambio de cohorte. El llamador valida si el destino es
 * admisible para su caso; esta funcion escribe cohort_id, el ajuste del plazo y la nota
 * en la MISMA transaccion y con el mismo rastro.
 */
export async function cambiarCohorteDelDeal(
  tx: Db,
  datos: {
    deal: FilaDeal;
    destino: FilaCohorte;
    actorId: string;
    etiqueta: string;
    nota: (origenCodigo: string, destinoCodigo: string) => string;
    limpiarProximaCohorte?: boolean;
    userIdDeNota?: string | null;
    /** Conserva literalmente la nota del llamador, sin anexar el ajuste del plazo. */
    notaExacta?: boolean;
    reversionId?: string;
    origen?: OrigenOperativo;
  },
): Promise<CambioDeCohorteEscrito> {
  let origenCodigo = "sin cohorte";
  if (datos.deal.cohortId) {
    const [origen] = await tx
      .select({ codigo: cohorts.codigo })
      .from(cohorts)
      .where(eq(cohorts.id, datos.deal.cohortId));
    origenCodigo = origen?.codigo ?? origenCodigo;
  }

  await cambiarSkuDeLineaConCupo(tx, {
    deal: datos.deal,
    cohortId: datos.destino.id,
    actorId: datos.actorId,
    etiqueta: datos.etiqueta,
    origen: datos.origen,
    reversionId: datos.reversionId,
  });

  const cambios: Record<string, unknown> = {};
  let fechaLimiteAjustada: string | null = null;
  // Ya con la línea cambiada: el tope es el inicio de clases del deal, el más temprano de sus SKUs (ADR 0151 punto 1).
  const maxima = await fechaLimiteMaxima(tx, {
    id: datos.deal.id,
    programId: datos.deal.programId,
    cohortId: datos.destino.id,
  });
  if (datos.deal.fechaLimitePago != null && maxima != null && datos.deal.fechaLimitePago > maxima) {
    cambios.fechaLimitePago = maxima;
    fechaLimiteAjustada = maxima;
  }

  if (Object.keys(cambios).length > 0) {
    await editarConRastro(
      {
        db: tx,
        tabla: deals,
        nombreTabla: "deals",
        actorId: datos.actorId,
        etiqueta: datos.etiqueta,
        reversionId: datos.reversionId,
        origen: datos.origen ?? "app",
      },
      datos.deal.id,
      cambios,
    );
  }
  if (datos.limpiarProximaCohorte) {
    await limpiarPendientePorCambioDeCohorte(tx, datos.deal, datos.actorId, datos.etiqueta, datos.reversionId);
  }
  await crearConRastro(
    {
      db: tx,
      tabla: dealActividades,
      nombreTabla: "deal_actividades",
      actorId: datos.actorId,
      etiqueta: datos.etiqueta,
      reversionId: datos.reversionId,
      origen: datos.origen ?? "app",
    },
    {
      dealId: datos.deal.id,
      tipo: "nota",
      userId: datos.userIdDeNota === undefined ? datos.actorId : datos.userIdDeNota,
      nota:
        datos.nota(origenCodigo, datos.destino.codigo)
        + (!datos.notaExacta && fechaLimiteAjustada
          ? ` (La fecha límite de pago pasó de ${datos.deal.fechaLimitePago} a ${fechaLimiteAjustada}, el inicio de clases.)`
          : ""),
    },
  );

  return { origenCodigo, destinoCodigo: datos.destino.codigo, fechaLimiteAjustada };
}
