import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db as dbDeLaApp } from "@/lib/db";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { esChoqueDeCambios, esViolacionUnica, nombreDeConstraint } from "@/lib/db/errores";
import { piezas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota } from "@/lib/format";
import { vigente } from "@/lib/queries/vigente";
import { deSusCreadores, escribir, idDePieza, tomarPiezas, type Pieza } from "./edicion-de-pieza";
import { espaciosDelDia } from "./espacios-del-dia";
import { leerParrilla } from "./normas";
import { enlaceOpcional, tiposDePieza, validar, type ActorDeMedia } from "./piezas";

/**
 * Lo que una persona decide sobre cuándo sale una pieza (ticket 326): moverla a un espacio, devolverla a la fila y «Ya
 * publiqué». Lo demás lo acomoda `agendaDeCreador` y no se guarda.
 */

const dia = z.iso.date("Elige el día.");
const esquemaDestino = z.object({ espacioId: z.string().uuid("Elige el espacio."), dia });
export type Destino = z.input<typeof esquemaDestino>;

const esquemaPublicacion = z.object({
  url: enlaceOpcional,
  /** Sin día, el que ya tenía la pieza o, si no tenía, hoy. */
  dia: dia.optional(),
  /** Nulo: se publicó ese día fuera de sus espacios. Sin decirlo, el que ya tenía si el día no cambia. */
  espacioId: z.string().uuid().nullable().optional(),
});
export type EntradaPublicacion = z.input<typeof esquemaPublicacion>;

/** La pieza y la que esté puesta en el destino, tomadas juntas. */
async function tomarConLaDelDestino(tx: Db, actor: ActorDeMedia, piezaId: string, destino: Destino): Promise<Pieza[]> {
  const esSuya = await deSusCreadores(tx, actor);
  const ocupa = await tx
    .select({ id: piezas.id })
    .from(piezas)
    .where(and(eq(piezas.espacioId, destino.espacioId), eq(piezas.fechaPublicacion, destino.dia), ne(piezas.id, piezaId), vigente(piezas)));
  return tomarPiezas(tx, [piezaId, ...ocupa.map((fila) => fila.id)], esSuya);
}

/** La que estaba puesta a mano en el destino vuelve a la fila. */
async function desocupar(tx: Db, actor: ActorDeMedia, otra: Pieza | undefined, destino: Destino): Promise<void> {
  // Pudo salir de ahí mientras se esperaba para tomarla.
  if (!otra || !estaEn(otra, destino)) return;
  if (otra.publicadaEn) throw new ErrorDeApp(`En ese espacio ya se publicó «${otra.nombre}».`, 422);
  await escribir(tx, actor, otra, { fechaPublicacion: null, espacioId: null });
}

const estaEn = (pieza: Pieza, destino: Destino) => pieza.espacioId === destino.espacioId && pieza.fechaPublicacion === destino.dia;

async function exigirEspacioAbierto(tx: Db, pieza: Pieza, destino: Destino): Promise<void> {
  const parrilla = (await leerParrilla(tx, [pieza.creadorId], destino.dia)).get(pieza.creadorId);
  const espacio = parrilla && espaciosDelDia(destino.dia, parrilla).find(({ id }) => id === destino.espacioId);
  if (!espacio) throw new ErrorDeApp("Ese espacio no está abierto ese día. Recarga la página.", 422);
  const claseDe = new Map((await tiposDePieza(tx)).map((tipo) => [tipo.id, tipo.clase]));
  if (claseDe.get(pieza.tipoId) !== claseDe.get(espacio.tipoId)) throw new ErrorDeApp(`«${pieza.nombre}» no puede ir ahí: ese espacio es para otra clase de contenido.`, 422);
}

/** La base no deja dos piezas en el mismo espacio el mismo día: quien llega de segundo se entera y no se guarda nada suyo. */
async function enUnEspacio<T>(db: Db, fn: (tx: Db) => Promise<T>): Promise<T> {
  try {
    return await enTransaccion(db, fn);
  } catch (error) {
    const espacioTomado = esViolacionUnica(error) && nombreDeConstraint(error) === "piezas_espacio_fecha_idx";
    if (!espacioTomado && !esChoqueDeCambios(error)) throw error;
    throw new ErrorDeApp("Otra persona acaba de cambiar ese espacio. Recarga la página y vuelve a intentar.", 409);
  }
}

export async function moverAEspacio(actor: ActorDeMedia, piezaId: string, entrada: Destino, db: Db = dbDeLaApp): Promise<void> {
  const id = validar(idDePieza, piezaId);
  const destino = validar(esquemaDestino, entrada);
  if (destino.dia < hoyEnBogota()) throw new ErrorDeApp("Ese día ya pasó. Elige uno de hoy en adelante.", 422);
  await enUnEspacio(db, async (tx) => {
    const [pieza, otra] = await tomarConLaDelDestino(tx, actor, id, destino);
    exigirSinPublicar(pieza);
    await exigirEspacioAbierto(tx, pieza, destino);
    await desocupar(tx, actor, otra, destino);
    await escribir(tx, actor, pieza, { fechaPublicacion: destino.dia, espacioId: destino.espacioId });
  });
}

/** Le quita el día y el espacio: la agenda la pone en el siguiente que le sirva. */
export async function pasarAlProximoEspacio(actor: ActorDeMedia, piezaId: string, db: Db = dbDeLaApp): Promise<void> {
  const id = validar(idDePieza, piezaId);
  await enTransaccion(db, async (tx) => {
    const [pieza] = await tomarPiezas(tx, [id], await deSusCreadores(tx, actor));
    exigirSinPublicar(pieza);
    await escribir(tx, actor, pieza, { fechaPublicacion: null, espacioId: null });
  });
}

function exigirSinPublicar(pieza: Pieza): void {
  if (pieza.publicadaEn) throw new ErrorDeApp(`«${pieza.nombre}» ya se publicó: no se mueve.`, 422);
}

/** «Ya publiqué»: el momento, el día y el espacio en que salió, y el link del video si ya lo hay. En una ya publicada solo cambia el link. */
export async function marcarPublicada(actor: ActorDeMedia, piezaId: string, entrada: EntradaPublicacion, db: Db = dbDeLaApp): Promise<boolean> {
  const id = validar(idDePieza, piezaId);
  const { url, ...cuando } = validar(esquemaPublicacion, entrada);
  if (cuando.dia && cuando.dia > hoyEnBogota()) throw new ErrorDeApp("Ese día todavía no llega: no se puede marcar como publicada.", 422);
  return enUnEspacio(db, async (tx) => {
    const destino = cuando.dia && cuando.espacioId ? { dia: cuando.dia, espacioId: cuando.espacioId } : null;
    const [pieza, otra] = destino ? await tomarConLaDelDestino(tx, actor, id, destino) : await tomarPiezas(tx, [id], await deSusCreadores(tx, actor));
    const link = url ? { publicadaUrl: url } : {};
    if (pieza.publicadaEn) return url ? escribir(tx, actor, pieza, link) : false;
    // Un espacio cerrado después de ponerla ahí no impide contar que ahí salió.
    if (destino && !estaEn(pieza, destino)) {
      await exigirEspacioAbierto(tx, pieza, destino);
      await desocupar(tx, actor, otra, destino);
    }
    const fechaPublicacion = cuando.dia ?? pieza.fechaPublicacion ?? hoyEnBogota();
    const espacioId = cuando.espacioId === undefined && fechaPublicacion === pieza.fechaPublicacion ? pieza.espacioId : destino?.espacioId ?? null;
    return escribir(tx, actor, pieza, { publicadaEn: new Date(), fechaPublicacion, espacioId, ...link });
  });
}
