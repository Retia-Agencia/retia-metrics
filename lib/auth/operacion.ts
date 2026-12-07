import type { Db } from "@/lib/db/tipos";
import { esDuenoPosible } from "@/lib/deals/duenos";
import { abreOperacion, puedeVerOperacion, type Rol } from "./roles";

/**
 * **¿Esta persona opera ESTE programa?** (ADR 0149). La lectura de base que acompaña a
 * `abreOperacion`: la pregunta de sesión dice si abre la operación; esta, si la abre en un
 * programa concreto.
 *
 * - Quien abre la operación por su rol (`puedeVerOperacion`: gerente, closer y developer) opera
 *   todo programa que ve: su alcance ya lo decidió `programasVisibles` (membresía del closer,
 *   alcance del gerente) y no se lee nada más. Así gerente, closer y developer no pagan consultas
 *   nuevas.
 * - Quien entra SOLO por «Opera como closer» (customer success o paid trafficker con la
 *   capacidad) necesita trabajar leads en el programa: `esDuenoPosible`, la única lectura de
 *   `trabajaLeadsEnPrograma` (ADR 0148 punto 2), que para quien no administra exige membresía
 *   activa (ADR 0148 punto 5). Sin esto, un paid trafficker con la capacidad y sin membresía
 *   abriría el Inbox y los Leads de todo programa de su alcance de pauta.
 */
export async function operaEnPrograma(
  db: Db,
  actor: { userId: string; rol: Rol | null; operaComoCloser: boolean },
  programId: string,
): Promise<boolean> {
  if (!abreOperacion(actor)) return false;
  if (puedeVerOperacion(actor.rol)) return true;
  return esDuenoPosible(db, programId, actor.userId);
}
