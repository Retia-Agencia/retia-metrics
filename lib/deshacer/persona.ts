import { and, eq, gt, inArray, isNull, ne, or } from "drizzle-orm";
import { z } from "zod";
import { editarConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { changeLog, leadContactos, leads, submissions } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esViolacionUnica } from "@/lib/db/errores";
import { textoDeBitacora } from "@/lib/db/texto-de-bitacora";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { fechaHoraEnBogota } from "@/lib/format";
import { traeElContacto } from "@/lib/ingesta/envio";
import { bloquearLeadParaEscribir, type ActorEnLaPersona, type Transaccion } from "@/lib/leads/escribir-en-la-persona";
import { fijarCedula } from "@/lib/leads/fijar-cedula";

/**
 * Deshacer una corrección de la persona (`lib/leads/corregir-persona.ts`, ticket 546). El deshacer general es de deals
 * (`reversiones.deal_id` es obligatorio); este lee las filas de `change_log` de la `operacion_id` de la corrección y
 * devuelve cada campo a su valor anterior, con su propio rastro (otra `operacion_id`). Bajo el mismo bloqueo del lead,
 * exige que cada campo siga como la corrección lo dejó: si algo cambió después, rechaza y dice qué y cuándo. Eso mismo
 * impide deshacer dos veces, porque el primer deshacer ya cambió esos campos. Un contacto que la corrección creó se
 * borra solo si ningún envío posterior lo trajo; si alguno lo usó, se queda como contacto no principal.
 */

const esquemaDeshacer = z.object({
  leadId: z.string().uuid("La persona no es válida."),
  operacionId: z.string().uuid("La corrección no es válida."),
});
export type DatosDeshacerCorreccion = z.input<typeof esquemaDeshacer>;

/** Lo que una corrección de la persona escribe en `leads`, y cómo lo lee la persona. */
const CAMPOS_DEL_LEAD = { nombre: "el nombre", emailNormalizado: "el correo", telefono: "el teléfono", cedula: "la cédula" } as const;
/** Lo que escribe en `lead_contactos`; `esPrincipal` y `confirmado` se guardan como texto en la bitácora. */
const CAMPOS_DEL_CONTACTO = { esPrincipal: "boolean", confirmado: "boolean", leadId: "texto", programId: "texto", tipo: "texto", valor: "texto" } as const;

type CampoDelLead = keyof typeof CAMPOS_DEL_LEAD;
type FilaDeLaCorreccion = typeof changeLog.$inferSelect;

const NO_EXISTE = "No existe esa corrección de la persona.";
const queCambio = (fila: FilaDeLaCorreccion) =>
  fila.tabla === "leads" ? CAMPOS_DEL_LEAD[fila.campo as CampoDelLead] : "un contacto de la persona";

export interface CorreccionDeshecha {
  operacionId: string;
  campos: string[];
}

/** Las filas de la corrección, que deben ser de esta persona y solo de los campos que la corrección escribe. */
async function filasDeLaCorreccion(tx: Db, leadId: string, operacionId: string) {
  const filas = await tx.select().from(changeLog).where(eq(changeLog.operacionId, operacionId));
  if (!filas.some((fila) => fila.tabla === "leads" && fila.registroId === leadId)) throw new ErrorDeApp(NO_EXISTE, 404);
  const contactos = await tx.select().from(leadContactos).where(eq(leadContactos.leadId, leadId));
  const idsDeContactos = new Set(contactos.map((contacto) => contacto.id));
  for (const fila of filas) {
    const delLead = fila.tabla === "leads" && fila.registroId === leadId && fila.campo in CAMPOS_DEL_LEAD;
    const deContacto = fila.tabla === "lead_contactos" && fila.campo in CAMPOS_DEL_CONTACTO;
    if (!delLead && !deContacto) throw new ErrorDeApp("Esa operación no es una corrección de la persona.", 409);
    if (deContacto && !idsDeContactos.has(fila.registroId!)) {
      throw new ErrorDeApp("Un contacto de la corrección ya no está en esta persona (se separó o se deshizo); no se deshace en un paso.", 409);
    }
  }
  return { filas, contactos };
}

/** Lo que cambió en cada registro después de la corrección, para decir cuándo. */
async function cambiosPosteriores(tx: Db, filas: readonly FilaDeLaCorreccion[], operacionId: string) {
  const desde = filas[0].detectadoEn;
  const ids = [...new Set(filas.map((fila) => fila.registroId!))];
  const posteriores = await tx
    .select({ tabla: changeLog.tabla, registroId: changeLog.registroId, campo: changeLog.campo, detectadoEn: changeLog.detectadoEn })
    .from(changeLog)
    .where(and(inArray(changeLog.registroId, ids), gt(changeLog.detectadoEn, desde), or(isNull(changeLog.operacionId), ne(changeLog.operacionId, operacionId))));
  return (fila: FilaDeLaCorreccion) => posteriores
    .filter((otra) => otra.tabla === fila.tabla && otra.registroId === fila.registroId && otra.campo === fila.campo)
    .sort((a, b) => b.detectadoEn.getTime() - a.detectadoEn.getTime())[0]?.detectadoEn;
}

/** Qué contactos trae algún envío de la persona recibido después de la corrección (correo o teléfono en sus respuestas). */
async function contactosUsadosDesde(tx: Db, leadId: string, desde: Date) {
  const envios = await tx
    .select({ respuestas: submissions.respuestas })
    .from(submissions)
    .where(and(eq(submissions.leadId, leadId), gt(submissions.createdAt, desde)));
  return (contacto: Pick<typeof leadContactos.$inferSelect, "tipo" | "valor">) =>
    envios.some((envio) => traeElContacto(envio.respuestas, contacto.tipo, contacto.valor));
}

export async function deshacerCorreccionDePersona(
  db: Db,
  actor: ActorEnLaPersona,
  datos: DatosDeshacerCorreccion,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<CorreccionDeshecha> {
  return normalizando(async () => {
    const { leadId, operacionId } = esquemaDeshacer.parse(datos);
    return (db as unknown as Transaccion).transaction(async (tx) => {
      await bloquearLeadParaEscribir(tx, actor, leadId, { para: "corregir" });
      const { filas, contactos } = await filasDeLaCorreccion(tx, leadId, operacionId);
      const [lead] = await tx.select().from(leads).where(eq(leads.id, leadId));
      const contactoPorId = new Map(contactos.map((contacto) => [contacto.id, contacto]));

      // Cada campo sigue como la corrección lo dejó, o no se deshace: así no se pisa lo que alguien cambió después.
      const cuando = await cambiosPosteriores(tx, filas, operacionId);
      for (const fila of filas) {
        const registro: Record<string, unknown> | undefined = fila.tabla === "leads" ? lead : contactoPorId.get(fila.registroId!);
        if (textoDeBitacora(registro?.[fila.campo]) !== fila.valorNuevo) {
          const fecha = cuando(fila);
          throw new ErrorDeApp(
            `${queCambio(fila)[0].toUpperCase()}${queCambio(fila).slice(1)} cambió después de la corrección${fecha ? ` (${fechaHoraEnBogota(fecha)})` : ""}, o ya se deshizo: no se deshace en un paso.`,
            409,
            "cambio_posterior",
          );
        }
      }

      const usado = await contactosUsadosDesde(tx, leadId, filas[0].detectadoEn);
      const nueva = crypto.randomUUID();
      const origen = opciones.origen ?? "app";
      const rastro = { db: tx, actorId: actor.userId, etiqueta: lead.nombre ?? lead.emailNormalizado, operacionId: nueva, origen };
      try {
        const porContacto = new Map<string, FilaDeLaCorreccion[]>();
        for (const fila of filas.filter((otra) => otra.tabla === "lead_contactos")) porContacto.set(fila.registroId!, [...(porContacto.get(fila.registroId!) ?? []), fila]);
        for (const [registroId, delContacto] of porContacto) {
          // Un contacto que la corrección creó se quita solo si nadie lo usó (ADR 0026): si desde la corrección llegó un
          // envío de la persona con él, se queda como no principal, o el siguiente formulario con él duplicaría a la persona.
          if (delContacto.some((fila) => fila.campo === "valor" && fila.valorAnterior === null)) {
            const contacto = contactoPorId.get(registroId)!;
            if (usado(contacto)) {
              if (contacto.esPrincipal) await editarConRastro({ ...rastro, tabla: leadContactos, nombreTabla: "lead_contactos" }, registroId, { esPrincipal: false });
              continue;
            }
            await tx.insert(changeLog).values(delContacto.map((fila) => ({
              tabla: "lead_contactos", registroId, etiqueta: rastro.etiqueta, campo: fila.campo,
              valorAnterior: textoDeBitacora((contacto as Record<string, unknown>)[fila.campo]), valorNuevo: null,
              origen, userId: actor.userId, operacionId: nueva,
            })));
            await tx.delete(leadContactos).where(eq(leadContactos.id, registroId));
            continue;
          }
          await editarConRastro({ ...rastro, tabla: leadContactos, nombreTabla: "lead_contactos" }, registroId, Object.fromEntries(
            delContacto.map((fila) => [fila.campo, CAMPOS_DEL_CONTACTO[fila.campo as keyof typeof CAMPOS_DEL_CONTACTO] === "boolean" ? fila.valorAnterior === "true" : fila.valorAnterior]),
          ));
        }
        const delLead = filas.filter((fila) => fila.tabla === "leads" && fila.campo !== "cedula");
        if (delLead.length > 0) {
          await editarConRastro({ ...rastro, tabla: leads, nombreTabla: "leads" }, leadId, Object.fromEntries(delLead.map((fila) => [fila.campo, fila.valorAnterior])));
        }
      } catch (error) {
        if (esViolacionUnica(error)) throw new ErrorDeApp("El correo o el teléfono anterior ya es de otra persona del programa: no se puede volver a él.", 409);
        throw error;
      }
      const cedula = filas.find((fila) => fila.tabla === "leads" && fila.campo === "cedula");
      if (cedula) await fijarCedula(tx, actor, { leadId, cedula: cedula.valorAnterior ?? "" }, { operacionId: nueva, origen });
      return { operacionId: nueva, campos: [...new Set(filas.map(queCambio))] };
    });
  });
}
