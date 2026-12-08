import { cohorts } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";

/**
 * Ciclos de prueba (525 fase 5, ADR 0151). La fila del ciclo ya no guarda la meta de cupos ni el inicio de clases: son
 * del SKU. Un test que siembra «el ciclo C3 con meta 50 que arranca clases el 1 de marzo» declara aquí esas dos cifras
 * y las recibe el SKU virtual de prueba cuando un deal lo necesita (`skuVirtualDePrueba`, que nace perezoso). Así el
 * SKU dueño de la meta es el mismo que antes copiaba la meta de la fila del ciclo, y un test que nunca crea ese SKU
 * sigue sin SKU (sin un cupo de más que cambie su precio de referencia o su desglose).
 */
export type CicloDePrueba = typeof cohorts.$inferInsert & {
  /** Meta de cupos del SKU virtual del ciclo. */
  metaCupos?: number | null;
  /** Inicio de clases del SKU virtual del ciclo. */
  fechaInicioClases?: string | null;
};

type DeclaradoDelSku = Pick<CicloDePrueba, "metaCupos" | "fechaInicioClases">;

const declaradoPorCiclo = new Map<string, DeclaradoDelSku>();

/** La fila que guarda la base: sin lo que el ciclo declara para su SKU. */
function filaDelCiclo(ciclo: CicloDePrueba): typeof cohorts.$inferInsert {
  const fila = { ...ciclo };
  delete fila.metaCupos;
  delete fila.fechaInicioClases;
  return fila;
}

/** Inserta uno o varios ciclos y recuerda lo que cada uno declara para su SKU virtual. Devuelve las filas creadas. */
export async function insertarCiclosDePrueba(db: Db, filas: CicloDePrueba | CicloDePrueba[]) {
  const lista = Array.isArray(filas) ? filas : [filas];
  const creadas = await db.insert(cohorts)
    .values(lista.map(filaDelCiclo))
    .returning();
  creadas.forEach((creada, i) => {
    declaradoPorCiclo.set(creada.id, { metaCupos: lista[i].metaCupos, fechaInicioClases: lista[i].fechaInicioClases });
  });
  return creadas;
}

/** Lo que el ciclo de prueba declaró para su SKU virtual; nada si se creó por otra puerta (crearSku, el SKU ya lo trae). */
export function declaradoDelCiclo(cohortId: string): DeclaradoDelSku {
  return declaradoPorCiclo.get(cohortId) ?? {};
}
