import { and, or, sql } from "drizzle-orm";
import { db as dbDeLaApp } from "@/lib/db";
import { calls } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe } from "@/lib/db/por-solicitud";
import { claveDeSoloDeals, type Alcance } from "@/lib/queries/dashboard";
import { citaDebida, citaDebidaSinMarcar, citaNiCanceladaNiReagendada, fechaAnclaCall, filtroLlamadas, llamadaOcurrio } from "@/lib/queries/metricas-filtros";
import { showPorCita } from "@/lib/deals/resultados-de-llamada";
import { vigente } from "@/lib/queries/vigente";
import { rangoUnionPorPrograma } from "@/lib/rangos";

export interface ShowPorCita {
  /** Las citas vivas del rango: canceladas y reagendadas no entran. */
  citasDelDia: number;
  /** El denominador: citas vivas cuya hora ya pasó o que ya ocurrieron. */
  citasQueYaDebianOcurrir: number;
  realizadas: number;
  /** De esas, las que el closer todavía no marcó: un dato que falta, no un no show (ADR 0115 N3). */
  sinMarcar: number;
  /** Realizadas entre debidas; `null` si no hay citas debidas o NINGUNA tiene resultado (0,0 % sería mentira). */
  porcentaje: number | null;
}

/**
 * El show del reporte diario: llamadas ocurridas / citas del día que ya debían ocurrir o ya ocurrieron.
 * Es deliberadamente distinto de la tasa por deal de `tasas-del-grupo.ts`.
 */
export async function showPorCitaDelRango(
  alcance: Alcance,
  ahora: Date,
  db: Db = dbDeLaApp,
): Promise<ShowPorCita> {
  return (await showPorCitaDeRangos([alcance], ahora, db))[0];
}

type Conteos = Omit<ShowPorCita, "porcentaje">;

/** Lo que filtra un alcance además del rango: dos pedidos del mismo programa deben coincidir en esto. */
function filtrosSinRango(alcance: Alcance): string {
  return claveDe(alcance.claveCloser ?? null, alcance.cohorteId ?? null, alcance.nombreDeSku ?? null,
    alcance.skuId ?? null, claveDeSoloDeals(alcance.soloDealsDe));
}

/**
 * El show por cita de VARIOS rangos con una sola consulta (438): las citas agrupadas por programa y día, y por pedido la
 * suma de sus días. Cada programa lleva su propio alcance con la unión de sus rangos, así que nada se cruza entre
 * programas; por eso dos pedidos de un mismo programa no pueden traer filtros distintos fuera del rango.
 */
export async function showPorCitaDeRangos(
  pedidos: readonly Alcance[],
  ahora: Date,
  db: Db = dbDeLaApp,
): Promise<ShowPorCita[]> {
  // Sin pedidos no hay programa que filtrar: la consulta leería todos.
  if (pedidos.length === 0) return [];
  const alcancePorPrograma = new Map<string, Alcance>();
  for (const pedido of pedidos) {
    const otro = alcancePorPrograma.get(pedido.programId);
    if (otro && filtrosSinRango(otro) !== filtrosSinRango(pedido)) {
      throw new Error(`showPorCitaDeRangos: el programa ${pedido.programId} trae dos alcances con filtros distintos además del rango`);
    }
    alcancePorPrograma.set(pedido.programId, pedido);
  }
  const unionPorPrograma = new Map(rangoUnionPorPrograma(pedidos).map(({ programId, rango }) => [programId, rango]));
  const dia = fechaAnclaCall();
  const filas = await db.select({
    programId: calls.programId,
    dia,
    citasDelDia: sql<number>`count(*)::int`,
    citasQueYaDebianOcurrir: sql<number>`count(*) filter (where ${citaDebida(ahora)})::int`,
    realizadas: sql<number>`count(*) filter (where ${llamadaOcurrio()})::int`,
    sinMarcar: sql<number>`count(*) filter (where ${citaDebidaSinMarcar(ahora)})::int`,
  }).from(calls).where(and(
    or(...[...alcancePorPrograma.values()].map((alcance) =>
      filtroLlamadas({ ...alcance, rango: unionPorPrograma.get(alcance.programId)! }, db))),
    citaNiCanceladaNiReagendada(),
    vigente(calls),
  )).groupBy(calls.programId, dia);
  // El mismo predicado de cada pedido, en memoria: su programa y `desde <= dia <= hasta` (el `between` de `filtroLlamadas`).
  return pedidos.map(({ programId, rango }) => showDeConteos(filas
    .filter((fila) => fila.programId === programId && rango.desde <= fila.dia && fila.dia <= rango.hasta)
    .reduce<Conteos>((suma, fila) => ({
      citasDelDia: suma.citasDelDia + fila.citasDelDia,
      citasQueYaDebianOcurrir: suma.citasQueYaDebianOcurrir + fila.citasQueYaDebianOcurrir,
      realizadas: suma.realizadas + fila.realizadas,
      sinMarcar: suma.sinMarcar + fila.sinMarcar,
    }), { citasDelDia: 0, citasQueYaDebianOcurrir: 0, realizadas: 0, sinMarcar: 0 })));
}

function showDeConteos(conteos: Conteos): ShowPorCita {
  const { citasQueYaDebianOcurrir, realizadas, sinMarcar } = conteos;
  return {
    ...conteos,
    // Si ninguna cita debida tiene resultado, el closer no ha marcado nada: no se dice 0,0 %, se dice "—".
    porcentaje: citasQueYaDebianOcurrir === 0 || sinMarcar === citasQueYaDebianOcurrir ? null : showPorCita(realizadas, citasQueYaDebianOcurrir),
  };
}
