import { eq } from "drizzle-orm";
import { leadContactos, leads, submissions } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";

/** Lo que una acción del MCP necesita de un contacto de una persona: dónde vive, su marca y a quién pertenece. */
export async function leerContactoParaAccion(db: Db, contactoId: string, opciones: { bloquear?: true } = {}) {
  const consulta = db
    .select({
      programId: leadContactos.programId,
      leadId: leadContactos.leadId,
      tipo: leadContactos.tipo,
      valor: leadContactos.valor,
      confirmado: leadContactos.confirmado,
      nombre: leads.nombre,
      correoPrincipal: leads.emailNormalizado,
    })
    .from(leadContactos)
    .innerJoin(leads, eq(leads.id, leadContactos.leadId))
    .where(eq(leadContactos.id, contactoId));
  const [contacto] = opciones.bloquear ? await consulta.for("update", { of: leadContactos }) : await consulta;
  return contacto ?? null;
}

/** Los envíos de la persona, ordenados: separar los mueve, así que forman parte de lo que la vista previa vio. */
export async function idsDeEnviosDeLaPersona(db: Db, leadId: string): Promise<string[]> {
  const filas = await db.select({ id: submissions.id }).from(submissions).where(eq(submissions.leadId, leadId));
  return filas.map((fila) => fila.id).sort();
}
