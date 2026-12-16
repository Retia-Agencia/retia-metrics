import { and, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { cohorts, deals, submissions } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { dealIdEnCiclos } from "@/lib/queries/deal-en-ciclo";
import { agrupacionPorSku, cohortesDeLinea, condicionDeSkuParaDeal } from "@/lib/queries/filtros-de-sku";
import {
  agrupacionPorCiclo,
  aplicarPagina,
  condicionesDeFiltros,
  expresionDeOrden,
  filtrosEfectivos,
  ordenDeGrupos,
  seleccionarDimensiones,
  totalDeConsulta,
} from "@/lib/queries/hechos/consultar";
import type { AlcanceDeHecho, ConsultaAgrupada, ConsultaDeLista, Filtros, ListaPaginada } from "@/lib/queries/hechos/dimensiones";
import { dimensionesDeDate } from "@/lib/queries/hechos/fechas";
import { dimensionesDeOrigen } from "@/lib/queries/hechos/origen";
import { fechaAnclaDealCreado, filtroDealsCreados } from "@/lib/queries/metricas-filtros";
import { vigente } from "@/lib/queries/vigente";

/** El ciclo al que se abre cada fila al agrupar por cohorte (525 fase 1, `agrupacionPorCiclo`). */
const cicloDelHecho = alias(cohorts, "ciclo_del_deal");

export type DimensionDeal = "dia" | "semana" | "mes" | "area" | "canal" | "cuenta" | "dueno" | "cohorte" | "etapa";
export type MedidaDeal = "deals";

/** El día es el del envío que abrió el deal, no el de la importación; la etapa y el dueño son los de hoy. */
const dimensiones = {
  ...dimensionesDeDate(fechaAnclaDealCreado()),
  ...dimensionesDeOrigen(submissions.id, submissions.utmSource, submissions.utmMedium, deals.programId),
  dueno: deals.ownerUserId,
  cohorte: deals.cohortId,
  etapa: deals.etapa,
} as const;

const medidaDeDeals = sql<number>`count(*)::int`;

export interface FilaDeal {
  dealId: string;
  dia: string;
  semana: string;
  mes: string;
  area: string;
  canal: string | null;
  cuenta: string | null;
  dueno: string | null;
  cohorte: string | null;
  etapa: string;
}

function alcance(db: Db, opciones: AlcanceDeHecho & { filtros?: Filtros<DimensionDeal> }) {
  return and(
    filtroDealsCreados({ programId: opciones.programId, rango: opciones.rango }, db),
    condicionDeSkuParaDeal(db, opciones.programId, deals.id, opciones.filtrosDeSku, cohortesDeLinea(opciones.filtros?.cohorte)),
    condicionesDeFiltros(dimensiones, opciones.filtros, {
      cohorte: (ids) => dealIdEnCiclos(db, ids, deals.id),
    }),
  );
}

function consultaAgrupada<D extends DimensionDeal>(
  db: Db,
  opciones: ConsultaAgrupada<D, D | MedidaDeal>,
) {
  const filtros = opciones.filtros as Filtros<DimensionDeal> | undefined;
  const porCiclo = opciones.agruparPor.includes("cohorte" as D);
  const ciclo = agrupacionPorCiclo(db, cicloDelHecho, { id: deals.id, cohorteDerivada: dimensiones.cohorte }, deals.programId, porCiclo,
    [{ programId: opciones.programId, cohortes: filtros?.cohorte }]);
  const porSku = agrupacionPorSku(db, opciones.programId, opciones.filtrosDeSku, cohortesDeLinea(filtros?.cohorte), opciones.agruparPor);
  const deGrupo = { ...(porCiclo ? { ...dimensiones, cohorte: ciclo.columna } : dimensiones), ...porSku?.dimensiones } as typeof dimensiones;
  const grupo = [...porSku?.grupoPrevio ?? [], ...opciones.agruparPor.map((nombre) => deGrupo[nombre])];
  let consulta = db.select({ ...seleccionarDimensiones(deGrupo, opciones.agruparPor), deals: medidaDeDeals }).from(deals)
    .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
    .leftJoin(cicloDelHecho, ciclo.union)
    .where(and(alcance(db, { ...opciones, filtros }), vigente(deals)))
    .groupBy(...grupo).$dynamic();
  // El SKU se une después del WHERE solo porque la unión es opcional; el SQL sale con el JOIN en su lugar.
  if (porSku) consulta = consulta.innerJoin(porSku.tabla, eq(porSku.tabla.dealId, deals.id));
  return consulta.orderBy(...ordenDeGrupos({ ...deGrupo, deals: medidaDeDeals }, grupo, opciones.orden));
}

export async function agrupar<D extends DimensionDeal>(
  db: Db,
  opciones: ConsultaAgrupada<D, D | MedidaDeal>,
): Promise<Array<Record<D, string | null> & { deals: number }>> {
  return unaVezPorSolicitud(db, claveDe("agruparDeals", opciones.programId, opciones.rango.desde,
    opciones.rango.hasta, opciones.agruparPor, filtrosEfectivos(opciones.filtros), opciones.filtrosDeSku, opciones.orden, opciones.pagina), async () =>
    await aplicarPagina(consultaAgrupada(db, opciones), opciones.pagina) as Array<Record<D, string | null> & { deals: number }>);
}

export async function contarGrupos<D extends DimensionDeal>(db: Db, opciones: ConsultaAgrupada<D, D | MedidaDeal>): Promise<number> {
  return unaVezPorSolicitud(db, claveDe("contarGruposDeDeals", opciones.programId, opciones.rango.desde,
    opciones.rango.hasta, opciones.agruparPor, filtrosEfectivos(opciones.filtros), opciones.filtrosDeSku, opciones.orden), () =>
    totalDeConsulta(db, consultaAgrupada(db, { ...opciones, pagina: undefined })));
}

export async function listar<D extends DimensionDeal = DimensionDeal>(
  db: Db,
  opciones: ConsultaDeLista<D, D>,
): Promise<ListaPaginada<FilaDeal>> {
  return unaVezPorSolicitud(db, claveDe("listarDeals", opciones.programId, opciones.rango.desde,
    opciones.rango.hasta, filtrosEfectivos(opciones.filtros), opciones.filtrosDeSku, opciones.orden, opciones.pagina), async () => {
    const construir = () => db.select({ dealId: deals.id, ...dimensiones }).from(deals)
      .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
      .where(and(alcance(db, opciones as ConsultaDeLista<DimensionDeal, DimensionDeal>), vigente(deals)));
    const orden = expresionDeOrden(dimensiones, opciones.orden);
    const consulta = construir().$dynamic();
    const [filas, total] = await Promise.all([
      aplicarPagina(orden ? consulta.orderBy(orden) : consulta, opciones.pagina),
      totalDeConsulta(db, construir()),
    ]);
    return { filas, total };
  });
}
