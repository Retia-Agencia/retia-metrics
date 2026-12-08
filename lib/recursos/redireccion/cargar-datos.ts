import type { Rol } from "@/lib/auth/roles";
import { programasVisibles } from "@/lib/auth/alcance";
import { operativosEntre } from "@/lib/auth/operacion";
import type { Db } from "@/lib/db/tipos";

/** Los programas a los que puede llevar `/recursos`: los visibles que la persona opera (ADR 0149). */
export async function cargarDatosDeRedireccionARecursos(db: Db, entrada: { userId: string; rol: Rol | null; operaComoCloser: boolean }) {
  return operativosEntre(db, entrada, await programasVisibles(entrada.userId, entrada.rol, db));
}
