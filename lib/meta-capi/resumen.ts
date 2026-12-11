import { and, eq, gte, sql } from "drizzle-orm";
import { eventosMeta } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";

export type ResumenDeEvento = {
  enviado: number;
  fallido: number;
  vencido: number;
  omitido: number;
  enviadosConFbc: number;
};

export type ResumenMetaCapi = { ventas: ResumenDeEvento; atendidos: ResumenDeEvento };

const EVENTO_VACIO: ResumenDeEvento = { enviado: 0, fallido: 0, vencido: 0, omitido: 0, enviadosConFbc: 0 };
export const RESUMEN_META_CAPI_VACIO: ResumenMetaCapi = { ventas: EVENTO_VACIO, atendidos: EVENTO_VACIO };

export async function resumenMetaCapi(db: Db, programId: string, ahora = new Date()): Promise<ResumenMetaCapi> {
  const desde = new Date(ahora.getTime() - 7 * 24 * 60 * 60 * 1000);
  const filas = await db.select({
    evento: eventosMeta.evento,
    enviado: sql<number>`count(*) filter (where ${eventosMeta.estado} = 'enviado')::int`,
    fallido: sql<number>`count(*) filter (where ${eventosMeta.estado} = 'fallido')::int`,
    vencido: sql<number>`count(*) filter (where ${eventosMeta.estado} = 'vencido')::int`,
    omitido: sql<number>`count(*) filter (where ${eventosMeta.estado} = 'omitido')::int`,
    enviadosConFbc: sql<number>`count(*) filter (where ${eventosMeta.estado} = 'enviado' and ${eventosMeta.llevoFbc} = true)::int`,
  }).from(eventosMeta).where(and(eq(eventosMeta.programId, programId), gte(eventosMeta.eventTime, desde)))
    .groupBy(eventosMeta.evento);
  const de = (evento: "purchase" | "atendido"): ResumenDeEvento => {
    const fila = filas.find((candidata) => candidata.evento === evento);
    return fila
      ? { enviado: fila.enviado, fallido: fila.fallido, vencido: fila.vencido, omitido: fila.omitido, enviadosConFbc: fila.enviadosConFbc }
      : EVENTO_VACIO;
  };
  return { ventas: de("purchase"), atendidos: de("atendido") };
}
