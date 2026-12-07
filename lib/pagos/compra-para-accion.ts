import { and, eq } from "drizzle-orm";
import { comprasPasarela, leads } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";

/** Lo que una acción del MCP necesita de una compra de la pasarela: dónde vive y su estado de emparejamiento. */
export async function leerCompraParaAccion(db: Db, compraId: string, opciones: { bloquear?: true } = {}) {
  const consulta = db
    .select({
      programId: comprasPasarela.programId,
      estado: comprasPasarela.estado,
      proveedor: comprasPasarela.proveedor,
      correo: comprasPasarela.correo,
      nombre: comprasPasarela.nombre,
      monto: comprasPasarela.monto,
      moneda: comprasPasarela.moneda,
      leadId: comprasPasarela.leadId,
    })
    .from(comprasPasarela)
    .where(eq(comprasPasarela.id, compraId));
  const [compra] = opciones.bloquear ? await consulta.for("update", { of: comprasPasarela }) : await consulta;
  return compra ?? null;
}

/** La persona a la que se asignaría la compra, buscada en el programa de la compra: una de otro programa no aparece. */
export async function leerLeadParaAsignarCompra(db: Db, programId: string, leadId: string) {
  const [lead] = await db
    .select({ nombre: leads.nombre, correo: leads.emailNormalizado })
    .from(leads)
    .where(and(eq(leads.id, leadId), eq(leads.programId, programId)));
  return lead ?? null;
}
