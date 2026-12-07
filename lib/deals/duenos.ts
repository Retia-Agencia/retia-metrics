import { and, eq } from "drizzle-orm";
import { miembrosPrograma, users, usuariosProgramasAlcance } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { trabajaLeadsEnPrograma, type Rol } from "@/lib/auth/roles";

/**
 * **¿Quién puede ser dueño de un deal de ESTE programa?** (ticket 074, ADR 0043). Una sola
 * respuesta para las dos preguntas que la hacen: la lista que ofrece la pantalla para
 * reasignar y la reja de `editarDeal` que la escribe. Si vivieran separadas, la pantalla
 * podría ofrecer a alguien que el servidor rechaza, o peor, el servidor aceptar a alguien
 * que la pantalla nunca ofreció.
 *
 * Un dueño posible es un usuario ACTIVO que **trabaja leads en el programa**
 * (`trabajaLeadsEnPrograma`, ADR 0148): la misma pregunta que crear una persona a mano, así
 * que este módulo es también la lectura de base de esa regla (`esDuenoPosible`).
 *
 * - Un closer (o un paid trafficker con `operaComoCloser`) necesita membresía ACTIVA en el
 *   programa. 🩸 Sin ella, un administrador podía darle el deal a un closer de OTRO programa:
 *   un deal cuyo dueño no ve su programa (ADR 0048), que no le sale en ningún Inbox y que
 *   cruza la frontera del programa sin error.
 * - **El developer es dueño posible en TODO programa, con o sin membresía** (ADR 0025 punto 5).
 * - **El gerente con `operaComoCloser` lo es en todo programa de su alcance** (ADR 0148,
 *   enmienda el 0084 punto 4): alcance vacío = todos; con filas, solo esos (ADR 0094). Ve esos
 *   programas, así que el deal no queda huérfano de su Inbox.
 *
 * El alcance se lee en la MISMA consulta de usuarios (left join a `usuarios_programas_alcance`)
 * y no con `programasDelAlcance` por usuario: la lista se pide en el Inbox y en la ficha del
 * deal, con tope exacto de consultas (`tests/consultas-por-pagina.test.ts`), y una lectura por
 * gerente sería un N+1. Lo que significa el alcance (vacío = sin límite) se decide en
 * `trabajaLeadsEnPrograma`, no aquí.
 *
 * No acota una lectura a una sesión (eso es `lib/auth/alcance.ts`): decide de quién puede
 * ser una fila. Por eso es excepción nombrada en `tests/alcance-de-sesion.test.ts`.
 */
export interface DuenoPosible {
  id: string;
  nombre: string;
}

export async function duenosPosibles(db: Db, programId: string): Promise<DuenoPosible[]> {
  const [miembros, filas] = await Promise.all([
    db
      .select({ id: users.id })
      .from(miembrosPrograma)
      .innerJoin(users, eq(users.id, miembrosPrograma.userId))
      .where(and(eq(miembrosPrograma.programId, programId), eq(miembrosPrograma.activo, true))),
    db
      .select({
        id: users.id,
        nombre: users.nombre,
        email: users.email,
        rol: users.rol,
        operaComoCloser: users.operaComoCloser,
        programaDelAlcance: usuariosProgramasAlcance.programId,
      })
      .from(users)
      .leftJoin(usuariosProgramasAlcance, eq(usuariosProgramasAlcance.userId, users.id))
      .where(eq(users.activo, true)),
  ]);
  const conMembresia = new Set(miembros.map((m) => m.id));
  // Una fila por (usuario, programa del alcance): se agrupa por usuario en memoria.
  const activos = new Map<string, { nombre: string; rol: Rol; operaComoCloser: boolean; alcance: Set<string> }>();
  for (const f of filas) {
    const u = activos.get(f.id) ?? { nombre: f.nombre ?? f.email, rol: f.rol as Rol, operaComoCloser: f.operaComoCloser, alcance: new Set<string>() };
    if (f.programaDelAlcance) u.alcance.add(f.programaDelAlcance);
    activos.set(f.id, u);
  }
  return [...activos]
    .filter(([id, u]) => trabajaLeadsEnPrograma(u, { programId, membresiaActiva: conMembresia.has(id), alcance: u.alcance }))
    .map(([id, u]) => ({ id, nombre: u.nombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** ¿Este usuario trabaja leads en este programa? (ADR 0148): dueño posible, crear personas, reclamar. */
export async function esDuenoPosible(db: Db, programId: string, userId: string): Promise<boolean> {
  return (await duenosPosibles(db, programId)).some((d) => d.id === userId);
}
