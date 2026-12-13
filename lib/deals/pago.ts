import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { esFecha } from "@/lib/rangos";
import { cohorts, deals } from "@/lib/db/schema";
import { inicioClasesDelCicloSql, inicioClasesDelDealSql } from "@/lib/cohortes/del-sku";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import type { Rol } from "@/lib/auth/roles";
import { editarConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { incluyendoAnulados } from "@/lib/queries/vigente";
import { puedeTrabajarDeal } from "./permiso";

/**
 * El acuerdo de pago y su fecha límite (ticket 061, ADR 0053).
 *
 * Los acuerdos se conversan, no se pactan en cuotas: el deal guarda una nota
 * (`acuerdo_pago`) y una fecha límite (`fecha_limite_pago`). **El inicio de clases del deal
 * es siempre el límite máximo** (Mani, 28-sep; desde el ADR 0151 punto 1, el más temprano de
 * los SKUs de sus líneas vigentes, `inicioClasesDelDealSql`): es la sugerencia con la
 * que se prellena la fecha y el tope que no se puede pasar. Una sola función decide esa
 * fecha (`fechaLimiteMaxima`) y la usan el motor de etapas, la edición del acuerdo y la
 * cartera, para que las tres hablen de la misma fecha (ADR 0024).
 */

/**
 * Lo mínimo del deal para saber su inicio de clases. Con `id`, el deal ya existe y manda el inicio de
 * los SKUs de sus líneas; sin `id` (un deal que todavía no nace, `abrirDeal`), el del ciclo `cohortId`.
 */
export interface DealParaFecha {
  id: string | null;
  programId: string;
  cohortId: string | null;
}

/** La fecha propia manda; sin ella, el inicio de clases del deal (sus SKUs) y luego el de la cohorte activa del programa. */
export function fechaEfectivaDePago(
  fechaPropia: string | null,
  inicioDelDeal: string | null,
  inicioDeLaActiva: string | null,
): string | null {
  return fechaPropia ?? inicioDelDeal ?? inicioDeLaActiva;
}

/**
 * La fecha máxima de pago de un deal: su inicio de clases, el más temprano de los SKUs de sus
 * líneas vigentes (ADR 0151 punto 1, `inicioClasesDelDealSql`). Un deal que todavía no nace
 * (sin `id`) usa el del ciclo que se le va a asignar. `null` si no hay ninguna fecha de
 * referencia: entonces no hay tope ni sugerencia, y la cartera lo reporta aparte en vez de callarlo.
 *
 * Devuelve `YYYY-MM-DD` (día de Bogotá, como todo el sistema).
 */
export async function fechaLimiteMaxima(db: Db, deal: DealParaFecha): Promise<string | null> {
  let inicio: string | null = null;
  if (deal.id != null) {
    // La fila que se está editando, anulada o no: aquí no se mide nada, se pregunta su fecha.
    const [fila] = await db
      .select({ inicio: inicioClasesDelDealSql() })
      .from(deals)
      .where(and(eq(deals.id, deal.id), eq(deals.programId, deal.programId), incluyendoAnulados(deals)));
    inicio = fila?.inicio ?? null;
  } else if (deal.cohortId != null) {
    const [c] = await db
      .select({ inicio: inicioClasesDelCicloSql() })
      .from(cohorts)
      .where(and(eq(cohorts.id, deal.cohortId), eq(cohorts.programId, deal.programId)));
    inicio = c?.inicio ?? null;
  }
  // El tope no usa la fecha pactada: solo las fechas de los SKUs.
  return fechaEfectivaDePago(null, inicio, null);
}

/** Quien mueve las líneas: el mismo rastro de `editarConRastro`. */
export interface ActorDeReajuste {
  actorId: string | null;
  etiqueta: string;
  origen?: OrigenOperativo;
  reversionId?: string;
  operacionId?: string;
}

/**
 * Única regla tras cualquier mutación de las líneas de un deal (asignar, quitar, anular, cambiar SKU):
 * si la fecha límite pactada quedó después del inicio de clases nuevo del deal (`fechaLimiteMaxima`),
 * baja a ese inicio, con rastro, en la misma transacción. Sin esto, agregar un SKU que arranca antes
 * dejaba una fecha pactada inválida y la cartera, que le da prioridad, vencía tarde (525 fase 2b).
 * Nunca sube una fecha: un inicio más tardío no vuelve inválida la pactada.
 * Devuelve el cambio, o `null` si la fecha seguía siendo válida.
 */
export async function reajustarFechaLimiteAlInicio(
  tx: Db,
  dealId: string,
  actor: ActorDeReajuste,
): Promise<{ anterior: string; nueva: string } | null> {
  // La fila fresca: un paso anterior de la misma transacción pudo cambiar la fecha o la cohorte.
  const [deal] = await tx
    .select({ programId: deals.programId, cohortId: deals.cohortId, fechaLimitePago: deals.fechaLimitePago })
    .from(deals)
    .where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  if (!deal?.fechaLimitePago) return null;
  const maxima = await fechaLimiteMaxima(tx, { id: dealId, programId: deal.programId, cohortId: deal.cohortId });
  if (maxima == null || deal.fechaLimitePago <= maxima) return null;
  await editarConRastro(
    {
      db: tx, tabla: deals, nombreTabla: "deals", actorId: actor.actorId,
      etiqueta: actor.etiqueta, origen: actor.origen ?? "app", reversionId: actor.reversionId, operacionId: actor.operacionId,
    },
    dealId,
    { fechaLimitePago: maxima },
  );
  return { anterior: deal.fechaLimitePago, nueva: maxima };
}

/** Rechaza (422) una fecha límite posterior al inicio de clases del deal. */
export async function exigirFechaLimiteValida(db: Db, deal: DealParaFecha, fecha: string): Promise<void> {
  const maxima = await fechaLimiteMaxima(db, deal);
  // Fechas `YYYY-MM-DD`: la comparación de texto es la de calendario.
  if (maxima != null && fecha > maxima) {
    throw new ErrorDeApp(
      `La fecha límite de pago no puede pasar del inicio de clases de la cohorte (${maxima}).`,
      422,
    );
  }
}

const esquemaAcuerdoDePago = z.object({
  dealId: z.string().uuid("El deal no es válido."),
  /** Texto libre; vacío lo borra. Omitido no lo toca. */
  acuerdoPago: z.string().trim().optional(),
  /** `YYYY-MM-DD`; `null` la borra. Omitida no la toca. */
  fechaLimitePago: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe ser YYYY-MM-DD.")
    .refine(esFecha, "Esa fecha no existe en el calendario.")
    .nullable()
    .optional(),
});
export type DatosAcuerdoDePago = z.input<typeof esquemaAcuerdoDePago>;

/** Quien edita: una persona, con su rol de vista (sale de la sesión). */
export interface ActorDeAcuerdo {
  userId: string;
  rol: Rol;
  operaComoCloser: boolean;
}

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

/**
 * Escribe el acuerdo de pago y/o la fecha límite de un deal, por `editarConRastro` (queda en
 * `change_log`). Lo edita el dueño del deal (`trabajaLeads`) o quien administra; un deal
 * anulado o ya cerrado (Ganado Pagado Completo, Cierre perdido) no tiene nada que acordar.
 */
export async function editarAcuerdoDePago(
  db: Db,
  actor: ActorDeAcuerdo,
  datos: DatosAcuerdoDePago,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<void> {
  return normalizando(async () => {
    const { dealId, acuerdoPago, fechaLimitePago } = esquemaAcuerdoDePago.parse(datos);

    return (db as unknown as Transaccion).transaction(async (tx) => {
      // "Dame la fila que voy a editar" por clave primaria: `incluyendoAnulados` para poder
      // decir "está anulado" en vez de un 404 (si se edita o no es regla de esta función).
      const [deal] = await tx
        .select()
        .from(deals)
        .where(and(eq(deals.id, dealId), incluyendoAnulados(deals)))
        .for("update");
      if (!deal) throw new ErrorDeApp("No existe el deal.", 404);
      if (deal.anuladoEn) throw new ErrorDeApp("El deal está anulado: no se edita su acuerdo de pago.", 409);
      if (deal.etapa === "ganado_completo" || deal.etapa === "cierre_perdido") {
        throw new ErrorDeApp("El deal está cerrado: no tiene acuerdo de pago que editar.", 409);
      }
      if (!puedeTrabajarDeal(actor, deal)) {
        throw new ErrorDeApp("Solo el dueño del deal o un administrador editan su acuerdo de pago.", 403);
      }

      const cambios: Record<string, unknown> = {};
      if (acuerdoPago !== undefined) cambios.acuerdoPago = acuerdoPago === "" ? null : acuerdoPago;
      if (fechaLimitePago !== undefined) {
        if (fechaLimitePago !== null) await exigirFechaLimiteValida(tx, deal, fechaLimitePago);
        cambios.fechaLimitePago = fechaLimitePago;
      }
      if (Object.keys(cambios).length === 0) return;

      await editarConRastro(
        { db: tx, tabla: deals, nombreTabla: "deals", actorId: actor.userId, etiqueta: deal.id, origen: opciones.origen ?? "app" },
        deal.id,
        cambios,
      );
    });
  });
}
