import { and, eq, inArray } from "drizzle-orm";
import { traeCodigoDePiezaSql } from "@/lib/atribucion/canal-sql";
import { ARBOL_VACIO, emparejarFilaDeEnvio, type PiezasDelPrograma } from "@/lib/atribucion/emparejar";
import { columnasUtmDelEnvio } from "@/lib/atribucion/utm-del-envio";
import { deals, sources, submissions } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ventasDeProgramas } from "@/lib/queries/escalera";
import { citasPorDeal } from "@/lib/queries/hechos/cita";
import { vigente } from "@/lib/queries/vigente";

export interface ResultadoDePieza {
  /** Personas, una por correo en su programa. */
  leads: number;
  citas: number;
  ventas: number;
}

type PiezaQueMide = Pick<PiezasDelPrograma["piezas"][number], "id" | "codigo" | "creadorId" | "programId">;

/**
 * Lo que trajo cada pieza vigente desde que salió hasta hoy (333), sin periodo. Un deal hereda la pieza del envío que lo
 * abrió, igual que hereda su canal; qué es una cita y qué es una venta lo dicen `hechos/cita.ts` y `ventasConDiaEn`.
 * Una pieza sin programa no tiene link que medir: no sale en el mapa, y eso no es cero.
 */
export async function resultadosDePiezas(db: Db, piezas: readonly PiezaQueMide[]): Promise<Map<string, ResultadoDePieza>> {
  const queMiden = piezas.filter((pieza): pieza is PiezaQueMide & { programId: string } => pieza.programId !== null);
  if (queMiden.length === 0) return new Map();
  const dePrograma = new Map([...Map.groupBy(queMiden, (pieza) => pieza.programId)].map(([programId, suyas]) =>
    [programId, { programId, piezas: suyas.map((pieza) => ({ ...pieza, anulada: false })) }] as const));
  const programIds = [...dePrograma.keys()];

  const envios = await db
    .select({ programId: sources.programId, leadId: submissions.leadId, dealId: deals.id, ...columnasUtmDelEnvio })
    .from(submissions)
    .innerJoin(sources, eq(sources.id, submissions.sourceId))
    .leftJoin(deals, and(eq(deals.submissionOrigenId, submissions.id), eq(deals.programId, sources.programId), vigente(deals)))
    .where(and(inArray(sources.programId, programIds), traeCodigoDePiezaSql(queMiden.map((pieza) => pieza.codigo))));

  const trajo = new Map(queMiden.map(({ id }) => [id, { leads: new Set<string>(), deals: new Set<string>() }]));
  for (const envio of envios) {
    const pieza = emparejarFilaDeEnvio(envio, ARBOL_VACIO, dePrograma.get(envio.programId)).pieza;
    if (!pieza) continue;
    const suyo = trajo.get(pieza.piezaId)!;
    if (envio.leadId) suyo.leads.add(envio.leadId);
    if (envio.dealId) suyo.deals.add(envio.dealId);
  }

  const dealIds = [...new Set([...trajo.values()].flatMap((suyo) => [...suyo.deals]))];
  const [citas, ventas] = dealIds.length === 0
    ? [new Map<string, number>(), []]
    : await Promise.all([citasPorDeal(db, { programIds, dealIds }), ventasDeProgramas(db, programIds)]);
  const vendidos = new Set(ventas.flat().map(({ dealId }) => dealId));
  return new Map([...trajo].map(([id, suyo]) => [id, {
    leads: suyo.leads.size,
    citas: [...suyo.deals].reduce((suma, dealId) => suma + (citas.get(dealId) ?? 0), 0),
    ventas: [...suyo.deals].filter((dealId) => vendidos.has(dealId)).length,
  }]));
}
