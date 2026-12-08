import { and, asc, eq, gte, lte, ne, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import { manejaPauta } from "@/lib/auth/roles";
import { cuentasPublicitarias, planInversion } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { esViolacionExclusion } from "@/lib/db/errores";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { fechaCorta } from "@/lib/format";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import type { TramoDePlan } from "@/lib/pauta/plan-de-inversion";
import { exigirProgramaEnAlcance, type ActorConAcceso } from "./acceso-programa";
import { moldeDeCatalogo } from "./molde";

/**
 * El plan de inversión diario por cuenta de Meta (ticket 417), sobre el molde de catálogo: cada alta, edición o
 * desactivación deja su fila en `change_log` con quien la hizo. Lo edita quien maneja pauta (`manejaPauta`: paid
 * trafficker, gerente y developer), dentro de su alcance de programas (`exigirProgramaEnAlcance`: el paid trafficker
 * no tiene membresías, entra por su alcance, ADR 0094).
 *
 * La moneda NO la escribe nadie: es la de la cuenta, leída aquí al guardar (nada se convierte al guardar; AGENTS.md
 * «moneda visible»). El programa tampoco: es el de la cuenta, y una cuenta de otro programa no existe para este.
 */

export const MONEDAS_DE_PLAN = ["COP", "USD"] as const;

/** El único esquema de la entidad. `montoDiario` es lo que la cuenta planea gastar CADA día del tramo. */
export const esquemaPlanInversion = z.object({
  cuentaId: z.string().uuid("Cuenta de Meta inválida."),
  programId: z.string().uuid("Programa inválido."),
  desde: z.iso.date("La fecha de inicio no es válida."),
  hasta: z.iso.date("La fecha final no es válida."),
  montoDiario: z.coerce
    .number({ message: "El monto diario es un número." })
    .min(0, "El monto diario no puede ser negativo.")
    .max(999_999_999_999, "El monto diario es demasiado grande.")
    .transform((n) => n.toFixed(2)),
  moneda: z.enum(MONEDAS_DE_PLAN, { message: "La moneda es COP o USD." }),
}).refine((tramo) => tramo.hasta >= tramo.desde, { message: "La fecha final no puede ser anterior a la de inicio.", path: ["hasta"] });

/** Lo que la pantalla manda: la cuenta, las fechas y el monto. El programa y la moneda los pone el servidor. */
export interface EntradaTramoDePlan {
  cuentaId: string;
  desde: string;
  hasta: string;
  montoDiario: number | string;
}

export interface TramoDelPrograma {
  id: string;
  cuentaId: string;
  cuenta: string;
  desde: string;
  hasta: string;
  montoDiario: number;
  moneda: "COP" | "USD";
}

function catalogo(db: Db) {
  return moldeDeCatalogo(
    {
      tabla: planInversion,
      nombreTabla: "plan_inversion",
      esquema: esquemaPlanInversion,
      etiqueta: (fila) => `Plan del ${String(fila.desde)} al ${String(fila.hasta)}`,
      nombreEntidad: "un tramo del plan de inversión",
    },
    db,
  );
}

type Actor = ActorConAcceso;

async function exigirEdicion(db: Db, actor: Actor, programId: string): Promise<void> {
  if (!manejaPauta(actor.rol)) throw new ErrorDeApp("Solo quien maneja pauta cambia el plan de inversión.", 403);
  await exigirProgramaEnAlcance(db, actor, programId, "No puedes cambiar el plan de inversión de este programa.");
}

/** La cuenta, solo si es de ESTE programa (programa como frontera): una ajena responde igual que una que no existe. */
async function cuentaDelPrograma(db: Db, programId: string, cuentaId: string) {
  const [cuenta] = await db
    .select({ id: cuentasPublicitarias.id, moneda: cuentasPublicitarias.moneda, programId: cuentasPublicitarias.programId })
    .from(cuentasPublicitarias)
    .where(and(eq(cuentasPublicitarias.id, cuentaId), eq(cuentasPublicitarias.programId, programId)));
  if (!cuenta) throw new ErrorDeApp("No existe esa cuenta de Meta en el programa.", 404);
  return cuenta;
}

/** El mensaje del cruce de tramos, con las fechas del tramo que ya ocupa esos días. */
function mensajeDeCruce(otro: { desde: string; hasta: string } | null): string {
  const cual = otro ? ` (del ${fechaCorta(otro.desde)} al ${fechaCorta(otro.hasta)})` : "";
  return `Ese tramo se cruza con otro tramo activo de la misma cuenta${cual}. Edita ese tramo o desactívalo primero: un día de una cuenta tiene un solo plan.`;
}

async function tramoQueSeCruza(db: Db, tramo: { cuentaId: string; desde: string; hasta: string }, sinContar?: string) {
  const [otro] = await db
    .select({ desde: planInversion.desde, hasta: planInversion.hasta })
    .from(planInversion)
    .where(and(
      eq(planInversion.cuentaId, tramo.cuentaId),
      eq(planInversion.activo, true),
      lte(planInversion.desde, tramo.hasta),
      gte(planInversion.hasta, tramo.desde),
      sinContar ? ne(planInversion.id, sinContar) : undefined,
    ))
    .limit(1);
  return otro ?? null;
}

/**
 * Crea un tramo o, con `id`, lo edita. El prechequeo da el mensaje con las fechas del tramo que estorba; el EXCLUDE de
 * la base cierra la carrera entre el prechequeo y la escritura con el mismo mensaje, nunca con el error de Postgres.
 */
export async function guardarTramoDePlan(
  db: Db,
  actor: Actor,
  programId: string,
  input: EntradaTramoDePlan & { id?: string },
  opciones: { origen?: OrigenOperativo } = {},
): Promise<TramoDelPrograma> {
  return normalizando(async () => {
    await exigirEdicion(db, actor, programId);
    let cuentaId = input.cuentaId;
    if (input.id) {
      const [actual] = await db
        .select({ cuentaId: planInversion.cuentaId, programId: planInversion.programId })
        .from(planInversion)
        .where(eq(planInversion.id, input.id));
      if (!actual || actual.programId !== programId) throw new ErrorDeApp("No existe ese tramo del plan en el programa.", 404);
      // Un tramo es de su cuenta: cambiarla sería otro tramo. La cuenta del input se ignora al editar.
      cuentaId = actual.cuentaId;
    }
    const cuenta = await cuentaDelPrograma(db, programId, cuentaId);
    const datos = esquemaPlanInversion.parse({
      cuentaId: cuenta.id,
      programId: cuenta.programId,
      desde: input.desde,
      hasta: input.hasta,
      montoDiario: input.montoDiario,
      moneda: cuenta.moneda,
    });
    const otro = await tramoQueSeCruza(db, datos, input.id);
    if (otro) throw new ErrorDeApp(mensajeDeCruce(otro), 409);
    const molde = catalogo(db);
    let id: string;
    try {
      id = input.id
        ? (await molde.editar(actor.id, input.id, datos, opciones.origen)).id
        : (await molde.crear(actor.id, datos, opciones.origen)).id;
    } catch (error) {
      if (esViolacionExclusion(error)) throw new ErrorDeApp(mensajeDeCruce(null), 409);
      throw error;
    }
    return (await leerTramos(db, programId, id))[0];
  });
}

/** Desactiva un tramo (deja de contar en la tabla de Pauta). No se borra: queda su rastro. */
export async function desactivarTramoDePlan(
  db: Db,
  actor: Actor,
  programId: string,
  id: string,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<void> {
  return normalizando(async () => {
    await exigirEdicion(db, actor, programId);
    const [actual] = await db.select({ programId: planInversion.programId }).from(planInversion).where(eq(planInversion.id, id));
    if (!actual || actual.programId !== programId) throw new ErrorDeApp("No existe ese tramo del plan en el programa.", 404);
    await catalogo(db).desactivar(actor.id, id, opciones.origen);
  });
}

async function leerTramos(db: Db, programId: string, id?: string): Promise<TramoDelPrograma[]> {
  const filas = await db
    .select({
      id: planInversion.id,
      cuentaId: planInversion.cuentaId,
      cuenta: cuentasPublicitarias.nombre,
      desde: planInversion.desde,
      hasta: planInversion.hasta,
      montoDiario: planInversion.montoDiario,
      moneda: planInversion.moneda,
    })
    .from(planInversion)
    .innerJoin(cuentasPublicitarias, eq(cuentasPublicitarias.id, planInversion.cuentaId))
    .where(and(eq(planInversion.programId, programId), eq(planInversion.activo, true), id ? eq(planInversion.id, id) : undefined))
    .orderBy(asc(cuentasPublicitarias.nombre), asc(planInversion.desde));
  return filas.map((fila) => ({ ...fila, montoDiario: Number(fila.montoDiario), moneda: fila.moneda as "COP" | "USD" }));
}

/** Los tramos activos de UN programa, para la pantalla que los carga. */
export async function planDelPrograma(db: Db, programId: string): Promise<TramoDelPrograma[]> {
  return unaVezPorSolicitud(db, claveDe("planDelPrograma", programId), () => leerTramos(db, programId));
}

/**
 * Los tramos activos que tocan el rango de cada pedido, en UNA consulta para todos (la tabla de Pauta de varios
 * programas, 438). Cada pedido recibe solo los de su programa: el programa es frontera.
 */
export async function tramosDePlanDeProgramas(
  db: Db,
  pedidos: ReadonlyArray<{ programId: string; rango: { desde: string; hasta: string } }>,
): Promise<TramoDePlan[][]> {
  return unaVezPorElemento(db, pedidos, (p) => claveDe("tramosDePlan", p.programId, p.rango.desde, p.rango.hasta), async (porLeer) => {
    const condiciones: SQL[] = porLeer.map(({ programId, rango }) => and(
      eq(planInversion.programId, programId),
      lte(planInversion.desde, rango.hasta),
      gte(planInversion.hasta, rango.desde),
    )!);
    const filas = await db
      .select({
        programId: planInversion.programId,
        cuentaId: planInversion.cuentaId,
        desde: planInversion.desde,
        hasta: planInversion.hasta,
        montoDiario: planInversion.montoDiario,
        moneda: planInversion.moneda,
      })
      .from(planInversion)
      .where(and(eq(planInversion.activo, true), or(...condiciones)))
      .orderBy(asc(planInversion.desde), asc(planInversion.id));
    return porLeer.map(({ programId, rango }) => filas
      .filter((fila) => fila.programId === programId && fila.desde <= rango.hasta && fila.hasta >= rango.desde)
      .map(({ cuentaId, desde, hasta, montoDiario, moneda }) => ({ cuentaId, desde, hasta, montoDiario: Number(montoDiario), moneda })));
  });
}
