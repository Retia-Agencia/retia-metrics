import { and, asc, eq, type SQL } from "drizzle-orm";
import { db as dbDeLaApp } from "@/lib/db";
import { cohorts, deals, leadContactos, miembrosPrograma, programs, sources, usuariosProgramasAlcance } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { esAccesoTotal, esAdministrador, soloAbreSuPantalla, tieneAlcanceConfigurable, type Rol } from "./roles";
import { programasActivos } from "@/lib/queries/programas";
import { incluyendoAnulados } from "@/lib/queries/vigente";

/**
 * "¿Qué programas ve esta sesión?" — LA respuesta, en un solo módulo (ADR 0048
 * punto 1, ticket 094, y la regla dura de AGENTS.md: si dos lugares responden la
 * misma pregunta, la respuesta vive en un módulo y los dos la importan).
 *
 * La regla: un closer ve SOLO los programas donde tiene una membresía ACTIVA en
 * `miembros_programa`; quien administra (`esAdministrador`: gerente o developer,
 * ADR 0025) ve todos los programas activos. El developer entra por la rama de
 * administrador, no por la de membresía, donde no tiene ninguna y vería cero
 * (ADR 0025 punto 5: no se le restringe nada).
 *
 * `esAdministrador`, NO `rol === "gerente"`: el literal escrito a mano deja al
 * developer afuera, que es justo el bug que este repo ya arregló en
 * `exigirAccesoAlPrograma` y en `buscarPersonas`. El rol que llega aquí es el ROL DE
 * VISTA (`rolDeVista`, ADR 0028), no `session.user.rol` crudo: un developer en vista
 * `closer` ve solo sus membresías, igual que un closer real; estrechar nunca
 * ensancha.
 *
 * El programa es una FRONTERA, no un filtro (AGENTS.md): una ruta o consulta que
 * cruza a un programa fuera del alcance no se desaconseja, se hace imposible. Por
 * eso toda lectura con programa importa este módulo en vez de repetir el join a
 * `miembros_programa` —cada copia es una frontera que alguien puede olvidar cerrar—.
 *
 * La base entra por inyección (por defecto la de la app) para correr los tests sobre
 * PGlite sin red, igual que el resto de `lib/queries/`.
 */

/** Un programa dentro del alcance de la sesión: id, slug y nombre. */
export interface ProgramaVisible {
  id: string;
  slug: string;
  nombre: string;
}

export interface ProgramaDeLaFicha extends ProgramaVisible {
  activo: boolean;
}

/**
 * Filas explícitas de alcance del usuario. Un Set vacío significa sin límite.
 * Una vez por solicitud (`lib/db/por-solicitud.ts`): los programas visibles, los inactivos y las guardas la piden en el
 * mismo render (medido el 8-dic: tres o cuatro veces por página para un gerente). El Set es compartido: no se muta.
 */
export function programasDelAlcance(
  userId: string,
  db: Db = dbDeLaApp,
): Promise<ReadonlySet<string>> {
  return unaVezPorSolicitud(db, claveDe("programasDelAlcance", userId), async () => {
    const filas = await db
      .select({ programId: usuariosProgramasAlcance.programId })
      .from(usuariosProgramasAlcance)
      .where(eq(usuariosProgramasAlcance.userId, userId));
    return new Set(filas.map((fila) => fila.programId));
  });
}

/**
 * Los programas ACTIVOS que ve esta sesión, ordenados por nombre.
 *
 * - Administrador (gerente o developer) y paid trafficker (`manejaPauta`): todos los activos.
 * - Closer y customer success: solo aquellos donde tiene una membresía activa.
 * - Quien solo abre su pantalla (el editor, audiovisual): ninguno, aunque conserve membresías de un rol anterior.
 *
 * Es la fuente única del selector de programa (ticket 097), de la guarda de toda
 * ruta con programa y de las consultas de lectura que se limitan al alcance.
 */
export function programasVisibles(
  userId: string,
  rol: Rol | null,
  db: Db = dbDeLaApp,
): Promise<ProgramaVisible[]> {
  return unaVezPorSolicitud(db, claveDe("programasVisibles", userId, rol ?? null), async () =>
    congelar(await leerProgramasVisibles(userId, rol, db)));
}

async function leerProgramasVisibles(
  userId: string,
  rol: Rol | null,
  db: Db,
): Promise<ProgramaVisible[]> {
  const columnas = { id: programs.id, slug: programs.slug, nombre: programs.nombre };

  if (soloAbreSuPantalla(rol)) return [];

  // Quien maneja la pauta ve todos también (Alejo, 5-oct, ticket 102; enmienda el ADR 0052
  // punto 2): el paid trafficker no tiene membresías —son del equipo que trabaja leads— y Pauta
  // lleva todos los programas.
  if (esAccesoTotal(rol)) {
    return programasActivos(db);
  }

  if (tieneAlcanceConfigurable(rol)) {
    // Los activos salen de `programasActivos`, la misma lectura del menú: escribirla aquí otra vez la repetía en el render.
    const [alcance, activos] = await Promise.all([programasDelAlcance(userId, db), programasActivos(db)]);
    return alcance.size === 0 ? [...activos] : activos.filter((programa) => alcance.has(programa.id));
  }

  return db
    .select(columnas)
    .from(programs)
    .innerJoin(miembrosPrograma, eq(miembrosPrograma.programId, programs.id))
    .where(
      and(
        eq(programs.activo, true),
        eq(miembrosPrograma.userId, userId),
        eq(miembrosPrograma.activo, true),
      ),
    )
    .orderBy(asc(programs.nombre));
}

/**
 * El arreglo memoizado lo comparten todos los llamadores del request: congelado, mutarlo
 * (`sort`, `push`) lanza en vez de alterar en silencio lo que ven los demas.
 */
function congelar<T extends object>(filas: T[]): T[] {
  for (const fila of filas) Object.freeze(fila);
  return Object.freeze(filas) as T[];
}

/**
 * Los IDs de los programas que ve esta sesión, como `Set` para filtrar en memoria.
 *
 * A esta escala (~2 programas, ADR 0043) traer los ids y decidir en memoria es
 * gratis y se lee correcto, y evita una subconsulta correlacionada dentro de una
 * plantilla `sql` —que en este repo devuelve 0 sin lanzar error (AGENTS.md)—.
 */
export async function idsDeProgramasVisibles(
  userId: string,
  rol: Rol | null,
  db?: Db,
): Promise<Set<string>> {
  const visibles = await programasVisibles(userId, rol, db);
  return new Set(visibles.map((p) => p.id));
}

/**
 * Un programa ACTIVO por su slug, SOLO si está dentro del alcance de la sesión, o
 * `null` en cualquier otro caso: no existe, está inactivo, o existe pero es de otro
 * programa que esta sesión no ve.
 *
 * La ruta traduce el `null` a un 404 con `notFound()`, EXACTAMENTE igual que un slug
 * inexistente (ADR 0048 punto 1): un programa ajeno nunca responde 403, para no
 * filtrar qué slugs existen. Un closer que teclea el slug del otro programa recibe
 * un 404, no una pista de que el programa existe.
 */
export async function programaVisiblePorSlug(
  userId: string,
  rol: Rol | null,
  slug: string,
  db?: Db,
): Promise<ProgramaVisible | null> {
  const visibles = await programasVisibles(userId, rol, db);
  return visibles.find((p) => p.slug === slug) ?? null;
}

/**
 * La ficha admite completar un programa inactivo, pero solo para quien administra.
 * Las demas tabs conservan `programaVisiblePorSlug` y por tanto siguen cerradas.
 */
export async function programaDeLaFichaPorSlug(
  userId: string,
  rol: Rol | null,
  slug: string,
  dbInyectada?: Db,
): Promise<ProgramaDeLaFicha | null> {
  const visible = await programaVisiblePorSlug(userId, rol, slug, dbInyectada);
  return visible ? { ...visible, activo: true } : inactivoQueAdministra(userId, rol, eq(programs.slug, slug), dbInyectada);
}

/** Lo mismo que `programaDeLaFichaPorSlug`, por id: la regla de la ficha para quien ya tiene el `programId` (confirmar del MCP). */
export async function programaDeLaFichaPorId(
  userId: string,
  rol: Rol | null,
  programId: string,
  dbInyectada?: Db,
): Promise<ProgramaDeLaFicha | null> {
  const visible = (await programasVisibles(userId, rol, dbInyectada)).find((p) => p.id === programId);
  if (visible) return { ...visible, activo: true };
  return inactivoQueAdministra(userId, rol, eq(programs.id, programId), dbInyectada);
}

/** El programa inactivo que casa con `donde`, solo para quien administra y lo tiene en su alcance (la mitad inactiva de la ficha). */
async function inactivoQueAdministra(
  userId: string,
  rol: Rol | null,
  donde: SQL,
  dbInyectada?: Db,
): Promise<ProgramaDeLaFicha | null> {
  if (!esAdministrador(rol)) return null;
  const db = dbInyectada ?? dbDeLaApp;
  const [inactivo] = await db
    .select({ id: programs.id, slug: programs.slug, nombre: programs.nombre, activo: programs.activo })
    .from(programs)
    .where(and(donde, eq(programs.activo, false)))
    .limit(1);
  if (!inactivo || esAccesoTotal(rol)) return inactivo ?? null;
  const alcance = await programasDelAlcance(userId, db);
  if (alcance.size > 0 && !alcance.has(inactivo.id)) return null;
  return inactivo;
}

/** Programas inactivos que un administrador puede terminar de configurar. */
export function programasInactivosParaAdministrar(
  userId: string,
  rol: Rol | null,
  db: Db = dbDeLaApp,
): Promise<{ slug: string; nombre: string }[]> {
  return unaVezPorSolicitud(db, claveDe("programasInactivosParaAdministrar", userId, rol ?? null), async () =>
    congelar(await leerInactivos(userId, rol, db)));
}

async function leerInactivos(
  userId: string,
  rol: Rol | null,
  db: Db,
): Promise<{ slug: string; nombre: string }[]> {
  if (!esAdministrador(rol)) return [];
  const filas = await db
    .select({ slug: programs.slug, nombre: programs.nombre })
    .from(programs)
    .where(eq(programs.activo, false))
    .orderBy(asc(programs.nombre));
  if (esAccesoTotal(rol)) return filas;
  const alcance = await programasDelAlcance(userId, db);
  if (alcance.size === 0) return filas;
  const inactivos = await db.select({ id: programs.id, slug: programs.slug, nombre: programs.nombre }).from(programs).where(eq(programs.activo, false));
  return inactivos.filter((programa) => alcance.has(programa.id)).map(({ slug, nombre }) => ({ slug, nombre }));
}

/**
 * `true` si el programa (por su id) está dentro del alcance de la sesión. Para las
 * fichas que se abren por id de otra entidad (una persona, un deal): se resuelve el
 * `programId` de la fila y se comprueba contra el alcance; si queda fuera, la ruta
 * responde 404 igual que un id inexistente (ticket 094).
 */
export async function programaEnAlcance(
  userId: string,
  rol: Rol | null,
  programId: string,
  db?: Db,
): Promise<boolean> {
  const ids = await idsDeProgramasVisibles(userId, rol, db);
  return ids.has(programId);
}

/**
 * Los objetos cuyo programa se pregunta por su id: lo que una acción recibe por id y necesita
 * ubicar en un programa ANTES de decidir el alcance. La unión es cerrada y el mapa exhaustivo:
 * un tipo nuevo no compila sin su lectura.
 *
 * Cada lectura conserva el filtro que tenía donde estaba copiada: el deal se lee con
 * `incluyendoAnulados` (anular corrige la captura y la ficha sigue abriendo, ADR 0026 punto 4) y
 * la membresía sin mirar `activo` (el equipo se arma con el programa inactivo, ADR 0132).
 */
export type TipoDeObjeto = "programa" | "cohorte" | "fuente" | "membresia" | "contacto" | "deal";

const PROGRAMA_DE_OBJETO: Record<TipoDeObjeto, (db: Db, id: string) => Promise<string | undefined>> = {
  programa: async (db, id) =>
    (await db.select({ programId: programs.id }).from(programs).where(eq(programs.id, id)))[0]?.programId,
  cohorte: async (db, id) =>
    (await db.select({ programId: cohorts.programId }).from(cohorts).where(eq(cohorts.id, id)))[0]?.programId,
  fuente: async (db, id) =>
    (await db.select({ programId: sources.programId }).from(sources).where(eq(sources.id, id)))[0]?.programId,
  membresia: async (db, id) =>
    (await db.select({ programId: miembrosPrograma.programId }).from(miembrosPrograma).where(eq(miembrosPrograma.id, id)))[0]?.programId,
  contacto: async (db, id) =>
    (await db.select({ programId: leadContactos.programId }).from(leadContactos).where(eq(leadContactos.id, id)))[0]?.programId,
  deal: async (db, id) =>
    (await db.select({ programId: deals.programId }).from(deals).where(and(eq(deals.id, id), incluyendoAnulados(deals))))[0]?.programId,
};

/**
 * LA pregunta «¿de qué programa es este objeto?»: el `programId` de la fila, o `null` si no existe. Solo ubica:
 * decidir si la sesión lo ve es de `programaEnAlcance`, `programaOperativo` o `exigirAccesoAlPrograma`, y el
 * orden «alcance primero, luego existencia» de cada acción no cambia.
 */
export async function programaDeObjeto(db: Db, tipo: TipoDeObjeto, id: string): Promise<string | null> {
  return (await PROGRAMA_DE_OBJETO[tipo](db, id)) ?? null;
}

/** El id de un programa por su slug (único), o `null`: la mitad por slug de «¿de qué programa es?» para rutas que lo traen en la URL. */
export async function idDeProgramaPorSlug(db: Db, slug: string): Promise<string | null> {
  const [programa] = await db.select({ id: programs.id }).from(programs).where(eq(programs.slug, slug));
  return programa?.id ?? null;
}

/** El programa de la membresía de ESTA persona en ESTE programa (la que el administrador va a tocar), o `null` si no existe, activa o no. */
export async function programaDeMembresiaDeUsuario(db: Db, userId: string, programId: string): Promise<string | null> {
  const [membresia] = await db
    .select({ programId: miembrosPrograma.programId })
    .from(miembrosPrograma)
    .where(and(eq(miembrosPrograma.userId, userId), eq(miembrosPrograma.programId, programId)));
  return membresia?.programId ?? null;
}
