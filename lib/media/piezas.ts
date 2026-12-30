import { randomInt } from "node:crypto";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { programasDelAlcance } from "@/lib/auth/alcance";
import { esAccesoTotal, tieneAlcanceConfigurable, trabajaContenido, type Rol } from "@/lib/auth/roles";
import { linksDePieza, type LinkDeRed } from "@/lib/atribucion/link-de-pieza";
import { exigirProgramaEnAlcance } from "@/lib/catalogo/acceso-programa";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import { db as dbDeLaApp } from "@/lib/db";
import { esquemaUrlHttps } from "@/lib/enlaces/guardados";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { esViolacionUnica } from "@/lib/db/errores";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { creadores, piezas, tiposPieza } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { hoyEnBogota } from "@/lib/format";
import { REDES_DE_CONTENIDO, type RedDeContenido } from "./redes";
import { COLUMNAS_DE_PIEZA, esquemaRedes, guardarRedes } from "./redes-de-pieza";

/**
 * La pieza de contenido (tickets 316 y 333, ADR 0110 y 0164): sus datos y anular. El estado no se escribe:
 * sale de los hechos (`estado-de-pieza.ts`); el guion vive en `guion-de-pieza.ts` y «Ya publiqué» en `publicacion-de-pieza.ts`.
 *
 * Toda escritura pasa por `crearConRastro` / `editarConRastro` (ADR 0042). El programa NUNCA
 * llega del input: sale del creador, y una pieza no cambia de programa (ADR 0043).
 */

export interface ActorDeMedia {
  id: string;
  /** El rol de VISTA (ADR 0028), no `session.user.rol` crudo. */
  rol: Rol;
}

/** Alfabeto sin vocales ni 0/1/l/o: el codigo no puede formar palabras ni confundirse al leerlo. */
const ALFABETO_CODIGO = "23456789bcdfghjkmnpqrstvwxyz";
const LARGO_CODIGO = 8;

/** El codigo opaco de una pieza (ADR 0108): corto, aleatorio, sin datos personales. */
export function generarCodigoDePieza(): string {
  let codigo = "";
  for (let i = 0; i < LARGO_CODIGO; i++) codigo += ALFABETO_CODIGO[randomInt(ALFABETO_CODIGO.length)];
  return codigo;
}

const fechaIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe ser AAAA-MM-DD.");
export const nombreDeLaPieza = z.string().trim().min(1, "La pieza necesita un nombre.").max(80, "Máximo 80 caracteres.");
const ctaDeLaPieza = z.string().trim().max(200, "Máximo 200 caracteres.");
/** Un enlace que puede faltar: vacío es nulo. */
export const enlaceOpcional = z.string().trim().nullable().transform((v) => v || null).pipe(esquemaUrlHttps().nullable());
/** Un momento del crudo, en segundos; el tope (99:59:59) evita desbordar la columna. */
export const segundoDelCrudo = z.number().int("Los minutos del crudo se guardan en segundos enteros.").min(0, "Los minutos del crudo no pueden ser negativos.").max(359_999, "Los minutos del crudo son demasiado grandes.").nullable();

/** Un solo esquema para el alta; la edicion reusa los mismos campos editables. */
export const esquemaPieza = z
  .object({
    nombre: nombreDeLaPieza,
    creadorId: z.string().uuid(),
    tipoId: z.string().uuid(),
    redes: esquemaRedes,
    cta: ctaDeLaPieza.nullish(),
    fechaPublicacion: fechaIso.nullish(),
    permanente: z.boolean().refine((valor) => !valor, "Los links fijos se agregan desde Ajustes.").default(false),
  });
export type EntradaPieza = z.input<typeof esquemaPieza>;

/**
 * Lo que una edicion puede tocar: nunca el creador ni el programa (la pieza no se muda). Llega completa: cada campo es
 * obligatorio (o nulo) para que omitir uno no lo borre en silencio. La fecha es la excepción: solo llega si la persona la
 * cambió, porque la parrilla también la mueve y guardar otro campo no puede deshacer ese movimiento.
 */
export const esquemaEdicionPieza = z
  .object({
    nombre: nombreDeLaPieza,
    tipoId: z.string().uuid(),
    redes: esquemaRedes,
    cta: ctaDeLaPieza.nullable(),
    copy: z.string().trim().max(5000, "Máximo 5000 caracteres.").nullable(),
    fechaPublicacion: fechaIso.nullable().optional(),
    crudoUrl: enlaceOpcional,
    crudoDesdeSeg: segundoDelCrudo,
    crudoHastaSeg: segundoDelCrudo,
    permanente: z.boolean().refine((valor) => !valor, "Los links fijos se editan desde Ajustes.").default(false),
  });
export type EdicionPieza = z.input<typeof esquemaEdicionPieza>;

const esquemaLinkFijo = z.object({
  creadorId: z.string().uuid(),
  tipoId: z.string().uuid(),
  red: z.enum(REDES_DE_CONTENIDO).nullable(),
});
export type EntradaLinkFijo = z.input<typeof esquemaLinkFijo>;

/** ZodError -> 400, igual que el resto de los modulos (`lib/errors-zod.ts`). */
export function validar<T>(esquema: z.ZodType<T>, entrada: unknown): T {
  const r = esquema.safeParse(entrada);
  if (!r.success) throw new ErrorDeApp(r.error.issues[0]?.message ?? "Datos inválidos.", 400);
  return r.data;
}

/**
 * Quien puede tocar el contenido de un creador. Pasa `trabajaContenido`; si el creador tiene
 * programa, ese programa tiene que estar en el alcance; si NO tiene, solo lo ve quien no
 * tiene alcance limitado (ADR 0107 punto 3, ADR 0110 punto 2).
 */
export async function exigirAccesoAlCreador(
  db: Db,
  actor: ActorDeMedia,
  creador: { programId: string | null },
): Promise<void> {
  if (!trabajaContenido(actor.rol)) throw new ErrorDeApp("No tienes permiso para gestionar contenido.", 403);
  const mensaje = "No puedes gestionar contenido de un programa fuera de tu alcance.";
  if (creador.programId) return exigirProgramaEnAlcance(db, actor, creador.programId, mensaje);
  if ((await programasQueLimitan(actor, db)) !== null) {
    throw new ErrorDeApp("Un creador sin programa lo ve solo quien no tiene el alcance limitado.", 403);
  }
}

export async function leerCreador(db: Db, id: string) {
  const [creador] = await db.select().from(creadores).where(eq(creadores.id, id));
  if (!creador) throw new ErrorDeApp("No existe el creador.", 404);
  return creador;
}

async function leerPieza(db: Db, id: string, conBloqueo: boolean) {
  // Incluye las anuladas: las acciones deciden que hacer con ellas (422, o no-op idempotente).
  const consulta = db.select().from(piezas).where(and(eq(piezas.id, id), incluyendoAnulados(piezas)));
  const [pieza] = await (conBloqueo ? consulta.for("no key update") : consulta);
  if (!pieza) throw new ErrorDeApp("No existe la pieza.", 404);
  return pieza;
}

/**
 * Qué piezas puede ver y tocar: las de los creadores que ve. Manda el programa que el creador tiene hoy, no aquel en que nació
 * la pieza (ADR 0110). Quien no trabaja contenido recibe un 403.
 */
export async function deSusCreadores(db: Db, actor: ActorDeMedia): Promise<(pieza: { creadorId: string }) => boolean> {
  const visibles = new Set((await creadoresVisibles(actor, db)).map((creador) => creador.id));
  return (pieza) => visibles.has(pieza.creadorId);
}

/** Con bloqueo, solo dentro de una transacción: se decide con lo que hay ahora, no con lo que había mientras otra persona la cambiaba. */
type ComoLeer = { conBloqueo?: boolean };

async function piezaAccesible(db: Db, actor: ActorDeMedia, id: string, { conBloqueo = false }: ComoLeer = {}) {
  const pieza = await leerPieza(db, id, conBloqueo);
  if (!(await deSusCreadores(db, actor))(pieza)) throw new ErrorDeApp("No puedes gestionar piezas de un creador fuera de tu alcance.", 403);
  return pieza;
}

/** La pieza que se puede escribir a mano: viva y con fecha propia (el link fijo se gestiona desde Ajustes). */
export async function piezaEditable(db: Db, actor: ActorDeMedia, id: string, como?: ComoLeer) {
  const pieza = await piezaAccesible(db, actor, id, como);
  if (pieza.anuladoEn) throw new ErrorDeApp("La pieza está anulada y no se edita.", 422);
  if (pieza.permanente) throw new ErrorDeApp("Un link fijo se gestiona desde Ajustes.", 422);
  return pieza;
}

function etiquetaDePieza(nombre: string, creadorSlug: string, redes: readonly string[]): string {
  return `${nombre} · ${creadorSlug} · ${redes.join(", ") || "sin red"}`;
}

/** El CHECK de `piezas` sobre los minutos del crudo, dicho antes de llegar a la base. */
export function exigirTramoValido(desde: number | null, hasta: number | null): void {
  if (hasta !== null && desde === null) throw new ErrorDeApp("Para poner hasta dónde va, di primero desde dónde empieza.", 400);
  if (hasta !== null && desde !== null && hasta <= desde) throw new ErrorDeApp("El final del crudo tiene que ser después del inicio.", 400);
}

export async function creadorActivo(db: Db, actor: ActorDeMedia, creadorId: string) {
  const creador = await leerCreador(db, creadorId);
  if (!creador.activo) throw new ErrorDeApp("El creador está desactivado.", 422);
  await exigirAccesoAlCreador(db, actor, creador);
  return creador;
}

async function exigirTipoActivo(db: Db, tipoId: string): Promise<void> {
  const tipo = (await tiposDePieza(db)).find(({ id }) => id === tipoId);
  if (!tipo) throw new ErrorDeApp("No existe el tipo de pieza.", 404);
  if (!tipo.activo) throw new ErrorDeApp("El tipo de pieza está desactivado.", 422);
}

async function creadorYTipoActivos(db: Db, actor: ActorDeMedia, creadorId: string, tipoId: string) {
  const creador = await creadorActivo(db, actor, creadorId);
  await exigirTipoActivo(db, tipoId);
  return creador;
}

type DatosDePieza = {
  nombre: string;
  tipoId: string;
  cta: string | null;
  fechaPublicacion: string | null;
  /** Una pieza que sale de una grabación nace con su guion y su parte del crudo. */
  deLaGrabacion?: { guionId: string; crudoUrl: string; crudoDesdeSeg: number | null; crudoHastaSeg: number | null };
  /** Un link fijo es de una red o de ninguna; las demás salen en una o varias (ADR 0166). */
} & ({ permanente: true; red: RedDeContenido | null } | { permanente: false; redes: readonly RedDeContenido[] });

/** Escribe la pieza; el creador y el tipo ya vienen comprobados por quien llama. */
export async function crearPiezaConRastro(
  db: Db,
  actor: ActorDeMedia,
  creador: Awaited<ReturnType<typeof leerCreador>>,
  datos: DatosDePieza,
): Promise<string> {
  const etiqueta = etiquetaDePieza(datos.nombre, creador.slug, datos.permanente ? (datos.red ? [datos.red] : []) : datos.redes);

  // El codigo es aleatorio: una colision (rarisima) se reintenta; el indice unico decide.
  for (let intento = 0; intento < 5; intento++) {
    try {
      return await enTransaccion(db, async (tx) => {
        const id = await crearConRastro(
          { db: tx, tabla: piezas, nombreTabla: "piezas", actorId: actor.id, etiqueta },
          {
            programId: creador.programId,
            creadorId: creador.id,
            nombre: datos.nombre,
            tipoId: datos.tipoId,
            red: datos.permanente ? datos.red : null,
            cta: datos.cta || null,
            fechaPublicacion: datos.fechaPublicacion,
            permanente: datos.permanente,
            codigo: generarCodigoDePieza(),
            ...datos.deLaGrabacion,
            creadaPor: actor.id,
          },
        );
        if (!datos.permanente) await guardarRedes(tx, { actorId: actor.id, piezaId: id, etiqueta }, datos.redes);
        return id;
      });
    } catch (error) {
      if (!esViolacionUnica(error)) throw error;
      const [existe] = datos.permanente
        ? await db
            .select({ id: piezas.id })
            .from(piezas)
            .where(and(
              eq(piezas.creadorId, creador.id),
              datos.red === null ? isNull(piezas.red) : eq(piezas.red, datos.red),
              eq(piezas.permanente, true),
              vigente(piezas),
            ))
        : [];
      if (datos.permanente && existe) {
        throw new ErrorDeApp("Ese creador ya tiene ese link fijo.", 409);
      }
      // Si no fue la permanente, fue el codigo: reintenta con otro.
    }
  }
  throw new ErrorDeApp("No se pudo generar un código único para la pieza.", 500);
}

/** Crea una pieza normal, con fecha o sin ella (se agenda después); los links fijos tienen su propia puerta. */
export async function crearPieza(actor: ActorDeMedia, entrada: EntradaPieza, db: Db = dbDeLaApp): Promise<string> {
  const datos = validar(esquemaPieza, entrada);
  const creador = await creadorYTipoActivos(db, actor, datos.creadorId, datos.tipoId);
  return crearPiezaConRastro(db, actor, creador, {
    ...datos,
    cta: datos.cta || null,
    fechaPublicacion: datos.fechaPublicacion ?? null,
    permanente: false,
  });
}

/** Crea el link fijo de un creador, por red o sin red, con el mismo codigo y rastro de toda pieza. */
export async function crearLinkFijoDeCreador(
  actor: ActorDeMedia,
  entrada: EntradaLinkFijo,
  db: Db = dbDeLaApp,
): Promise<string> {
  const datos = validar(esquemaLinkFijo, entrada);
  const creador = await creadorYTipoActivos(db, actor, datos.creadorId, datos.tipoId);
  const nombre = `Link fijo de ${creador.nombre} · ${datos.red ?? "sin red"}`;
  return crearPiezaConRastro(db, actor, creador, {
    nombre,
    tipoId: datos.tipoId,
    red: datos.red,
    cta: null,
    fechaPublicacion: null,
    permanente: true,
  });
}

/** Edita los campos de una pieza viva. Una pieza anulada no se edita. */
export async function editarPieza(actor: ActorDeMedia, id: string, entrada: EdicionPieza, db: Db = dbDeLaApp): Promise<boolean> {
  const { fechaPublicacion, ...datos } = validar(esquemaEdicionPieza, entrada);
  return enTransaccion(db, async (tx) => {
    const pieza = await piezaEditable(tx, actor, id, { conBloqueo: true });
    // La que ya tenía un tipo desactivado lo conserva; lo que no se puede es pasarla a uno.
    if (datos.tipoId !== pieza.tipoId) await exigirTipoActivo(tx, datos.tipoId);
    const claseDe = new Map((await tiposDePieza(tx)).map((tipo) => [tipo.id, tipo.clase]));
    const cambiaDeClase = claseDe.get(datos.tipoId) !== claseDe.get(pieza.tipoId);
    // Los CHECK de `piezas` sobre el crudo, dichos antes de llegar a la base. Quitar la carpeta se lleva sus minutos.
    const quitaElCrudo = pieza.crudoUrl !== null && datos.crudoUrl === null;
    if (quitaElCrudo && pieza.enviadaEn) throw new ErrorDeApp("La pieza ya se envió a un editor: puedes cambiar la carpeta del crudo, no quitarla.", 422);
    const desde = quitaElCrudo ? null : datos.crudoDesdeSeg;
    const hasta = quitaElCrudo ? null : datos.crudoHastaSeg;
    if (datos.crudoUrl === null && (desde !== null || hasta !== null)) throw new ErrorDeApp("Sin la carpeta del crudo no hay minutos: pega primero su enlace.", 400);
    exigirTramoValido(desde, hasta);
    const cambiaDeDia = fechaPublicacion !== undefined && fechaPublicacion !== pieza.fechaPublicacion;
    if (cambiaDeDia && pieza.publicadaEn && (!fechaPublicacion || fechaPublicacion > hoyEnBogota())) {
      throw new ErrorDeApp("Esta pieza ya se publicó: su día no puede quedar vacío ni en el futuro.", 422);
    }
    const [creador] = await tx.select({ slug: creadores.slug }).from(creadores).where(eq(creadores.id, pieza.creadorId));
    const etiqueta = etiquetaDePieza(datos.nombre, creador?.slug ?? "?", datos.redes);
    const cambioDeRedes = await guardarRedes(tx, { actorId: actor.id, piezaId: id, etiqueta }, datos.redes);
    const cambioDeDatos = await editarConRastro(
      { db: tx, tabla: piezas, nombreTabla: "piezas", actorId: actor.id, etiqueta },
      id,
      {
        nombre: datos.nombre,
        tipoId: datos.tipoId,
        cta: datos.cta || null,
        copy: datos.copy || null,
        // El espacio es de un día y de una clase de contenido: si cambia cualquiera de los dos, deja de ser el suyo. Una publicada que
        // solo corrige su tipo lo conserva: es donde salió.
        ...(cambiaDeDia ? { fechaPublicacion } : {}),
        ...(cambiaDeDia || (cambiaDeClase && !pieza.publicadaEn) ? { espacioId: null } : {}),
        crudoUrl: datos.crudoUrl,
        crudoDesdeSeg: desde,
        crudoHastaSeg: hasta,
        permanente: false,
      },
    );
    return cambioDeRedes || cambioDeDatos;
  });
}

/**
 * Anula una pieza creada por error: quedan quien y por que, nunca se borra (ADR 0026). Una pieza
 * anulada deja de emparejar (318) pero sus leads ya atribuidos no se pierden.
 */
export async function anularPieza(
  actor: ActorDeMedia,
  id: string,
  motivo: string,
  db: Db = dbDeLaApp,
): Promise<boolean> {
  const razon = validar(z.string().trim().min(1, "Cuéntanos por qué se anula.").max(300), motivo);
  return enTransaccion(db, async (tx) => {
    const pieza = await piezaAccesible(tx, actor, id, { conBloqueo: true });
    if (pieza.anuladoEn) return false;
    return editarConRastro(
      { db: tx, tabla: piezas, nombreTabla: "piezas", actorId: actor.id, etiqueta: `pieza ${pieza.codigo}` },
      id,
      { anuladoEn: new Date(), anuladoPor: actor.id, motivoAnulacion: razon },
    );
  });
}

/** Las piezas vivas de un creador al que el actor accede, la mas reciente primero. */
export async function piezasDelCreador(actor: ActorDeMedia, creadorId: string, db: Db = dbDeLaApp) {
  const creador = await leerCreador(db, creadorId);
  await exigirAccesoAlCreador(db, actor, creador);
  const filas = await db
    .select(COLUMNAS_DE_PIEZA)
    .from(piezas)
    .where(and(eq(piezas.creadorId, creadorId), vigente(piezas)));
  return filas.sort((a, b) => (b.fechaPublicacion ?? hoyEnBogota()).localeCompare(a.fechaPublicacion ?? hoyEnBogota()));
}

/** Los links para copiar de una pieza, uno por red, con el acceso verificado. Sin programa: 422 con el porque. */
export async function linksDeLaPieza(actor: ActorDeMedia, id: string, db: Db = dbDeLaApp): Promise<LinkDeRed[]> {
  await piezaAccesible(db, actor, id);
  return linksDePieza(db, id);
}

/** Los programas a los que está limitado, o null si ve todo, también lo que no tiene programa (ADR 0107 punto 3). */
export async function programasQueLimitan(actor: ActorDeMedia, db: Db = dbDeLaApp): Promise<ReadonlySet<string> | null> {
  if (esAccesoTotal(actor.rol) || !tieneAlcanceConfigurable(actor.rol)) return null;
  const alcance = await programasDelAlcance(actor.id, db);
  return alcance.size > 0 ? alcance : null;
}

/** Los creadores que el actor ve: sin alcance limitado todos; con filas, solo los de esos programas. */
export async function creadoresVisibles(actor: ActorDeMedia, db: Db = dbDeLaApp) {
  if (!trabajaContenido(actor.rol)) throw new ErrorDeApp("No tienes permiso para gestionar contenido.", 403);
  const todos = await unaVezPorSolicitud(db, claveDe("creadoresDeMedia"), async () =>
    db.select().from(creadores).orderBy(asc(creadores.nombre)));
  const alcance = await programasQueLimitan(actor, db);
  if (alcance === null) return todos;
  return todos.filter((c) => c.programId !== null && alcance.has(c.programId));
}

/**
 * Qué se ve con el filtro `?creador=`: ese creador, o todos si no viene o no lo ve. Uno desactivado también se puede pedir, porque
 * sus videos y grabaciones salen en «Todos».
 */
export function filtroDeCreador(visibles: readonly { id: string; nombre: string; activo: boolean }[], pedido: string | null | undefined) {
  const creadorId = visibles.find(({ id }) => id === pedido)?.id ?? null;
  const opciones = (cuales: typeof visibles) => cuales.map(({ id, nombre }) => ({ id, nombre }));
  return {
    creadorId,
    ids: creadorId ? [creadorId] : visibles.map(({ id }) => id),
    /** A quién se le puede crear algo nuevo. */
    activos: opciones(visibles.filter(({ activo }) => activo)),
    /** Los del filtro: los activos y el pedido. */
    enFiltro: opciones(visibles.filter(({ id, activo }) => activo || id === creadorId)),
  };
}

/** El catálogo de tipos de pieza, activos o no: una pieza vieja conserva el suyo. */
export async function tiposDePieza(db: Db = dbDeLaApp) {
  return unaVezPorSolicitud(db, claveDe("tiposDePieza"), async () =>
    db.select({ id: tiposPieza.id, nombre: tiposPieza.nombre, parteUtm: tiposPieza.parteUtm, clase: tiposPieza.clase, activo: tiposPieza.activo }).from(tiposPieza).orderBy(asc(tiposPieza.nombre)));
}

/** Links fijos vivos de los creadores visibles para el actor. */
export async function linksFijosVisibles(
  actor: ActorDeMedia,
  db: Db = dbDeLaApp,
  creadoresYaLeidos?: Awaited<ReturnType<typeof creadoresVisibles>>,
) {
  const visibles = creadoresYaLeidos ?? await creadoresVisibles(actor, db);
  if (visibles.length === 0) return [];
  return db
    .select(COLUMNAS_DE_PIEZA)
    .from(piezas)
    .where(and(
      inArray(piezas.creadorId, visibles.map((c) => c.id)),
      eq(piezas.permanente, true),
      vigente(piezas),
    ));
}

/** ¿Ve este actor a los creadores sin programa? Solo quien no tiene el alcance limitado (ADR 0107 punto 3). */
export async function veCreadoresSinPrograma(actor: ActorDeMedia, db: Db = dbDeLaApp): Promise<boolean> {
  return (await programasQueLimitan(actor, db)) === null;
}
