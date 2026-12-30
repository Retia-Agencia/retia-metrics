import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db as dbDeLaApp } from "@/lib/db";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { esChoqueDeCambios, esViolacionUnica, nombreDeConstraint } from "@/lib/db/errores";
import { piezas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { sumarDias } from "@/lib/dias-habiles";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota } from "@/lib/format";
import { vigente } from "@/lib/queries/vigente";
import { puedeEsperarEnLaFila } from "./agenda-de-creador";
import { deSusCreadores, escribir, idDePieza, tomarPiezas, type Pieza } from "./edicion-de-pieza";
import { espaciosDelDia } from "./espacios-del-dia";
import { leerParrilla } from "./normas";
import { enlaceOpcional, tiposDePieza, validar, type ActorDeMedia } from "./piezas";
import { REDES_DE_CONTENIDO } from "./redes";
import { guardarLinksPublicados, quitarLinksPublicados } from "./redes-de-pieza";

/**
 * Lo que una persona decide sobre cuándo sale una pieza (ticket 326): moverla a un espacio, devolverla a la fila, «Ya
 * publiqué» y corregirlo. Lo demás lo acomoda `agendaDeCreador` y no se guarda.
 */

const dia = z.iso.date("Elige el día.");
const esquemaDestino = z.object({ espacioId: z.string().uuid("Elige el espacio."), dia });
export type Destino = z.input<typeof esquemaDestino>;

const esquemaPublicacion = z.object({
  /** El link del video en cada red. Vacío: esa red no tiene, y si tenía se borra. Una red que no llega conserva el suyo. */
  links: z
    .array(z.object({ red: z.enum(REDES_DE_CONTENIDO, { error: "Elige una red de la lista." }), url: enlaceOpcional }))
    .refine((links) => new Set(links.map(({ red }) => red)).size === links.length, "Una red llegó dos veces. Recarga la página.")
    .default([]),
  /** Sin día, el que ya tenía la pieza; hoy, si no tenía o si no ha llegado. */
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

const claseDe = async (tx: Db, pieza: Pieza) => (await tiposDePieza(tx)).find((tipo) => tipo.id === pieza.tipoId)!.clase;

const estaEn = (pieza: Pieza, destino: Destino) => pieza.espacioId === destino.espacioId && pieza.fechaPublicacion === destino.dia;

/** Los espacios abiertos ese día para el creador de la pieza, y si son de su clase de contenido. */
async function espaciosPara(tx: Db, pieza: Pieza, dia: string) {
  const parrilla = (await leerParrilla(tx, [pieza.creadorId], dia)).get(pieza.creadorId)!;
  const claseDe = new Map((await tiposDePieza(tx)).map((tipo) => [tipo.id, tipo.clase]));
  return espaciosDelDia(dia, parrilla).map((espacio) => ({ ...espacio, esDeSuClase: claseDe.get(espacio.tipoId) === claseDe.get(pieza.tipoId) }));
}

async function exigirEspacioAbierto(tx: Db, pieza: Pieza, destino: Destino): Promise<void> {
  const espacio = (await espaciosPara(tx, pieza, destino.dia)).find(({ id }) => id === destino.espacioId);
  if (!espacio) throw new ErrorDeApp("Ese espacio no está abierto ese día. Recarga la página.", 422);
  if (!espacio.esDeSuClase) throw new ErrorDeApp(`«${pieza.nombre}» no puede ir ahí: ese espacio es para otra clase de contenido.`, 422);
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
    if (!puedeEsperarEnLaFila(pieza, await claseDe(tx, pieza))) throw new ErrorDeApp(`«${pieza.nombre}» se quedaría sin día. Muévela a otro espacio.`, 422);
    await escribir(tx, actor, pieza, { fechaPublicacion: null, espacioId: null });
  });
}

const enBitacora = (actor: ActorDeMedia, pieza: Pieza) => ({ actorId: actor.id, piezaId: pieza.id, etiqueta: `pieza ${pieza.codigo}` });

function exigirSinPublicar(pieza: Pieza): void {
  if (pieza.publicadaEn) throw new ErrorDeApp(`«${pieza.nombre}» ya se publicó: no se mueve.`, 422);
}

/** «Ya publiqué»: el momento, el día y el espacio en que salió, y los links del video que ya haya. En una ya publicada solo cambian los links. */
export async function marcarPublicada(actor: ActorDeMedia, piezaId: string, entrada: EntradaPublicacion, db: Db = dbDeLaApp): Promise<boolean> {
  const id = validar(idDePieza, piezaId);
  const { links, ...cuando } = validar(esquemaPublicacion, entrada);
  const hoy = hoyEnBogota();
  if (cuando.dia && cuando.dia > hoy) throw new ErrorDeApp("Ese día todavía no llega: no se puede marcar como publicada.", 422);
  return enUnEspacio(db, async (tx) => {
    const destino = cuando.dia && cuando.espacioId ? { dia: cuando.dia, espacioId: cuando.espacioId } : null;
    const [pieza, otra] = destino ? await tomarConLaDelDestino(tx, actor, id, destino) : await tomarPiezas(tx, [id], await deSusCreadores(tx, actor));
    const cambioDeLinks = await guardarLinksPublicados(tx, enBitacora(actor, pieza), links);
    if (pieza.publicadaEn) return cambioDeLinks;
    // Un espacio cerrado después de ponerla ahí no impide contar que ahí salió.
    if (destino && !estaEn(pieza, destino)) {
      await exigirEspacioAbierto(tx, pieza, destino);
      await desocupar(tx, actor, otra, destino);
    }
    const suDia = pieza.fechaPublicacion && pieza.fechaPublicacion <= hoy ? pieza.fechaPublicacion : hoy;
    const fechaPublicacion = cuando.dia ?? suDia;
    const espacioId = cuando.espacioId === undefined && fechaPublicacion === pieza.fechaPublicacion ? pieza.espacioId : destino?.espacioId ?? null;
    return escribir(tx, actor, pieza, { publicadaEn: new Date(), fechaPublicacion, espacioId });
  });
}

/** Deshace «Ya publiqué». Conserva su lugar; si no tenía espacio y puede esperar en la fila, vuelve a ella. Un carrusel sin día no saldría en ninguna parte. */
export async function quitarPublicada(actor: ActorDeMedia, piezaId: string, db: Db = dbDeLaApp): Promise<boolean> {
  const id = validar(idDePieza, piezaId);
  return enTransaccion(db, async (tx) => {
    const [pieza] = await tomarPiezas(tx, [id], await deSusCreadores(tx, actor));
    if (!pieza.publicadaEn) return false;
    const vuelveALaFila = !pieza.espacioId && puedeEsperarEnLaFila({ ...pieza, publicadaEn: null }, await claseDe(tx, pieza));
    await quitarLinksPublicados(tx, enBitacora(actor, pieza));
    // `publicadaUrl` ya no se usa, pero su CHECK sigue en la base hasta que se borre la columna.
    return escribir(tx, actor, pieza, { publicadaEn: null, publicadaUrl: null, ...(vuelveALaFila ? { fechaPublicacion: null } : {}) });
  });
}

/** Se marcó hoy, pero salió ayer: queda en un espacio libre de ayer (el mismo, uno de su tipo o uno de su clase) o sin espacio. */
export async function salioAyer(actor: ActorDeMedia, piezaId: string, db: Db = dbDeLaApp): Promise<boolean> {
  const id = validar(idDePieza, piezaId);
  const hoy = hoyEnBogota();
  const ayer = sumarDias(hoy, -1);
  return enUnEspacio(db, async (tx) => {
    const [pieza] = await tomarPiezas(tx, [id], await deSusCreadores(tx, actor));
    if (!pieza.publicadaEn || pieza.fechaPublicacion !== hoy) throw new ErrorDeApp(`«${pieza.nombre}» no está marcada como publicada hoy. Recarga la página.`, 422);
    const tomados = await tx
      .select({ espacioId: piezas.espacioId })
      .from(piezas)
      .where(and(eq(piezas.creadorId, pieza.creadorId), eq(piezas.fechaPublicacion, ayer), vigente(piezas)));
    const libres = (await espaciosPara(tx, pieza, ayer)).filter((espacio) => espacio.esDeSuClase && !tomados.some(({ espacioId }) => espacioId === espacio.id));
    const suyo = libres.find((espacio) => espacio.id === pieza.espacioId) ?? libres.find((espacio) => espacio.tipoId === pieza.tipoId) ?? libres[0];
    return escribir(tx, actor, pieza, { fechaPublicacion: ayer, espacioId: suyo?.id ?? null });
  });
}
