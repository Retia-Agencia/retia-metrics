import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { editaPiezas, ROLES } from "@/lib/auth/roles";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import { db as dbDeLaApp } from "@/lib/db";
import { capacidadesDeEdicion, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota } from "@/lib/format";
import { creadoresVisibles, validar, type ActorDeMedia } from "./piezas";

/** Quiénes editan y cuánto edita cada uno (ticket 580). */

const esEditorActivo = and(eq(users.activo, true), inArray(users.rol, ROLES.filter(editaPiezas)));
const columnasDeEditor = { id: users.id, nombre: users.nombre, email: users.email };

export async function editoresActivos(db: Db): Promise<{ id: string; nombre: string }[]> {
  const filas = await db.select(columnasDeEditor).from(users).where(esEditorActivo).orderBy(asc(users.nombre), asc(users.email));
  return filas.map((fila) => ({ id: fila.id, nombre: fila.nombre ?? fila.email }));
}

/** El editor, con su fila bloqueada hasta que termine la transacción: lo que se escribe sobre él va de a uno. */
export async function tomarEditorActivo(tx: Db, id: string): Promise<{ id: string; nombre: string }> {
  const [editor] = await tx.select(columnasDeEditor).from(users).where(and(eq(users.id, id), esEditorActivo)).for("no key update");
  if (!editor) throw new ErrorDeApp("Esa persona ya no es un editor activo. Elige otra.", 422);
  return { id: editor.id, nombre: editor.nombre ?? editor.email };
}

const esquemaCapacidad = z
  .object({
    editorId: z.string().uuid("Elige el editor."),
    creadorId: z.string().uuid("Elige el creador."),
    videosPorDia: z.number("Escribe cuántos videos al día.").int("Los videos al día van en números enteros.").min(0, "Los videos al día no pueden ser negativos.").max(100, "Son demasiados videos al día."),
    diasQueEdita: z.array(z.number().int().min(0).max(6)).transform((dias) => [...new Set(dias)].sort((a, b) => a - b)),
    rigeDesde: z.iso.date("Elige desde qué día rige."),
  })
  .refine((c) => c.videosPorDia === 0 || c.diasQueEdita.length > 0, "Elige al menos un día en que edita.");
export type EntradaCapacidad = z.input<typeof esquemaCapacidad>;

type Transaccional = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

/** Cuánto edita alguien para un creador desde un día. La misma pareja con la misma fecha corrige esa fila; otra fecha es otra fila. */
export async function guardarCapacidad(actor: ActorDeMedia, entrada: EntradaCapacidad, db: Db = dbDeLaApp): Promise<void> {
  const datos = validar(esquemaCapacidad, entrada);
  if (datos.rigeDesde < hoyEnBogota()) throw new ErrorDeApp("El cambio rige desde hoy o desde un día que viene: lo pasado no se cambia.", 422);
  await (db as unknown as Transaccional).transaction(async (tx) => {
    const creador = (await creadoresVisibles(actor, tx)).find((c) => c.id === datos.creadorId);
    if (!creador) throw new ErrorDeApp("No existe el creador.", 404);
    const editor = await tomarEditorActivo(tx, datos.editorId);
    const [existente] = await tx
      .select({ id: capacidadesDeEdicion.id })
      .from(capacidadesDeEdicion)
      .where(and(
        eq(capacidadesDeEdicion.editorId, datos.editorId),
        eq(capacidadesDeEdicion.creadorId, datos.creadorId),
        eq(capacidadesDeEdicion.rigeDesde, datos.rigeDesde),
      ));
    const rastro = {
      db: tx,
      tabla: capacidadesDeEdicion,
      nombreTabla: "capacidades_de_edicion" as const,
      actorId: actor.id,
      etiqueta: `${editor.nombre} para ${creador.nombre}`,
    };
    if (existente) await editarConRastro(rastro, existente.id, datos);
    else await crearConRastro(rastro, { ...datos, creadaPor: actor.id });
  });
}
