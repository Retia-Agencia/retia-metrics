import { and, eq, sql } from "drizzle-orm";
import { calls, definicionCitas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { TIPOS_DE_CITA, type TipoDeCita } from "@/lib/deals/tipo-de-cita";
import { claveDeAlcance, type Alcance } from "@/lib/queries/dashboard";
import { citaNiCanceladaNiReagendada, filtroLlamadas } from "@/lib/queries/metricas-filtros";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";

export type ConteosPorTipoDeCita = Record<TipoDeCita, number>;

function cerosDeCitas(): ConteosPorTipoDeCita {
  return Object.fromEntries(Object.keys(TIPOS_DE_CITA).map((tipo) => [tipo, 0])) as ConteosPorTipoDeCita;
}

/** La vista ya excluye citas y deals anulados (ADR 0026); se nombra con incluyendoAnulados en cada join. Solo el id y el tipo de la vista: sus demás columnas (dia, programa_id…) chocarían con las de la consulta que la une. */
function tiposDeCita(db: Db) {
  return db.select({ idDeLaLlamada: definicionCitas.idDeLaLlamada, tipo: definicionCitas.tipo })
    .from(definicionCitas).as("tipos_de_cita");
}

/**
 * Citas por tipo sobre el mismo conjunto de la tarjeta Citas. La vista solo aporta la dimensión calculada:
 * el universo sigue compuesto por `filtroLlamadas`, `citaNiCanceladaNiReagendada` y `vigente`.
 */
export function citasPorTipoDelRango(
  alcance: Alcance,
  db: Db,
): Promise<ConteosPorTipoDeCita> {
  return unaVezPorSolicitud(db, claveDe("citasPorTipoDelRango", claveDeAlcance(alcance)), async () => {
    const tipos = tiposDeCita(db);
    const filas = await db
      .select({ tipo: tipos.tipo, cantidad: sql<number>`count(*)::int` })
      .from(calls)
      .innerJoin(tipos, and(eq(tipos.idDeLaLlamada, calls.id), incluyendoAnulados(tipos)))
      .where(and(
        filtroLlamadas(alcance, db),
        citaNiCanceladaNiReagendada(),
        vigente(calls),
      ))
      .groupBy(tipos.tipo);
    const conteos = cerosDeCitas();
    for (const fila of filas) conteos[fila.tipo as TipoDeCita] = fila.cantidad;
    return conteos;
  });
}
