import { and, desc, eq, lte, sql } from "drizzle-orm";
import { calls, definicionCitas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import {
  NOMBRE_DE_TIPO_DE_CIERRE,
  TIPOS_DE_CITA,
  type TipoDeCierre,
  type TipoDeCita,
} from "@/lib/deals/tipo-de-cita";
import { ocurrioSql } from "@/lib/deals/resultados-de-llamada";
import { claveDeAlcance, type Alcance } from "@/lib/queries/dashboard";
import {
  citaNiCanceladaNiReagendada,
  fechaAnclaCall,
  filtroLlamadas,
  ventasDelAlcance,
} from "@/lib/queries/metricas-filtros";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";

export type ConteosPorTipoDeCita = Record<TipoDeCita, number>;
export type ConteosPorTipoDeCierre = Record<TipoDeCierre, number>;

function cerosDeCitas(): ConteosPorTipoDeCita {
  return Object.fromEntries(Object.keys(TIPOS_DE_CITA).map((tipo) => [tipo, 0])) as ConteosPorTipoDeCita;
}

function cerosDeCierres(): ConteosPorTipoDeCierre {
  return Object.fromEntries(Object.keys(NOMBRE_DE_TIPO_DE_CIERRE).map((tipo) => [tipo, 0])) as ConteosPorTipoDeCierre;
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

/**
 * Una fila por venta del alcance, con la última cita ocurrida hasta su día de venta. El tipo se busca con LATERAL por deal:
 * la ventana de la vista va por deal, así Postgres numera solo las citas de ese deal y no las de toda la base por cada venta.
 */
export function ventasConTipoDeCierreDelAlcance(alcance: Alcance, db: Db) {
  const ventas = ventasDelAlcance(alcance, db).as("ventas_para_tipo_de_cierre");
  const tipos = db.select({ tipo: definicionCitas.tipo }).from(definicionCitas)
    // La vista ya excluye anulados y la llamada de afuera va con vigente(calls): aquí solo se busca su tipo.
    .where(and(eq(definicionCitas.idDelDeal, ventas.dealId), eq(definicionCitas.idDeLaLlamada, calls.id), incluyendoAnulados(calls)))
    .as("tipos_de_cita");
  const tipo = sql<TipoDeCierre>`coalesce(${tipos.tipo}, 'sin_llamada')`;
  return db
    .selectDistinctOn([ventas.dealId], {
      dealId: ventas.dealId,
      dia: ventas.dia,
      tipo: tipo.as("tipo_de_cierre"),
    })
    .from(ventas)
    .leftJoin(calls, and(
      eq(calls.dealId, ventas.dealId),
      ocurrioSql(),
      lte(fechaAnclaCall(), ventas.dia),
      vigente(calls),
    ))
    .leftJoinLateral(tipos, sql`true`)
    .orderBy(ventas.dealId, desc(fechaAnclaCall()), desc(calls.createdAt), desc(calls.id));
}

/** Ventas por el tipo de su cita de cierre; sin una cita ocurrida previa, la venta cae en `sin_llamada`. */
export function ventasPorTipoDeCierreDelRango(
  alcance: Alcance,
  db: Db,
): Promise<ConteosPorTipoDeCierre> {
  return unaVezPorSolicitud(db, claveDe("ventasPorTipoDeCierreDelRango", claveDeAlcance(alcance)), async () => {
    const filas = await ventasConTipoDeCierreDelAlcance(alcance, db);
    const conteos = cerosDeCierres();
    for (const fila of filas) conteos[fila.tipo] += 1;
    return conteos;
  });
}
