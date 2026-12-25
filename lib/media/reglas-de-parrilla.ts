import { z } from "zod";
import { editarConRastro } from "@/lib/crm/rastro";
import { db as dbDeLaApp } from "@/lib/db";
import { parrillaReglas, siFaltaTipoEnum } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { exigirQueTrabajaContenido } from "./creadores";
import { validar, type ActorDeMedia } from "./piezas";

/** Los tiempos y reglas con que se agenda la parrilla de todos los creadores. */

const dias = (mensaje: string) => z.number(mensaje).int("Los días van en números enteros.").min(0, "Los días no pueden ser negativos.").max(30, "Son máximo 30 días.");
const esquemaReglas = z.object({
  diasParaElCrudo: dias("Escribe cuántos días tarda el crudo."),
  diasParaPublicar: dias("Escribe cuántos días pasan entre editado y publicado."),
  siFaltaTipo: z.enum(siFaltaTipoEnum.enumValues),
});
export type ReglasDeParrilla = z.infer<typeof esquemaReglas>;

async function leerFila(db: Db) {
  const [fila] = await db.select().from(parrillaReglas);
  if (!fila) throw new Error("Falta la fila de parrilla_reglas: nace con su migración.");
  return fila;
}

export async function leerReglas(db: Db): Promise<ReglasDeParrilla> {
  const { diasParaElCrudo, diasParaPublicar, siFaltaTipo } = await leerFila(db);
  return { diasParaElCrudo, diasParaPublicar, siFaltaTipo };
}

export async function guardarReglas(actor: ActorDeMedia, entrada: ReglasDeParrilla, db: Db = dbDeLaApp): Promise<void> {
  exigirQueTrabajaContenido(actor);
  const datos = validar(esquemaReglas, entrada);
  const { id } = await leerFila(db);
  await editarConRastro({ db, tabla: parrillaReglas, nombreTabla: "parrilla_reglas", actorId: actor.id, etiqueta: "Reglas de la parrilla" }, id, datos);
}
