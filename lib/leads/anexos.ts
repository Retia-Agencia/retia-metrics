import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { marcarListo, pedirSubida, verificarArchivo } from "@/lib/archivos";
import type { Almacen } from "@/lib/archivos/almacen";
import { MAX_BYTES, TIPOS_PERMITIDOS } from "@/lib/archivos/reglas";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import { leadAnexos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { bloquearLeadParaEscribir, type ActorEnLaPersona, type Transaccion } from "@/lib/leads/escribir-en-la-persona";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";

/**
 * Las notas y los archivos de una persona (ticket 569): cada fila de `lead_anexos` es UNA nota o UN
 * archivo. Quien puede escribir es quien puede escribir la cédula (`bloquearLeadParaEscribir`). Nada
 * se edita ni se borra: se quita (`anulado_en`) y la fila queda con su autor y su rastro. El actor
 * sale de la sesión, nunca del input.
 */

const LARGO_MAXIMO_DE_NOTA = 2000;
const LARGO_MAXIMO_DE_NOMBRE = 200;
const CONTROL = /[\u0000-\u001f\u007f]/g;

const idDe = (mensaje: string) => z.string().uuid(mensaje);

const esquemaNota = z.object({
  leadId: idDe("La persona no es válida."),
  nota: z.string().trim().min(1, "Escribe la nota.").max(LARGO_MAXIMO_DE_NOTA, `La nota no puede pasar de ${LARGO_MAXIMO_DE_NOTA} caracteres.`),
});
const esquemaPedirSubida = z.object({
  leadId: idDe("La persona no es válida."),
  tipoMime: z.enum(TIPOS_PERMITIDOS, { error: "El tipo de archivo no está permitido." }),
  bytes: z.number().int().positive("El archivo debe tener contenido.").max(MAX_BYTES, "El archivo supera 5 MB."),
});
const esquemaArchivo = z.object({
  leadId: idDe("La persona no es válida."),
  archivoId: idDe("El archivo no es válido."),
  nombre: z.string(),
});
const esquemaQuitar = z.object({ anexoId: idDe("El anexo no es válido.") });

/** El nombre con que se muestra el archivo: sin caracteres de control, recortado y nunca vacío. */
export function nombreDeAnexo(nombre: string): string {
  return nombre.replace(CONTROL, "").trim().slice(0, LARGO_MAXIMO_DE_NOMBRE).trim() || "Archivo";
}

function enTransaccion<T>(db: Db, fn: (tx: Db) => Promise<T>): Promise<T> {
  return (db as unknown as Transaccion).transaction(fn);
}

export async function agregarNota(db: Db, actor: ActorEnLaPersona, datos: z.input<typeof esquemaNota>): Promise<{ anexoId: string }> {
  return normalizando(async () => {
    const { leadId, nota } = esquemaNota.parse(datos);
    return enTransaccion(db, async (tx) => {
      const lead = await bloquearLeadParaEscribir(tx, actor, leadId);
      const anexoId = await crearConRastro(
        { db: tx, tabla: leadAnexos, nombreTabla: "lead_anexos", actorId: actor.userId, etiqueta: lead.email },
        { leadId: lead.id, programId: lead.programId, nota, creadoPor: actor.userId },
      );
      return { anexoId };
    });
  });
}

/** Comprueba el permiso ANTES de dar la URL de subida: quien no puede escribir en la persona no sube nada. */
export async function pedirSubidaDeAnexo(db: Db, almacen: Almacen, actor: ActorEnLaPersona, datos: z.input<typeof esquemaPedirSubida>) {
  return normalizando(async () => {
    const { leadId, tipoMime, bytes } = esquemaPedirSubida.parse(datos);
    const lead = await enTransaccion(db, (tx) => bloquearLeadParaEscribir(tx, actor, leadId));
    return pedirSubida(db, almacen, { programId: lead.programId, tipoMime, bytes, actorId: actor.userId });
  });
}

/** Agrega a la persona un archivo que el actor ya subió: lo verifica, lo marca listo y lo anota, en un solo gesto. */
export async function agregarArchivo(db: Db, almacen: Almacen, actor: ActorEnLaPersona, datos: z.input<typeof esquemaArchivo>): Promise<{ anexoId: string }> {
  return normalizando(async () => {
    const { leadId, archivoId, nombre } = esquemaArchivo.parse(datos);
    // Lee el almacén: va fuera de la transacción para no tener el lead bloqueado mientras tanto.
    const verificado = await verificarArchivo(db, almacen, { archivoId, actorId: actor.userId });
    return enTransaccion(db, async (tx) => {
      const lead = await bloquearLeadParaEscribir(tx, actor, leadId);
      if (verificado.programId !== lead.programId) throw new ErrorDeApp("No existe el archivo.", 404);
      const [yaAgregado] = await tx
        .select({ id: leadAnexos.id })
        .from(leadAnexos)
        .where(and(eq(leadAnexos.archivoId, archivoId), incluyendoAnulados(leadAnexos)));
      if (yaAgregado) throw new ErrorDeApp("Ese archivo ya está agregado.", 409);
      await marcarListo(tx, verificado);
      const anexoId = await crearConRastro(
        { db: tx, tabla: leadAnexos, nombreTabla: "lead_anexos", actorId: actor.userId, etiqueta: lead.email },
        { leadId: lead.id, programId: lead.programId, archivoId, nombreArchivo: nombreDeAnexo(nombre), creadoPor: actor.userId },
      );
      return { anexoId };
    });
  });
}

/** Quita una nota o un archivo. Uno ya quitado o inexistente responde 404: quitar dos veces no es un hecho nuevo. */
export async function quitarAnexo(db: Db, actor: ActorEnLaPersona, datos: z.input<typeof esquemaQuitar>): Promise<void> {
  return normalizando(async () => {
    const { anexoId } = esquemaQuitar.parse(datos);
    return enTransaccion(db, async (tx) => {
      // Primero el lead (para bloquearlo y decidir el permiso); la vigencia se lee después, con el lead bloqueado.
      const [dueno] = await tx
        .select({ leadId: leadAnexos.leadId })
        .from(leadAnexos)
        .where(and(eq(leadAnexos.id, anexoId), incluyendoAnulados(leadAnexos)));
      if (!dueno) throw new ErrorDeApp("No existe el anexo.", 404);
      const lead = await bloquearLeadParaEscribir(tx, actor, dueno.leadId);
      const [anexo] = await tx
        .select({ id: leadAnexos.id })
        .from(leadAnexos)
        .where(and(eq(leadAnexos.id, anexoId), vigente(leadAnexos)));
      if (!anexo) throw new ErrorDeApp("No existe el anexo.", 404);
      await editarConRastro(
        { db: tx, tabla: leadAnexos, nombreTabla: "lead_anexos", actorId: actor.userId, etiqueta: lead.email },
        anexo.id,
        { anuladoEn: new Date(), anuladoPor: actor.userId },
      );
    });
  });
}
