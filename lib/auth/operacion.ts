import type { Db } from "@/lib/db/tipos";
import { esDuenoPosible } from "@/lib/deals/duenos";
import { programaEnAlcance, programaVisiblePorSlug, programasVisibles, type ProgramaVisible } from "./alcance";
import { abreFichaDeLead, leeOperacion, puedeVerOperacion, soloConsultaLoComercial, type Rol } from "./roles";

/** Quien opera: el id, el ROL DE VISTA y su «Opera como closer», siempre desde la sesión. */
export interface ActorDeOperacion {
  userId: string;
  rol: Rol | null;
  operaComoCloser: boolean;
}

/** Quien opera o consulta todo programa que ve, sin preguntar por su membresía. */
const abreTodoSuAlcance = (rol: Rol | null) => puedeVerOperacion(rol) || soloConsultaLoComercial(rol);

/**
 * **¿Esta persona opera ESTE programa?** (ADR 0149). La lectura de base que acompaña a
 * `leeOperacion`: la pregunta de sesión dice si lee la operación; esta, en qué programa. Quién
 * entra y quién escribe lo deciden la guarda y `abreOperacion`, no este módulo. No mira el alcance
 * de la sesión: eso lo suma `programaOperativo`.
 *
 * - Quien abre la operación por su rol (`puedeVerOperacion`: gerente, closer y developer) opera
 *   todo programa que ve: su alcance ya lo decidió `programasVisibles` (membresía del closer,
 *   alcance del gerente) y no se lee nada más. Así gerente, closer y developer no pagan consultas
 *   nuevas. Quien solo consulta lo comercial (ADR 0167), igual.
 * - Quien entra SOLO por «Opera como closer» (customer success o paid trafficker con la
 *   capacidad) necesita trabajar leads en el programa: `esDuenoPosible`, la única lectura de
 *   `trabajaLeadsEnPrograma` (ADR 0148 punto 2), que para quien no administra exige membresía
 *   activa (ADR 0148 punto 5).
 */
export async function operaEnPrograma(db: Db, actor: ActorDeOperacion, programId: string): Promise<boolean> {
  if (!leeOperacion(actor)) return false;
  if (abreTodoSuAlcance(actor.rol)) return true;
  return esDuenoPosible(db, programId, actor.userId);
}

/**
 * **EL resolvedor del programa operativo** (ADR 0149): el programa está en el alcance de la sesión
 * (`programaEnAlcance`) Y la persona lo opera (`operaEnPrograma`). Toda acción, CSV y herramienta o
 * acción MCP de trabajar leads decide su programa aquí; una operación por id deriva el `programId`
 * de su fila y pregunta lo mismo. Sin esto, un paid trafficker con la capacidad leería los leads de
 * todo programa de su alcance de pauta, y seguiría moviendo sus deals después de perder la
 * membresía. Para gerente, closer y developer es exactamente `programaEnAlcance`: cero consultas
 * nuevas (topes de `tests/consultas-por-pagina.test.ts`).
 */
export async function programaOperativo(db: Db, actor: ActorDeOperacion, programId: string): Promise<boolean> {
  if (!leeOperacion(actor)) return false;
  if (!(await programaEnAlcance(actor.userId, actor.rol, programId, db))) return false;
  return operaEnPrograma(db, actor, programId);
}

/** `programaOperativo` por slug: el programa, o `null` (que la ruta traduce a 404, ADR 0048). */
export async function programaOperativoPorSlug(
  db: Db,
  actor: ActorDeOperacion,
  slug: string,
): Promise<ProgramaVisible | null> {
  if (!leeOperacion(actor)) return null;
  const programa = await programaVisiblePorSlug(actor.userId, actor.rol, slug, db);
  if (!programa || !(await operaEnPrograma(db, actor, programa.id))) return null;
  return programa;
}

/** Los programas visibles que la persona opera, para lo que recorre todos (el buscador del MCP). */
export async function programasOperativos(db: Db, actor: ActorDeOperacion): Promise<ProgramaVisible[]> {
  if (!leeOperacion(actor)) return [];
  return operativosEntre(db, actor, await programasVisibles(actor.userId, actor.rol, db));
}

/**
 * De una lista de programas que ya se leyó (los visibles de la sesión), los que la persona opera.
 * Para quien ya tiene la lista (el menú, la redirección de `/recursos`): gerente, closer y developer
 * la reciben tal cual sin consultar nada; quien opera solo por la capacidad pregunta su membresía.
 */
export async function operativosEntre<P extends { id: string }>(db: Db, actor: ActorDeOperacion, visibles: readonly P[]): Promise<P[]> {
  if (!leeOperacion(actor)) return [];
  if (abreTodoSuAlcance(actor.rol)) return [...visibles];
  const opera = await Promise.all(visibles.map((p) => operaEnPrograma(db, actor, p.id)));
  return visibles.filter((_, i) => opera[i]);
}

/**
 * El programa de la ficha del lead (ADR 0149): quien abre la operación lo pide operativo, como todo
 * lo de trabajar leads; quien entra solo por su rol a la vista básica (el customer success sin la
 * capacidad, desde Students) conserva su alcance de siempre, que para él es su membresía.
 */
export async function programaDeFichaDeLead(db: Db, actor: ActorDeOperacion, programId: string): Promise<boolean> {
  if (leeOperacion(actor)) return programaOperativo(db, actor, programId);
  return abreFichaDeLead(actor) && programaEnAlcance(actor.userId, actor.rol, programId, db);
}
