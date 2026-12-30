import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import { db as dbDeLaApp } from "@/lib/db";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { guiones, piezas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { vigente } from "@/lib/queries/vigente";
import { CLASES_DE_GUION } from "./clases-de-guion";
import { ORIGENES_DE_GUION } from "./origenes-de-guion";
import { piezaEditable, validar, type ActorDeMedia } from "./piezas";

export const esquemaGuion = z.object({
  texto: z.string().trim().min(1, "Escribe el guion.").max(20_000, "Máximo 20.000 caracteres."),
  origen: z.enum(ORIGENES_DE_GUION, { error: "Escoge de dónde salió el guion." }),
  clase: z.enum(CLASES_DE_GUION, { error: "Escoge si es guion, pregunta o anuncio." }),
});
export type EntradaGuion = z.input<typeof esquemaGuion>;

/**
 * Guarda el guion de una pieza: el que ya tiene (lo compartan cuantas piezas lo compartan) o, si no tiene, uno nuevo con el
 * nombre de la pieza por título, enlazado en la misma transacción.
 */
export async function guardarGuionDePieza(actor: ActorDeMedia, piezaId: string, entrada: EntradaGuion, db: Db = dbDeLaApp): Promise<boolean> {
  const datos = validar(esquemaGuion, entrada);
  const pieza = await piezaEditable(db, actor, piezaId);
  return enTransaccion(db, async (tx) => {
    // Con bloqueo: dos guardados a la vez de una pieza sin guion dejarían uno huérfano, y otra persona pudo anularla.
    const [actual] = await tx
      .select({ guionId: piezas.guionId })
      .from(piezas)
      .where(and(eq(piezas.id, piezaId), vigente(piezas)))
      .for("no key update");
    if (!actual) throw new ErrorDeApp("La pieza está anulada y no se edita.", 422);
    const rastro = { db: tx, tabla: guiones, nombreTabla: "guiones" as const, actorId: actor.id, etiqueta: pieza.nombre };
    if (actual.guionId) return editarConRastro(rastro, actual.guionId, datos);

    const guionId = await crearConRastro(rastro, { ...datos, creadorId: pieza.creadorId, titulo: pieza.nombre, creadoPor: actor.id });
    return editarConRastro(
      { db: tx, tabla: piezas, nombreTabla: "piezas", actorId: actor.id, etiqueta: `pieza ${pieza.codigo}` },
      piezaId,
      { guionId },
    );
  });
}
