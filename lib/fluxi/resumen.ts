import { and, desc, eq, sql } from "drizzle-orm";
import { calls, deals, programs, sobresCrudos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { dejarNotaDelSistema } from "@/lib/deals/nota-del-sistema";
import { vigente } from "@/lib/queries/vigente";
import { leerResumenDeFluxi } from "./aviso";

const CONVERSACION = sql<string | null>`${calls.raw}->>'conversacionFluxi'`;

/**
 * Deja en el deal los resúmenes de Fluxi que esperan por su conversación, cada uno una sola vez y solo en su programa
 * (`rule_key`; el que no lo trae va a la última cita de la conversación). El resumen y la cita
 * llegan en cualquier orden: la llaman el aviso del resumen, el de la cita y el momento en que la llamada entra a un deal. El
 * candado por conversación hace que, si llegan a la vez, el segundo vea lo que guardó el primero.
 *
 * `resumen_pendiente_de` se vacía en la misma transacción que escribe la nota: un aviso repetido ya no encuentra nada.
 */
export async function dejarResumenesDeFluxi(tx: Db, de: { conversacion: string } | { callId: string }): Promise<boolean> {
  let conversacion: string | null;
  if ("conversacion" in de) {
    conversacion = de.conversacion;
  } else {
    const [llamada] = await tx.select({ conversacion: CONVERSACION }).from(calls)
      .where(and(eq(calls.id, de.callId), eq(calls.origen, "fluxi"), vigente(calls)));
    conversacion = llamada?.conversacion ?? null;
  }
  if (!conversacion) return false;

  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`fluxi:conversacion:${conversacion}`}, 0))`);
  const destinos = await tx.select({ dealId: deals.id, regla: programs.fluxiRuleKey }).from(calls)
    .innerJoin(deals, and(eq(deals.id, calls.dealId), vigente(deals)))
    .innerJoin(programs, eq(programs.id, calls.programId))
    .where(and(eq(calls.origen, "fluxi"), eq(CONVERSACION, conversacion), vigente(calls)))
    .orderBy(desc(calls.createdAt));
  if (destinos.length === 0) return false;

  const pendientes = await tx.select({ id: sobresCrudos.id, cuerpo: sobresCrudos.cuerpo }).from(sobresCrudos)
    .where(eq(sobresCrudos.resumenPendienteDe, conversacion));
  let dejados = 0;
  for (const { id, cuerpo } of pendientes) {
    const aviso = leerResumenDeFluxi(JSON.parse(cuerpo));
    const destino = aviso && destinos.find(({ regla }) => aviso.regla === null || aviso.regla === regla);
    if (!destino) continue;
    await tx.update(sobresCrudos).set({ resumenPendienteDe: null }).where(eq(sobresCrudos.id, id));
    const decision = aviso.event === "lead.qualified" ? "calificó a la persona" : "descartó a la persona";
    await dejarNotaDelSistema(tx, destino.dealId, `Resumen escrito por Fluxi, que ${decision}:\n${aviso.resumen}`);
    dejados += 1;
  }
  return dejados > 0;
}
