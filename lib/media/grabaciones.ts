import { and, asc, eq, inArray, max, sql } from "drizzle-orm";
import { z } from "zod";
import { subeCrudos, trabajaContenido } from "@/lib/auth/roles";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import { db as dbDeLaApp } from "@/lib/db";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { changeLog, creadores, crudos, grabaciones, guiones, piezas, tiposPieza } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esquemaUrlHttps } from "@/lib/enlaces/guardados";
import { ErrorDeApp } from "@/lib/errors";
import { fecha as fechaLegible } from "@/lib/format";
import { vigente } from "@/lib/queries/vigente";
import { enviarAEditor } from "./edicion-de-pieza";
import { exigirQueTrabajaContenido, tomarPersonaActiva } from "./equipo";
import { quedoLibre } from "./estado-de-grabacion";
import { esquemaGuion } from "./guion-de-pieza";
import { idDeGuion } from "./guiones-por-grabar";
import { creadorActivo, creadoresVisibles, crearPiezaConRastro, exigirTramoValido, leerCreador, nombreDeLaPieza, segundoDelCrudo, SIN_VIDEO, validar, type ActorDeMedia } from "./piezas";
import { esquemaRedes } from "./redes-de-pieza";
import { GUIONES_POR_LLEVAR } from "./tipos-de-grabacion";

/**
 * La grabación: sus guiones, sus crudos y qué se grabó. Toda escritura toma primero la fila de la grabación y después la de
 * los guiones que toca, en ese orden: dos personas a la vez se esperan, y la segunda decide sobre lo que dejó la primera.
 */

type Grabacion = typeof grabaciones.$inferSelect;
type Guion = typeof guiones.$inferSelect;

export const idDeGrabacion = z.string().uuid("No encontramos esa grabación.");
export const idDeCrudo = z.string().uuid("Elige el crudo.");
const enlaceDelCrudo = esquemaUrlHttps("Pega el link de la carpeta, completo.");
const guionesElegidos = z.array(idDeGuion).min(1, "Elige al menos un guion.").max(GUIONES_POR_LLEVAR, `Máximo ${GUIONES_POR_LLEVAR} guiones a la vez.`).transform((ids) => [...new Set(ids)]);

const esquemaCambios = z.object({
  fecha: z.iso.date("Elige el día de la grabación."),
  audiovisualId: z.string().uuid("Elige quién graba.").nullable(),
});
export type CambiosDeGrabacion = z.input<typeof esquemaCambios>;

const esquemaGrabacion = esquemaCambios.extend({
  creadorId: z.string().uuid("Elige el creador."),
  /** Los que se llevan desde ya. Vacío: se eligen después. */
  guionIds: z.array(idDeGuion).default([]),
});
export type EntradaGrabacion = z.input<typeof esquemaGrabacion>;

const esquemaGuionNuevo = esquemaGuion.extend({ titulo: nombreDeLaPieza });
export type EntradaGuionNuevo = z.input<typeof esquemaGuionNuevo>;

/** El motivo que tenía el guion en la pantalla de quien decide. Si ya es otro, alguien más lo marcó entre tanto. */
const motivoVisto = z.string().nullable().default(null);
const videoDelCrudo = z.object({
  id: z.string().regex(/^[\w-]{10,200}$/, "Ese video no es de Drive. Recarga la página."),
  nombre: z.string().min(1, "El video no tiene nombre.").max(300, "El nombre del video es demasiado largo."),
  /** El link del crudo en que se buscó. */
  carpeta: z.string(),
});
const esquemaDecision = z.discriminatedUnion("seGrabo", [
  z.object({
    seGrabo: z.literal(true),
    guionId: idDeGuion,
    crudoId: idDeCrudo,
    /** En qué video de la carpeta quedó. No se comprueba contra el cruce: solo arma un link de Drive. */
    video: videoDelCrudo.nullable().default(null),
    desdeSeg: segundoDelCrudo,
    hastaSeg: segundoDelCrudo,
    tipoId: z.string().uuid("Elige el tipo de pieza."),
    redes: esquemaRedes,
    motivoVisto,
  }),
  z.object({
    seGrabo: z.literal(false),
    guionId: idDeGuion,
    motivo: z.string({ error: "Cuéntanos por qué no se grabó." }).trim().min(1, "Cuéntanos por qué no se grabó.").max(300, "Máximo 300 caracteres."),
    volverAProponer: z.boolean().default(true),
    motivoVisto,
  }),
]);
const esquemaDecisiones = z
  .array(esquemaDecision)
  .min(1, "Marca al menos un guion.")
  .max(GUIONES_POR_LLEVAR, `Máximo ${GUIONES_POR_LLEVAR} guiones a la vez.`)
  .refine((lista) => new Set(lista.map((d) => d.guionId)).size === lista.length, "Un guion llegó dos veces. Recarga la página.");
export type DecisionDeGuion = z.input<typeof esquemaDecision>;

/** Un guion del que ya no se dice por qué no se grabó: la marca vuelve a su valor de siempre. */
const SIN_MOTIVO = { motivoNoGrabado: null, volverAProponer: true };

/**
 * El orden de los guiones de una grabación. Los que no tienen puesto son de antes de que se guardara y van primero, por la hora
 * en que se crearon. El número que ve la persona es el lugar en esta lista.
 */
export const enSuOrden = [sql`${guiones.puesto} asc nulls first`, asc(guiones.createdAt), asc(guiones.id)];

/** Al final de la lista. Solo con la grabación ya bloqueada por `tomarGrabacion`: así dos personas no reciben el mismo. */
export async function siguientePuesto(tx: Db, grabacionId: string): Promise<number> {
  const [{ ultimo }] = await tx.select({ ultimo: max(guiones.puesto) }).from(guiones).where(eq(guiones.grabacionId, grabacionId));
  return (ultimo ?? 0) + 1;
}

const nombreEnBitacora = (creador: string, dia: string) => `grabación de ${creador} del ${fechaLegible(dia)}`;

/**
 * La grabación, bloqueada. Media llega a las de los creadores que ve; audiovisual, solo a las suyas: lo que es solo de media exige
 * además `exigirQueTrabajaContenido`. Una anulada, ajena o inexistente responde lo mismo.
 */
export async function tomarGrabacion(tx: Db, actor: ActorDeMedia, id: string): Promise<Grabacion & { etiqueta: string }> {
  const visibles = trabajaContenido(actor.rol) ? new Set((await creadoresVisibles(actor, tx)).map((creador) => creador.id)) : null;
  const [fila] = await tx
    .select({ grabacion: grabaciones, creador: creadores.nombre })
    .from(grabaciones)
    .innerJoin(creadores, eq(creadores.id, grabaciones.creadorId))
    .where(and(eq(grabaciones.id, id), vigente(grabaciones)))
    .for("no key update", { of: grabaciones });
  const alcanza = fila && (visibles ? visibles.has(fila.grabacion.creadorId) : subeCrudos(actor.rol) && fila.grabacion.audiovisualId === actor.id);
  if (!alcanza) throw new ErrorDeApp("No encontramos esa grabación. Puede que la hayan anulado: recarga la página.", 404);
  return { ...fila.grabacion, etiqueta: nombreEnBitacora(fila.creador, fila.grabacion.fecha) };
}

const rastro = (tx: Db, actor: ActorDeMedia, etiqueta: string) => ({ db: tx, actorId: actor.id, etiqueta });
const deGrabacion = (tx: Db, actor: ActorDeMedia, etiqueta: string) => ({ ...rastro(tx, actor, etiqueta), tabla: grabaciones, nombreTabla: "grabaciones" as const });
const deCrudo = (tx: Db, actor: ActorDeMedia, etiqueta: string) => ({ ...rastro(tx, actor, etiqueta), tabla: crudos, nombreTabla: "crudos" as const });
const deGuion = (tx: Db, actor: ActorDeMedia, etiqueta: string) => ({ ...rastro(tx, actor, etiqueta), tabla: guiones, nombreTabla: "guiones" as const });

/** Se lee DESPUÉS de bloquear los guiones: así ve la pieza que otra persona acaba de crear. */
export async function guionesConPieza(db: Db, ids: readonly string[]): Promise<Set<string | null>> {
  if (ids.length === 0) return new Set();
  const filas = await db.select({ guionId: piezas.guionId }).from(piezas).where(and(inArray(piezas.guionId, [...ids]), vigente(piezas)));
  return new Set(filas.map((fila) => fila.guionId));
}

const tomarGuionesDe = (tx: Db, grabacionId: string): Promise<Guion[]> =>
  tx.select().from(guiones).where(eq(guiones.grabacionId, grabacionId)).orderBy(asc(guiones.id)).for("no key update");

const crudosDe = (tx: Db, grabacionId: string) => tx.select().from(crudos).where(eq(crudos.grabacionId, grabacionId));

const tomarAudiovisual = (tx: Db, id: string) => tomarPersonaActiva(tx, id, subeCrudos, "Esa persona ya no es audiovisual activo. Elige otra.");

export async function agendarGrabacion(actor: ActorDeMedia, entrada: EntradaGrabacion, db: Db = dbDeLaApp): Promise<string> {
  const { guionIds, ...datos } = validar(esquemaGrabacion, entrada);
  return enTransaccion(db, async (tx) => {
    const creador = await creadorActivo(tx, actor, datos.creadorId);
    if (datos.audiovisualId) await tomarAudiovisual(tx, datos.audiovisualId);
    const id = await crearConRastro(deGrabacion(tx, actor, nombreEnBitacora(creador.nombre, datos.fecha)), { ...datos, creadaPor: actor.id });
    if (guionIds.length > 0) await llevarGuiones(actor, id, guionIds, tx);
    return id;
  });
}

export async function cambiarGrabacion(actor: ActorDeMedia, grabacionId: string, entrada: CambiosDeGrabacion, db: Db = dbDeLaApp): Promise<void> {
  const id = validar(idDeGrabacion, grabacionId);
  const datos = validar(esquemaCambios, entrada);
  exigirQueTrabajaContenido(actor);
  await enTransaccion(db, async (tx) => {
    const grabacion = await tomarGrabacion(tx, actor, id);
    // Quien ya la tenía la conserva aunque se haya desactivado: si no, tampoco se podría corregir la fecha.
    if (datos.audiovisualId && datos.audiovisualId !== grabacion.audiovisualId) await tomarAudiovisual(tx, datos.audiovisualId);
    await editarConRastro(deGrabacion(tx, actor, grabacion.etiqueta), id, datos);
  });
}

/** Solo una de la que no salió ninguna pieza. Sus guiones quedan libres, menos los que ya tienen motivo: ese motivo sigue contando. */
export async function anularGrabacion(actor: ActorDeMedia, grabacionId: string, motivo: string, db: Db = dbDeLaApp): Promise<void> {
  const id = validar(idDeGrabacion, grabacionId);
  const motivoAnulacion = validar(z.string().trim().min(1, "Cuéntanos por qué se anula.").max(300, "Máximo 300 caracteres."), motivo);
  exigirQueTrabajaContenido(actor);
  await enTransaccion(db, async (tx) => {
    const grabacion = await tomarGrabacion(tx, actor, id);
    const llevados = await tomarGuionesDe(tx, id);
    if ((await guionesConPieza(tx, llevados.map((guion) => guion.id))).size > 0) {
      throw new ErrorDeApp("De esta grabación ya salieron piezas: no se anula.", 422);
    }
    for (const guion of llevados.filter((g) => g.motivoNoGrabado === null)) {
      await editarConRastro(deGuion(tx, actor, guion.titulo), guion.id, { grabacionId: null, puesto: null, notasDelCrudo: null });
    }
    await editarConRastro(deGrabacion(tx, actor, grabacion.etiqueta), id, { anuladoEn: new Date(), anuladoPor: actor.id, motivoAnulacion });
  });
}

export async function agregarGuion(actor: ActorDeMedia, grabacionId: string, entrada: EntradaGuionNuevo, db: Db = dbDeLaApp): Promise<void> {
  const id = validar(idDeGrabacion, grabacionId);
  const datos = validar(esquemaGuionNuevo, entrada);
  exigirQueTrabajaContenido(actor);
  await enTransaccion(db, async (tx) => {
    const { creadorId } = await tomarGrabacion(tx, actor, id);
    await crearConRastro(deGuion(tx, actor, datos.titulo), { ...datos, creadorId, grabacionId: id, puesto: await siguientePuesto(tx, id), creadoPor: actor.id });
  });
}

/** Pasa guiones libres del mismo creador a la grabación, al final y del más viejo al más nuevo. Todos o ninguno. */
export async function llevarGuiones(actor: ActorDeMedia, grabacionId: string, guionIds: string[], db: Db = dbDeLaApp): Promise<void> {
  const id = validar(idDeGrabacion, grabacionId);
  const ids = validar(guionesElegidos, guionIds);
  exigirQueTrabajaContenido(actor);
  await enTransaccion(db, async (tx) => {
    const grabacion = await tomarGrabacion(tx, actor, id);
    const { faltan: elegidos } = await tomarLibres(tx, grabacion, ids);
    const desde = await siguientePuesto(tx, id);
    const porEdad = elegidos.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
    for (const [i, guion] of porEdad.entries()) await ponerEnGrabacion(tx, actor, id, guion, { puesto: desde + i, notasDelCrudo: null });
  });
}

/** Los pedidos, bloqueados: los que faltan por llevar y los que ya están en la grabación. Falla si alguno no es del creador o ya no está libre. */
export async function tomarLibres(tx: Db, { id, creadorId }: Pick<Grabacion, "id" | "creadorId">, ids: readonly string[]): Promise<{ faltan: Guion[]; yaEstan: Guion[] }> {
  if (ids.length === 0) return { faltan: [], yaEstan: [] };
  const elegidos = await tx
    .select()
    .from(guiones)
    .where(and(inArray(guiones.id, [...ids]), eq(guiones.creadorId, creadorId)))
    .orderBy(asc(guiones.id))
    .for("no key update");
  if (elegidos.length !== ids.length) throw new ErrorDeApp("No encontramos uno de esos guiones. Recarga la página.", 404);
  const conPieza = await guionesConPieza(tx, ids);
  const faltan = elegidos.filter((guion) => guion.grabacionId !== id);
  const ocupado = faltan.find((guion) => !quedoLibre({ ...guion, motivo: guion.motivoNoGrabado, tienePieza: conPieza.has(guion.id) }));
  if (ocupado) throw new ErrorDeApp(`«${ocupado.titulo}» ya no está libre. Recarga la página.`, 422);
  return { faltan, yaEstan: elegidos.filter((guion) => guion.grabacionId === id) };
}

/** La única forma de cambiar un guion de grabación: el puesto, las notas y el motivo eran de la otra y no pasan a esta. */
export async function ponerEnGrabacion(tx: Db, actor: ActorDeMedia, grabacionId: string, guion: Guion, lugar: { puesto: number; notasDelCrudo: string | null; clase?: Guion["clase"] }): Promise<void> {
  await editarConRastro(deGuion(tx, actor, guion.titulo), guion.id, { grabacionId, ...lugar, ...SIN_MOTIVO });
}

/** Le pone notas a uno que ya está en la grabación. `vistas` son las que tenía al revisar: si otra persona las cambió, no se pisan. */
export async function anotarGuion(tx: Db, actor: ActorDeMedia, guion: Guion, { notas, vistas }: { notas: string | null; vistas: string | null }): Promise<void> {
  if (notas === null || notas === guion.notasDelCrudo) return;
  if (guion.notasDelCrudo !== vistas) throw new ErrorDeApp(`«${guion.titulo}» ya tiene otras notas. Míralas antes de guardar.`, 422);
  await editarConRastro(deGuion(tx, actor, guion.titulo), guion.id, { notasDelCrudo: notas });
}

function exigirLinkNuevo(existentes: readonly { url: string }[], url: string): void {
  if (existentes.some((crudo) => crudo.url === url)) throw new ErrorDeApp("Ese link ya está en esta grabación.", 422);
}

export async function pegarCrudo(actor: ActorDeMedia, grabacionId: string, enlace: string, db: Db = dbDeLaApp): Promise<void> {
  const id = validar(idDeGrabacion, grabacionId);
  const url = validar(enlaceDelCrudo, enlace);
  await enTransaccion(db, async (tx) => {
    const grabacion = await tomarGrabacion(tx, actor, id);
    exigirLinkNuevo(await crudosDe(tx, id), url);
    await crearConRastro(deCrudo(tx, actor, grabacion.etiqueta), { grabacionId: id, url, subidoPor: actor.id });
  });
}

/** El crudo pedido, con su grabación bloqueada. */
async function tomarCrudo(tx: Db, actor: ActorDeMedia, grabacionId: string, crudoId: string) {
  const grabacion = await tomarGrabacion(tx, actor, grabacionId);
  const todos = await crudosDe(tx, grabacionId);
  const crudo = todos.find((c) => c.id === crudoId);
  if (!crudo) throw new ErrorDeApp("No encontramos ese crudo. Recarga la página.", 404);
  const llevados = await tx.select({ id: guiones.id }).from(guiones).where(eq(guiones.grabacionId, grabacionId));
  const usan = llevados.length === 0 ? [] : await tx
    .select({ id: piezas.id, codigo: piezas.codigo })
    .from(piezas)
    .where(and(inArray(piezas.guionId, llevados.map((guion) => guion.id)), eq(piezas.crudoUrl, crudo.url), vigente(piezas)))
    .orderBy(asc(piezas.id))
    .for("no key update");
  return { grabacion, crudo, otros: todos.filter((c) => c.id !== crudoId), usan };
}

/** El link corregido llega también a las piezas que lo copiaron: el editor abre la carpeta buena. El video era de la otra. */
export async function corregirCrudo(actor: ActorDeMedia, grabacionId: string, crudoId: string, enlace: string, db: Db = dbDeLaApp): Promise<void> {
  const ids = validar(z.tuple([idDeGrabacion, idDeCrudo]), [grabacionId, crudoId]);
  const url = validar(enlaceDelCrudo, enlace);
  await enTransaccion(db, async (tx) => {
    const { grabacion, crudo, otros, usan } = await tomarCrudo(tx, actor, ...ids);
    if (url === crudo.url) return;
    exigirLinkNuevo(otros, url);
    await editarConRastro(deCrudo(tx, actor, grabacion.etiqueta), crudoId, { url });
    for (const pieza of usan) {
      await editarConRastro({ ...rastro(tx, actor, `pieza ${pieza.codigo}`), tabla: piezas, nombreTabla: "piezas" }, pieza.id, { crudoUrl: url, ...SIN_VIDEO });
    }
  });
}

export async function quitarCrudo(actor: ActorDeMedia, grabacionId: string, crudoId: string, db: Db = dbDeLaApp): Promise<void> {
  const ids = validar(z.tuple([idDeGrabacion, idDeCrudo]), [grabacionId, crudoId]);
  await enTransaccion(db, async (tx) => {
    const { grabacion, crudo, usan } = await tomarCrudo(tx, actor, ...ids);
    if (usan.length > 0) throw new ErrorDeApp("Ese crudo ya se está usando: corrige su link en vez de quitarlo.", 422);
    await tx.insert(changeLog).values({
      tabla: "crudos", registroId: crudo.id, etiqueta: grabacion.etiqueta, campo: "borrado", valorAnterior: crudo.url, valorNuevo: null, origen: "app", userId: actor.id,
    });
    await tx.delete(crudos).where(eq(crudos.id, crudo.id));
  });
}

/**
 * Lo que pasó con cada guion. «Se grabó» crea su pieza; «no se grabó» guarda el motivo. Un guion que ya tiene pieza no crea
 * otra: repetir la confirmación no cambia nada. Con `editorId`, las piezas nacen ya en su cola, en el orden de los guiones. Todo o nada.
 * Devuelve cuántas piezas creó: menos de las pedidas es que otra persona confirmó antes.
 */
export async function confirmarGrabacion(actor: ActorDeMedia, grabacionId: string, entrada: DecisionDeGuion[], editorId: string | null = null, db: Db = dbDeLaApp): Promise<number> {
  const id = validar(idDeGrabacion, grabacionId);
  const decisiones = validar(esquemaDecisiones, entrada);
  exigirQueTrabajaContenido(actor);
  return enTransaccion(db, async (tx) => {
    const grabacion = await tomarGrabacion(tx, actor, id);
    const llevados = new Map((await tomarGuionesDe(tx, id)).map((guion) => [guion.id, guion]));
    const conPieza = await guionesConPieza(tx, [...llevados.keys()]);
    const urlDe = new Map((await crudosDe(tx, id)).map((crudo) => [crudo.id, crudo.url]));
    const tipos = await tx.select({ id: tiposPieza.id }).from(tiposPieza).where(and(eq(tiposPieza.activo, true), eq(tiposPieza.clase, "se_edita")));
    // Aunque lo hayan desactivado: lo que ya se agendó se puede cerrar.
    const creador = decisiones.some((d) => d.seGrabo) ? await leerCreador(tx, grabacion.creadorId) : null;

    const nuevas: string[] = [];
    for (const decision of decisiones) {
      const guion = llevados.get(decision.guionId);
      if (!guion) throw new ErrorDeApp("Uno de los guiones ya no está en esta grabación. Recarga la página.", 422);
      const yaTiene = conPieza.has(guion.id);
      const loQueQueda = decision.seGrabo ? null : decision.motivo;
      if (guion.motivoNoGrabado !== null && guion.motivoNoGrabado !== decision.motivoVisto && guion.motivoNoGrabado !== loQueQueda) {
        throw new ErrorDeApp(`Otra persona marcó que «${guion.titulo}» no se grabó. Recarga la página.`, 409);
      }
      if (!decision.seGrabo) {
        if (yaTiene) throw new ErrorDeApp(`«${guion.titulo}» ya se confirmó como grabado. Recarga la página; si no se grabó, anula su pieza.`, 422);
        await editarConRastro(deGuion(tx, actor, guion.titulo), guion.id, { motivoNoGrabado: decision.motivo, volverAProponer: decision.volverAProponer });
        continue;
      }
      if (yaTiene) continue;
      const crudoUrl = urlDe.get(decision.crudoId);
      if (!crudoUrl) throw new ErrorDeApp("Ese crudo ya no está en esta grabación. Recarga la página.", 422);
      if (!tipos.some((tipo) => tipo.id === decision.tipoId)) throw new ErrorDeApp("Elige un tipo de pieza activo que pase por edición.", 422);
      exigirTramoValido(decision.desdeSeg, decision.hastaSeg);
      // Corrigieron el link con la pantalla abierta: ni el video ni sus minutos son de la carpeta nueva.
      const { video, desdeSeg, hastaSeg } = decision.video && decision.video.carpeta !== crudoUrl ? { video: null, desdeSeg: null, hastaSeg: null } : decision;
      // Alguien pudo marcarlo antes como no grabado: ya se sabe que sí.
      await editarConRastro(deGuion(tx, actor, guion.titulo), guion.id, SIN_MOTIVO);
      nuevas.push(await crearPiezaConRastro(tx, actor, creador!, {
        nombre: guion.titulo,
        tipoId: decision.tipoId,
        redes: decision.redes,
        cta: null,
        fechaPublicacion: null,
        permanente: false,
        deLaGrabacion: { guionId: guion.id, crudoUrl, crudoVideoId: video?.id ?? null, crudoVideoNombre: video?.nombre ?? null, crudoDesdeSeg: desdeSeg, crudoHastaSeg: hastaSeg },
      }));
    }
    if (editorId && nuevas.length > 0) await enviarAEditor(actor, { piezaIds: nuevas, editorId }, tx);
    return nuevas.length;
  });
}
