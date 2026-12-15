import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/tipos";
import { deals, leads } from "@/lib/db/schema";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { trabajaLeads } from "@/lib/auth/roles";
import { dealBloqueadoConLead } from "./leer-deal";
import { esDuenoPosible } from "./duenos";
import type { ActorDeDeal } from "./permiso";
import { cambiarDuenoDeal } from "./cambiar-dueno";
import { ETAPAS_DE_SETTEO } from "./etapas";
import { vigente } from "@/lib/queries/vigente";
import type { OrigenOperativo } from "@/lib/crm/rastro";

/**
 * Reclamar un deal SIN dueño (ticket 070): el closer que ve el lead primero lo toma. Es el
 * reemplazo de la rotacion ciega del script (ADR 0021): "sin dueño" es un estado valido, y
 * el reparto lo hace una persona, no un turno fijo.
 *
 * ## Quien puede
 * Quien `trabajaLeads` (closer y developer, ADR 0003 y 0025) **y** es un dueño posible del
 * programa del deal (`esDuenoPosible`: closer activo con membresia ACTIVA ahi, el developer
 * por acceso total, o el gerente con `operaComoCloser` dentro de su alcance, ADR 0148). El
 * gerente sin esa capacidad NO puede: administra pero no trabaja leads (ADR 0003). Nunca
 * `rol === "..."` a mano — el developer quedaria afuera; se pregunta por `trabajaLeads`, y
 * `esDuenoPosible` decide con `trabajaLeadsEnPrograma`.
 *
 * ## El dueño sale de la SESION, nunca del input
 * El nuevo dueño es SIEMPRE el actor de la sesion (`actor.userId`). No hay parametro de
 * dueño: reclamar es "lo tomo YO". Reasignar el deal de otro a un tercero es OTRA operacion
 * (administrar), y esa es `editarDeal` con `ownerUserId`, exclusiva de quien administra.
 *
 * ## La carrera: dos closers reclaman a la vez
 * 🩸 El deal se BLOQUEA dentro de una transaccion (`dealBloqueadoConLead`, `for update`): dos
 * reclamos simultaneos se ponen en fila. El segundo lee la fila fresca —ya con dueño— y se
 * rechaza con 409. Sin el bloqueo, los dos leerian "sin dueño" y el ultimo `update` ganaria
 * en silencio, pisando al primero: dos closers creerian tener el lead y solo uno lo tendria,
 * sin un solo error. La exclusion vive en el bloqueo de fila, como en `editarDeal` y
 * `anularDeal`, no en un `select` previo (entre comprobar y escribir cabe otra escritura).
 *
 * ## Un deal anulado no se reclama
 * Un deal anulado es un registro que nunca debio existir (ADR 0038): no se le da dueño.
 *
 * El owner se escribe por `editarConRastro`: queda quien reclamo y cuando en `change_log`
 * (ADR 0042). Si el deal ya tenia dueño, `editarConRastro` no reescribiria nada, pero aqui se
 * rechaza antes con un mensaje claro.
 */
const esquemaReclamarDeal = z.object({
  dealId: z.string().uuid("El deal no es válido."),
});
export type DatosReclamarDeal = z.input<typeof esquemaReclamarDeal>;

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

export async function reclamarDeal(
  db: Db,
  actor: ActorDeDeal,
  datos: DatosReclamarDeal,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<void> {
  return normalizando(async () => {
    const { dealId } = esquemaReclamarDeal.parse(datos);

    // Quien no trabaja leads no puede ser dueño de un deal (el gerente administra, no
    // registra, ADR 0003). Se corta antes de tocar la base. El developer pasa (trabajaLeads).
    if (!trabajaLeads(actor)) {
      throw new ErrorDeApp("Reclamar un deal es de quien trabaja leads, no de quien administra.", 403);
    }

    return (db as unknown as Transaccion).transaction(async (tx) => {
      const { deal, emailLead } = await dealBloqueadoConLead(tx, dealId);

      if (deal.anuladoEn) throw new ErrorDeApp("El deal está anulado: no se reclama.", 409);
      if (deal.ownerUserId != null) {
        // Con la fila bloqueada, un dueño ya escrito significa que otra persona ganó la carrera.
        throw new ErrorDeApp("Ya lo reclamó otra persona.", 409);
      }

      // Que el actor pueda ser dueño de un deal de ESTE programa: closer activo con
      // membresia activa (o developer). Misma pregunta que la reja de reasignar (ADR 0043).
      if (!(await esDuenoPosible(tx, deal.programId, actor.userId))) {
        throw new ErrorDeApp("Para reclamar un deal tienes que tener membresía activa en su programa.", 403);
      }

      await cambiarDuenoDeal(tx, {
        dealId: deal.id,
        ownerActual: null,
        ownerNuevo: actor.userId,
        actorId: actor.userId,
        etiqueta: emailLead,
        origen: opciones.origen,
      });
    });
  });
}

/** Los deals que hoy aparecen en Por settear sin dueño, en el orden en que se reclaman. Un solo lugar para la pantalla y el MCP. */
export async function dealsPorSettearSinDueno(
  db: Db,
  programId: string,
  opciones: { bloquear?: true } = {},
): Promise<{ id: string; etapa: (typeof deals.$inferSelect)["etapa"]; nombreLead: string | null; correoLead: string }[]> {
  const consulta = db
    .select({ id: deals.id, etapa: deals.etapa, nombreLead: leads.nombre, correoLead: leads.emailNormalizado })
    .from(deals)
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .where(
      and(
        eq(deals.programId, programId),
        inArray(deals.etapa, [...ETAPAS_DE_SETTEO]),
        isNull(deals.ownerUserId),
        vigente(deals),
      ),
    )
    .orderBy(asc(deals.id));
  return opciones.bloquear ? consulta.for("update", { of: deals }) : consulta;
}

/**
 * La reja de reclamar todos, un solo lugar para aplicar y para la vista previa del MCP: quien trabaja leads y es dueño posible
 * del programa. Un deal de `dealsPorSettearSinDueno` ya cumple la regla de cada fila de `reclamarDeal` (vigente y sin dueño), así
 * que contar esa lista da lo que se reclamaría; solo una carrera (otro lo toma entre la vista previa y el sí) lo salta.
 */
export async function exigirQuePuedeReclamarTodos(db: Db, actor: ActorDeDeal, programId: string): Promise<void> {
  if (!trabajaLeads(actor)) {
    throw new ErrorDeApp("Reclamar un deal es de quien trabaja leads, no de quien administra.", 403);
  }
  if (!(await esDuenoPosible(db, programId, actor.userId))) {
    throw new ErrorDeApp("Para reclamar deals tienes que tener membresía activa en su programa.", 403);
  }
}

/** Reclama, de forma atómica, todos los deals que hoy aparecen en Por settear. */
export async function reclamarDealsPorSettear(
  db: Db,
  actor: ActorDeDeal,
  programId: string,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<{ reclamados: number; saltados: number }> {
  await exigirQuePuedeReclamarTodos(db, actor, programId);

  return (db as unknown as Transaccion).transaction(async (tx) => {
    const filas = await dealsPorSettearSinDueno(tx, programId);
    let reclamados = 0;
    let saltados = 0;
    for (const fila of filas) {
      try {
        await reclamarDeal(tx, actor, { dealId: fila.id }, opciones);
        reclamados += 1;
      } catch (error) {
        if (error instanceof ErrorDeApp && error.status === 409) {
          saltados += 1;
          continue;
        }
        throw error;
      }
    }
    return { reclamados, saltados };
  });
}
