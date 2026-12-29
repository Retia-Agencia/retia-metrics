import { and, asc, eq, inArray, max } from "drizzle-orm";
import { z } from "zod";
import { editaPiezas, trabajaContenido } from "@/lib/auth/roles";
import { editarConRastro } from "@/lib/crm/rastro";
import { db as dbDeLaApp } from "@/lib/db";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { piezas, tiposPieza } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esquemaUrlHttps } from "@/lib/enlaces/guardados";
import { ErrorDeApp } from "@/lib/errors";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { tomarEditorActivo } from "./editores";
import { estadoDePieza, type EstadoDePieza } from "./estado-de-pieza";
import { creadoresVisibles, validar, type ActorDeMedia } from "./piezas";

/**
 * Los pasos de una pieza entre el crudo y la aprobación (ticket 580, ADR 0164): enviar, ordenar, entregar, aprobar y pedir
 * corrección. Cada paso escribe hechos, nunca un estado, y lee la pieza con bloqueo: dos personas a la vez no se pisan.
 */

export type Pieza = typeof piezas.$inferSelect;

export const idDePieza = z.string().uuid("No encontramos esa pieza.");
const esquemaEnvio = z.object({
  piezaIds: z.array(idDePieza).min(1, "Elige al menos una pieza.").max(100, "Envía máximo 100 piezas a la vez.").transform((ids) => [...new Set(ids)]),
  editorId: z.string().uuid("Elige a quién se la envías."),
});
export type EntradaEnvio = z.input<typeof esquemaEnvio>;

/** Las piezas pedidas, bloqueadas y en el orden pedido. Una anulada, ajena o inexistente responde lo mismo. */
export async function tomarPiezas(tx: Db, ids: readonly string[], esSuya: (pieza: Pieza) => boolean): Promise<Pieza[]> {
  const filas = await tx
    .select()
    .from(piezas)
    .where(and(inArray(piezas.id, [...ids]), eq(piezas.permanente, false), vigente(piezas)))
    // Siempre en el mismo orden: dos operaciones sobre las mismas piezas se esperan, no se traban.
    .orderBy(asc(piezas.id))
    .for("no key update");
  const suyas = new Map(filas.filter(esSuya).map((pieza) => [pieza.id, pieza]));
  return ids.map((id) => {
    const pieza = suyas.get(id);
    if (!pieza) throw new ErrorDeApp("No encontramos esa pieza. Puede que la hayan anulado: recarga la página.", 404);
    return pieza;
  });
}

/** Las de los creadores que ve; quien no trabaja contenido recibe un 403. */
export async function deSusCreadores(tx: Db, actor: ActorDeMedia): Promise<(pieza: Pieza) => boolean> {
  const visibles = new Set((await creadoresVisibles(actor, tx)).map((creador) => creador.id));
  return (pieza) => visibles.has(pieza.creadorId);
}

const COMO_ESTA: Record<EstadoDePieza, string> = {
  grabado: "todavía no se ha enviado a un editor",
  enviado: "está en la cola de su editor",
  editado: "ya tiene su video y espera aprobación",
  aprobado: "ya está aprobada",
  publicado: "ya está publicada",
};

function exigirEstado(pieza: Pieza, permitidos: readonly EstadoDePieza[]): EstadoDePieza {
  const estado = estadoDePieza(pieza);
  if (estado && permitidos.includes(estado)) return estado;
  throw new ErrorDeApp(`No se hizo el cambio: «${pieza.nombre}» ${estado ? COMO_ESTA[estado] : "todavía no tiene su crudo"}.`, 422);
}

export function escribir(tx: Db, actor: ActorDeMedia, pieza: Pieza, valores: Partial<Pieza>): Promise<boolean> {
  return editarConRastro({ db: tx, tabla: piezas, nombreTabla: "piezas", actorId: actor.id, etiqueta: `pieza ${pieza.codigo}` }, pieza.id, valores);
}

/** Pone las piezas al final de la cola de un editor, en el orden en que llegan. Todas o ninguna. */
export async function enviarAEditor(actor: ActorDeMedia, entrada: EntradaEnvio, db: Db = dbDeLaApp): Promise<void> {
  const { piezaIds, editorId } = validar(esquemaEnvio, entrada);
  await enTransaccion(db, async (tx) => {
    const esSuya = await deSusCreadores(tx, actor);
    const editor = await tomarEditorActivo(tx, editorId);
    const pedidas = await tomarPiezas(tx, piezaIds, esSuya);
    const seEditan = await tx.select({ id: tiposPieza.id }).from(tiposPieza).where(eq(tiposPieza.clase, "se_edita"));
    for (const pieza of pedidas) {
      const estado = exigirEstado(pieza, ["grabado", "enviado"]);
      if (estado === "enviado" && pieza.editorId === editorId) throw new ErrorDeApp(`«${pieza.nombre}» ya está en la cola de ${editor.nombre}.`, 422);
      if (!seEditan.some((tipo) => tipo.id === pieza.tipoId)) throw new ErrorDeApp(`«${pieza.nombre}» es de un tipo que no pasa por edición.`, 422);
    }
    // Cuentan todas las suyas, también las entregadas y las anuladas: si una vuelve, su puesto sigue siendo solo de ella.
    const [{ ultimo }] = await tx
      .select({ ultimo: max(piezas.ordenEnCola) })
      .from(piezas)
      .where(and(eq(piezas.editorId, editorId), incluyendoAnulados(piezas)));
    const enviadaEn = new Date();
    for (const [i, pieza] of pedidas.entries()) {
      await escribir(tx, actor, pieza, { editorId, enviadaEn, enviadaPor: actor.id, ordenEnCola: (ultimo ?? 0) + i + 1 });
    }
  });
}

/** Cambia de puesto dos piezas de la misma cola. */
export async function intercambiarEnCola(actor: ActorDeMedia, piezaId: string, conId: string, db: Db = dbDeLaApp): Promise<void> {
  const ids = validar(z.tuple([idDePieza, idDePieza]).refine(([a, b]) => a !== b, "Elige dos piezas distintas."), [piezaId, conId]);
  await enTransaccion(db, async (tx) => {
    const [una, otra] = await tomarPiezas(tx, ids, await deSusCreadores(tx, actor));
    exigirEstado(una, ["enviado"]);
    exigirEstado(otra, ["enviado"]);
    if (una.editorId !== otra.editorId) throw new ErrorDeApp("Esas piezas ya no están en la misma cola. Recarga la página.", 422);
    await escribir(tx, actor, una, { ordenEnCola: otra.ordenEnCola });
    await escribir(tx, actor, otra, { ordenEnCola: una.ordenEnCola });
  });
}

/** Guarda el video de una pieza: su editor, o media por él. Cambiar el link después conserva la primera entrega. */
export async function entregarPieza(actor: ActorDeMedia, piezaId: string, url: string, db: Db = dbDeLaApp): Promise<void> {
  const id = validar(idDePieza, piezaId);
  const editadoUrl = validar(esquemaUrlHttps("Pega el link del video, completo."), url);
  await enTransaccion(db, async (tx) => {
    const esSuya = trabajaContenido(actor.rol)
      ? await deSusCreadores(tx, actor)
      : (pieza: Pieza) => editaPiezas(actor.rol) && pieza.editorId === actor.id;
    const [pieza] = await tomarPiezas(tx, [id], esSuya);
    const estado = exigirEstado(pieza, ["enviado", "editado"]);
    await escribir(tx, actor, pieza, estado === "enviado" ? { editadoUrl, editadaEn: new Date(), editadaPor: actor.id } : { editadoUrl });
  });
}

export async function aprobarPieza(actor: ActorDeMedia, piezaId: string, db: Db = dbDeLaApp): Promise<void> {
  const id = validar(idDePieza, piezaId);
  await enTransaccion(db, async (tx) => {
    const [pieza] = await tomarPiezas(tx, [id], await deSusCreadores(tx, actor));
    exigirEstado(pieza, ["editado"]);
    await escribir(tx, actor, pieza, { aprobadaEn: new Date(), aprobadaPor: actor.id });
  });
}

const notaDeCorreccion = z.string().trim().max(2000, "Máximo 2000 caracteres.").nullable().transform((nota) => nota || null);

/** Devuelve la pieza a la cola de su editor, en su mismo puesto, con el link que ya tenía y la nota de qué corregir. */
export async function pedirCorreccion(actor: ActorDeMedia, piezaId: string, nota: string | null, db: Db = dbDeLaApp): Promise<void> {
  const id = validar(idDePieza, piezaId);
  // Sin nota se borra la anterior: ya no es lo que se pide.
  const datos = { notaDeCorreccion: validar(notaDeCorreccion, nota) };
  await enTransaccion(db, async (tx) => {
    const [pieza] = await tomarPiezas(tx, [id], await deSusCreadores(tx, actor));
    exigirEstado(pieza, ["editado", "aprobado"]);
    await escribir(tx, actor, pieza, { editadaEn: null, editadaPor: null, aprobadaEn: null, aprobadaPor: null, ...datos });
  });
}
