import { and, eq, gte, lt, or, sql } from "drizzle-orm";
import { eventosMeta, programs } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";

export type EventosAtascadosDelPrograma = {
  programId: string;
  programaNombre: string;
  cantidad: number;
  ultimoError: string | null;
};

// Cuantos intentos fallidos hacen falta para dejar de creer que es un tropiezo pasajero.
const INTENTOS_QUE_ATASCAN = 3;

// El cron corre cada 5 minutos: un pendiente de mas de una hora dice que el cron no esta corriendo.
const ESPERA_MAXIMA = 60 * 60 * 1000;

/** Los eventos que no le van a llegar a Meta sin que alguien mire: fallan una y otra vez, nadie los manda, o ya vencieron esta semana. */
export async function eventosAtascadosPorPrograma(db: Db, ahora: Date): Promise<EventosAtascadosDelPrograma[]> {
  const desde = new Date(ahora.getTime() - 7 * 24 * 60 * 60 * 1000);
  return db.select({
    programId: eventosMeta.programId,
    programaNombre: programs.nombre,
    cantidad: sql<number>`count(*)::int`,
    ultimoError: sql<string | null>`(array_agg(${eventosMeta.ultimoError} order by ${eventosMeta.updatedAt} desc) filter (where ${eventosMeta.ultimoError} is not null))[1]`,
  }).from(eventosMeta).innerJoin(programs, eq(programs.id, eventosMeta.programId))
    .where(or(
      and(eq(eventosMeta.estado, "fallido"), gte(eventosMeta.intentos, INTENTOS_QUE_ATASCAN)),
      and(eq(eventosMeta.estado, "pendiente"), lt(eventosMeta.createdAt, new Date(ahora.getTime() - ESPERA_MAXIMA))),
      and(eq(eventosMeta.estado, "vencido"), gte(eventosMeta.updatedAt, desde)),
    ))
    .groupBy(eventosMeta.programId, programs.nombre);
}
