import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { exigirProgramaEnAlcance } from "@/lib/catalogo/acceso-programa";
import { creadores as catalogoDeCreadores, esquemaCreador, type EntradaCreador } from "@/lib/catalogo/creadores";
import { editarConRastro } from "@/lib/crm/rastro";
import { db as dbDeLaApp } from "@/lib/db";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { creadores, piezas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { trabajaContenido } from "@/lib/auth/roles";
import { sanearUtm } from "@/lib/atribucion/sanear-utm";
import { vigente } from "@/lib/queries/vigente";
import { tomarPersonaActiva } from "./equipo";
import { creadorActivo, crearLinkFijoDeCreador, exigirAccesoAlCreador, validar, type ActorDeMedia } from "./piezas";
import { redesDeLaPieza } from "./redes-de-pieza";

/**
 * Crear y editar creadores con la reja de media (ticket 316, ADR 0107 y 0110). El molde de
 * catalogo pone el rastro; esto pone QUIEN: solo quien `trabajaContenido`, y solo creadores
 * (y programas) dentro de su alcance. Un creador sin programa lo toca solo quien no tiene
 * alcance limitado.
 *
 * Cambiar el programa de un creador (ADR 0110 punto 2: "si entra a un programa, se le asigna
 * y mide desde ese dia"): una pieza no cambia de programa, asi que su permanente VIVA se
 * anula con motivo automatico y se crea otra igual (tipo, red, CTA) bajo el programa nuevo,
 * con codigo nuevo, TODO en la misma transaccion. El link fijo anterior deja de emparejar
 * (aviso `pieza_desconocida`), pero las piezas viejas y sus leads ya atribuidos conservan su
 * historia. Las piezas con fecha no se mudan: quedan en el programa con el que nacieron.
 */
export const MOTIVO_CAMBIO_DE_PROGRAMA = "El creador cambió de programa.";

const MENSAJE_FUERA_DE_ALCANCE = "No puedes gestionar creadores de un programa fuera de tu alcance.";

export function exigirQueTrabajaContenido(actor: ActorDeMedia): void {
  if (!trabajaContenido(actor.rol)) throw new ErrorDeApp("No tienes permiso para gestionar contenido.", 403);
}

/**
 * El slug es plomeria del UTM, no una decision de media: sale del nombre (minusculas, sin tildes,
 * con guiones) y, si ya existe, se le suma un numero. Una entrada con slug explicito se respeta.
 */
export async function slugDisponible(db: Db, nombre: string): Promise<string> {
  const base = sanearUtm(nombre).replaceAll("_", "-").slice(0, 36);
  if (base === "") throw new ErrorDeApp("El nombre necesita al menos una letra o un número.", 400);
  const filas = await db.select({ slug: creadores.slug }).from(creadores);
  return conNumeroSiHaceFalta(base, "-", new Set(filas.map((f) => f.slug.toLowerCase())));
}

export function conNumeroSiHaceFalta(base: string, separador: string, usados: ReadonlySet<string>): string {
  let libre = base;
  for (let n = 2; usados.has(libre); n++) libre = `${base}${separador}${n}`;
  return libre;
}

/**
 * Dos creadores no comparten nombre: sería la misma persona dos veces, con sus piezas repartidas. No distingue mayúsculas, tildes ni
 * espacios. Mira a todos, también a los que quien pregunta no ve. Dos altas a la vez chocan en el índice único del slug.
 */
async function exigirNombreLibre(db: Db, nombre: string, salvo?: string): Promise<void> {
  const clave = sanearUtm(nombre);
  const filas = await db.select({ id: creadores.id, nombre: creadores.nombre, activo: creadores.activo }).from(creadores);
  const otro = filas.find((fila) => fila.id !== salvo && sanearUtm(fila.nombre) === clave);
  if (otro) throw new ErrorDeApp(otro.activo ? "Ya hay un creador con ese nombre." : "Ya hay un creador con ese nombre, desactivado. Actívalo en vez de crear otro.", 409);
}

export type EntradaNuevoCreador = Omit<EntradaCreador, "slug"> & { slug?: string };

export async function crearCreador(actor: ActorDeMedia, entrada: EntradaNuevoCreador, db: Db = dbDeLaApp) {
  exigirQueTrabajaContenido(actor);
  const slug = entrada.slug?.trim() || (await slugDisponible(db, entrada.nombre));
  const datos = await normalizando(async () => esquemaCreador.parse({ ...entrada, slug }));
  if (datos.programId) await exigirProgramaEnAlcance(db, actor, datos.programId, MENSAJE_FUERA_DE_ALCANCE);
  else await exigirAccesoAlCreador(db, actor, { programId: null });
  await exigirNombreLibre(db, datos.nombre);
  return normalizando(() => catalogoDeCreadores(db).crear(actor.id, datos));
}

/** Lo que no viene se queda como estaba: el slug ya viaja en links publicados. */
export type CambiosDeCreador = Pick<EntradaCreador, "nombre" | "programId"> & Partial<EntradaCreador>;

async function creadorEnAlcance(db: Db, actor: ActorDeMedia, creadorId: string, { conBloqueo = false } = {}) {
  exigirQueTrabajaContenido(actor);
  const consulta = db.select().from(creadores).where(eq(creadores.id, validar(z.uuid("No existe el creador."), creadorId)));
  const [creador] = await (conBloqueo ? consulta.for("no key update") : consulta);
  if (!creador) throw new ErrorDeApp("No existe el creador.", 404);
  await exigirAccesoAlCreador(db, actor, creador);
  return creador;
}

export async function editarCreador(actor: ActorDeMedia, id: string, entrada: CambiosDeCreador, db: Db = dbDeLaApp) {
  return normalizando(() => enTransaccion(db, async (tx) => {
    // Con bloqueo: el programa del que sale se compara con el que tiene ahora, y los links fijos se mudan una sola vez.
    const actual = await creadorEnAlcance(tx, actor, id, { conBloqueo: true });
    const datos = esquemaCreador.parse({ ...entrada, slug: entrada.slug ?? actual.slug, cuentas: entrada.cuentas ?? actual.cuentas });
    if (sanearUtm(datos.nombre) !== sanearUtm(actual.nombre)) await exigirNombreLibre(tx, datos.nombre, id);
    if (datos.programId) await exigirProgramaEnAlcance(tx, actor, datos.programId, MENSAJE_FUERA_DE_ALCANCE);
    else await exigirAccesoAlCreador(tx, actor, { programId: null });

    const editado = await catalogoDeCreadores(tx).editar(actor.id, id, datos);
    if ((actual.programId ?? null) === (datos.programId ?? null)) return editado;

    const permanentes = await tx
      .select({ id: piezas.id, codigo: piezas.codigo, tipoId: piezas.tipoId, redes: redesDeLaPieza })
      .from(piezas)
      .where(and(eq(piezas.creadorId, id), eq(piezas.permanente, true), vigente(piezas)))
      .orderBy(asc(piezas.id))
      .for("no key update", { of: piezas });
    for (const vieja of permanentes) {
      await editarConRastro(
        { db: tx, tabla: piezas, nombreTabla: "piezas", actorId: actor.id, etiqueta: `pieza ${vieja.codigo}` },
        vieja.id,
        { anuladoEn: new Date(), anuladoPor: actor.id, motivoAnulacion: MOTIVO_CAMBIO_DE_PROGRAMA },
      );
      // Sin programa nuevo no hay link: el creador queda con su pipeline y sin permanente.
      if (datos.programId) {
        await crearLinkFijoDeCreador(
          actor,
          { creadorId: id, tipoId: vieja.tipoId, red: vieja.redes[0]?.red ?? null },
          tx,
        );
      }
    }
    return editado;
  }));
}

/** Desactivado sale de Hoy, de la parrilla y de los formularios. Sus piezas y sus links publicados siguen contando. */
export async function activarCreador(actor: ActorDeMedia, id: string, activo: boolean, db: Db = dbDeLaApp): Promise<void> {
  const creador = await creadorEnAlcance(db, actor, id);
  const catalogo = catalogoDeCreadores(db);
  await (validar(z.boolean(), activo) ? catalogo.reactivar(actor.id, creador.id) : catalogo.desactivar(actor.id, creador.id));
}

/** Quién de media lleva al creador; nulo, nadie. */
export async function asignarEncargado(actor: ActorDeMedia, creadorId: string, encargadoId: string | null, db: Db = dbDeLaApp): Promise<void> {
  const ids = validar(z.object({ creadorId: z.string().uuid(), encargadoId: z.string().uuid().nullable() }), { creadorId, encargadoId });
  await enTransaccion(db, async (tx) => {
    const creador = await creadorActivo(tx, actor, ids.creadorId);
    if (ids.encargadoId) await tomarPersonaActiva(tx, ids.encargadoId, trabajaContenido, "Esa persona ya no está activa en media. Elige otra.");
    await editarConRastro(
      { db: tx, tabla: creadores, nombreTabla: "creadores", actorId: actor.id, etiqueta: creador.nombre },
      creador.id,
      { encargadoId: ids.encargadoId },
    );
  });
}
