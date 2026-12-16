import { and, or, sql, type SQL } from "drizzle-orm";
import { db as dbDeLaApp } from "@/lib/db";
import { calls } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { claveDeAlcance, claveDeSoloDeals, type Alcance } from "@/lib/queries/dashboard";
import { citaDebida, citaDebidaSinMarcar, citaNiCanceladaNiReagendada, citaPorVenir, claveDeCanal, fechaAnclaAgendaCreada, fechaAnclaCall, filtroAgendasCreadas, filtroLlamadas, llamadaOcurrio } from "@/lib/queries/metricas-filtros";
import { agendadaSql, canceladaSql, noAsistioSql, reagendadaSql, showPorCita } from "@/lib/deals/resultados-de-llamada";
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
    alcance.skuId ?? null, claveDeCanal(alcance.canal), claveDeSoloDeals(alcance.soloDealsDe));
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

/** Las citas de un día por lo que pasó con ellas. Los cuatro grupos suman la tarjeta Citas de ese día. */
export interface ResultadoDeCitasDelDia {
  /** El día de la cita, no el día en que se agendó. */
  dia: string;
  realizadas: number;
  noAsistio: number;
  /** Ya debían ocurrir y nadie las marcó: la lista `citas_sin_marcar`. */
  sinResultado: number;
  porVenir: number;
  /** No son citas (ADR 0146): van aparte de los cuatro grupos. */
  canceladas: number;
  reagendadas: number;
  /** El M de «N de M citas que ya debían ocurrir no tienen resultado»; el N es `sinResultado`. */
  citasQueYaDebianOcurrir: number;
}

/** Los días del alcance con alguna llamada, en orden. Un día que no está no tuvo ninguna. */
export async function resultadoDeCitasPorDia(
  alcance: Alcance,
  ahora: Date,
  db: Db = dbDeLaApp,
): Promise<ResultadoDeCitasDelDia[]> {
  return unaVezPorSolicitud(db, claveDe("resultadoDeCitasPorDia", claveDeAlcance(alcance), ahora), () => {
    const dia = fechaAnclaCall();
    const cuenta = (condicion: SQL | undefined) => sql<number>`count(*) filter (where ${condicion})::int`;
    return db.select({
      dia,
      realizadas: cuenta(llamadaOcurrio()),
      noAsistio: cuenta(noAsistioSql()),
      sinResultado: cuenta(citaDebidaSinMarcar(ahora)),
      porVenir: cuenta(and(agendadaSql(), citaPorVenir(ahora))),
      canceladas: cuenta(canceladaSql()),
      reagendadas: cuenta(reagendadaSql()),
      citasQueYaDebianOcurrir: cuenta(citaDebida(ahora)),
    }).from(calls)
      .where(and(filtroLlamadas(alcance, db), vigente(calls)))
      .groupBy(dia)
      .orderBy(dia);
  });
}

/**
 * Cuántas citas se agendaron cada día, por el día en que se agendaron (la lista `agendas_creadas`). Con closer es `null`,
 * no cero: agendar es del programa (`METRICAS_SIN_CLOSER`).
 */
export async function agendasCreadasPorDia(
  alcance: Alcance,
  db: Db = dbDeLaApp,
): Promise<Map<string, number> | null> {
  if (alcance.claveCloser) return null;
  return unaVezPorSolicitud(db, claveDe("agendasCreadasPorDia", claveDeAlcance(alcance)), async () => {
    const dia = fechaAnclaAgendaCreada();
    const filas = await db.select({ dia, agendas: sql<number>`count(*)::int` })
      .from(calls)
      .where(and(filtroAgendasCreadas(alcance, db), vigente(calls)))
      .groupBy(dia)
      .orderBy(dia);
    return new Map(filas.map((fila) => [fila.dia, fila.agendas]));
  });
}
