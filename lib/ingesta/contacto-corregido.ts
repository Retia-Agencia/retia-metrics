import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { changeLog, leadContactos, leads, submissions } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";

interface EnvioEscrito {
  leadId: string;
  sourceId: string;
  token: string;
  esParcial: boolean;
  correo: string | null;
  telefono: string | null;
}

/**
 * Quien corrige su correo o su telefono antes de terminar el formulario queda con el ULTIMO que
 * escribio como principal; el anterior sigue como contacto (ADR 0035). Solo reemplaza un principal
 * que llego en ese mismo formulario: uno de otro envio o corregido a mano no se toca, ni lo toma un
 * correo sin confirmar. Un parcial que llega despues de su completa es viejo y no decide.
 * Devuelve cuantos correos principales cambio (el telefono lo registra el resumen del lead).
 */
export async function ascenderContactosCorregidos(tx: Db, escritos: EnvioEscrito[]): Promise<number> {
  if (escritos.length === 0) return 0;
  const contactos = await tx
    .select({
      id: leadContactos.id,
      leadId: leadContactos.leadId,
      tipo: leadContactos.tipo,
      valor: leadContactos.valor,
      esPrincipal: leadContactos.esPrincipal,
      confirmado: leadContactos.confirmado,
      sourceId: submissions.sourceId,
      token: submissions.token,
    })
    .from(leadContactos)
    .leftJoin(submissions, eq(submissions.id, leadContactos.submissionId))
    .where(inArray(leadContactos.leadId, [...new Set(escritos.map((e) => e.leadId))]));

  let correos = 0;
  for (const e of escritos) {
    for (const tipo of ["correo", "telefono"] as const) {
      const delLead = contactos.filter((c) => c.leadId === e.leadId && c.tipo === tipo);
      const principal = delLead.find((c) => c.esPrincipal);
      const ultimo = delLead.find((c) => c.valor === e[tipo] && c.confirmado);
      if (!principal || !ultimo || ultimo === principal) continue;
      if (principal.sourceId !== e.sourceId || principal.token !== e.token) continue;
      if (e.esParcial && (await tieneCompleta(tx, e))) continue;
      if (await escogidoAMano(tx, principal.id)) continue;

      await tx.update(leadContactos).set({ esPrincipal: false }).where(eq(leadContactos.id, principal.id));
      await tx.update(leadContactos).set({ esPrincipal: true }).where(eq(leadContactos.id, ultimo.id));
      principal.esPrincipal = false;
      ultimo.esPrincipal = true;
      if (tipo === "telefono") continue;

      await tx.update(leads).set({ emailNormalizado: ultimo.valor }).where(eq(leads.id, e.leadId));
      await tx.insert(changeLog).values({
        tabla: "leads",
        registroId: e.leadId,
        etiqueta: ultimo.valor,
        campo: "emailNormalizado",
        valorAnterior: principal.valor,
        valorNuevo: ultimo.valor,
        origen: "sync",
      });
      correos++;
    }
  }
  return correos;
}

/** Una correccion a mano hacia un contacto que ya existia conserva su envio: solo la bitacora dice que lo escogio una persona. */
async function escogidoAMano(tx: Db, contactoId: string): Promise<boolean> {
  const filas = await tx
    .select({ id: changeLog.id })
    .from(changeLog)
    .where(and(
      eq(changeLog.tabla, "lead_contactos"),
      eq(changeLog.registroId, contactoId),
      eq(changeLog.campo, "esPrincipal"),
      inArray(changeLog.origen, ["app", "mcp"]),
      isNotNull(changeLog.operacionId),
    ))
    .limit(1);
  return filas.length > 0;
}

async function tieneCompleta(tx: Db, e: EnvioEscrito): Promise<boolean> {
  const filas = await tx
    .select({ id: submissions.id })
    .from(submissions)
    .where(and(eq(submissions.sourceId, e.sourceId), eq(submissions.token, e.token), eq(submissions.esParcial, false)))
    .limit(1);
  return filas.length > 0;
}
