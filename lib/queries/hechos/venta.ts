import { and, asc, between, eq, or, sql, type SQL } from "drizzle-orm";
import { cohorts, deals, submissions } from "@/lib/db/schema";
import { UTM_DE_LA_PAUTA } from "@/lib/atribucion/utm-del-envio";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { ventasConDiaEn } from "@/lib/queries/metricas-filtros";
import {
  agrupacionPorCiclo,
  aplicarPagina,
  condicionesDeFiltros,
  expresionDeOrden,
  ordenDeGrupos,
  filtrosEfectivos,
  seleccionarDimensiones,
  sinPrograma,
  totalDeConsulta,
} from "@/lib/queries/hechos/consultar";
import type { AlcanceDeHecho, ConsultaAgrupada, ConsultaDeLista, Filtros, ListaPaginada, Orden, Pagina } from "@/lib/queries/hechos/dimensiones";
import { dimensionesDeDate } from "@/lib/queries/hechos/fechas";
import { dimensionesDeOrigen } from "@/lib/queries/hechos/origen";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { agrupacionPorSku, cohortesDeLinea, condicionDeSkuParaDeal } from "@/lib/queries/filtros-de-sku";
import { dealIdEnCiclos } from "@/lib/queries/deal-en-ciclo";
import { grupoDeCierre, ubicacionesDeEscaleraDeLotes, ventasDeProgramas } from "@/lib/queries/escalera";
import { diaDeCalendario } from "@/lib/dias-habiles";
import type { Rango } from "@/lib/queries/dashboard";
import { alias } from "drizzle-orm/pg-core";

/** El ciclo al que se abre cada fila al agrupar por cohorte (525 fase 1, `agrupacionPorCiclo`). */
const cicloDelHecho = alias(cohorts, "ciclo_de_la_venta");

export type DimensionVenta = "dia" | "semana" | "mes" | "area" | "canal" | "cuenta" | "campana" | "conjunto" | "anuncio" | "dueno" | "cohorte" | "grupo_de_cierre";
export type MedidaVenta = "ventas";

/**
 * El dia de la venta por deal viene de `ventasConDiaEn` (la UNICA definicion de venta, ADR 0024):
 * una fila por deal vendido en el rango, con `vigente(deals)` aplicado dentro. Se une a `deals`
 * —tabla real, con `vigente(deals)` INLINE en el JOIN para el guardian de vigencia— y a su envio
 * de origen para las dimensiones de atribucion. El subconsulta no se correlaciona: es un conjunto
 * cerrado que se une por `dealId` (AGENTS.md).
 */
function fuente(db: Db, rango: { desde: string; hasta: string }, grupoDeCierreSql: SQL<string | null> = sql<string | null>`null`) {
  const dias = ventasConDiaEn(db, rango).as("ventas_con_dia");
  const deLaFila = {
    ...dimensionesDeDate(dias.dia),
    ...dimensionesDeOrigen(
      submissions.id,
      submissions.utmSource,
      submissions.utmMedium,
      deals.programId,
    ),
    ...UTM_DE_LA_PAUTA,
    dueno: deals.ownerUserId,
    cohorte: deals.cohortId,
  } as const;
  // `deLaFila` son las columnas de una fila de lista; el grupo de cierre solo se agrupa y se filtra.
  return { dias, deLaFila, dimensiones: { ...deLaFila, grupo_de_cierre: grupoDeCierreSql } as const };
}

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * El grupo de cierre de cada venta del rango (ADR 0109): sale de `escalonDeDeal` y `grupoDeCierre` (la regla vive solo en
 * `escalera.ts`), nunca de una copia en SQL. Como esa regla se decide en memoria, aquí se vuelve una expresión CASE sobre
 * los ids de cada grupo; se pide solo cuando la consulta agrupa o filtra por la dimensión.
 *
 * Los ids van como literales y no como parámetros porque la misma expresión se escribe en el SELECT y en el GROUP BY, y
 * Postgres solo las toma por iguales si el texto coincide. Los ids salen de nuestra base y se validan como uuid.
 * shortcut: con unas decenas de miles de ventas el CASE se vuelve pesado; ahí la regla pasaría a SQL con `DISTINCT ON`
 * (el mismo techo que anota `escalera.ts`).
 */
async function grupoDeCierreDeLasVentas(
  db: Db,
  programas: readonly { programId: string; rango: Rango }[],
): Promise<SQL<string | null>> {
  const ventasPorPrograma = await ventasDeProgramas(db, programas.map((programa) => programa.programId));
  const lotes = programas.map(({ programId, rango }, i) => {
    const dealIds = ventasPorPrograma[i]
      .filter((venta) => { const dia = diaDeCalendario(venta.dia); return dia >= rango.desde && dia <= rango.hasta; })
      .map((venta) => venta.dealId);
    return { programId, dealIds, vendidos: new Set(dealIds) };
  });
  const ubicados = await ubicacionesDeEscaleraDeLotes(db, lotes);
  const idsPorGrupo = new Map<string, string[]>();
  lotes.forEach((lote, i) => {
    for (const dealId of lote.dealIds) {
      const grupo = grupoDeCierre(ubicados[i].porDeal.get(dealId)!.escalon);
      idsPorGrupo.set(grupo, [...idsPorGrupo.get(grupo) ?? [], dealId]);
    }
  });
  const partes = [...idsPorGrupo].map(([grupo, ids]) => {
    if (!ids.every((id) => ES_UUID.test(id))) throw new Error("grupoDeCierreDeLasVentas: un id de venta no es uuid");
    return sql`when ${deals.id} in (${sql.raw(ids.map((id) => `'${id}'`).join(", "))}) then ${sql.raw(`'${grupo}'`)}`;
  });
  return partes.length === 0 ? sql<string | null>`null` : sql<string | null>`case ${sql.join(partes, sql` `)} end`;
}

const pideGrupoDeCierre = (agruparPor: readonly string[], filtros: Filtros<DimensionVenta> | undefined) =>
  agruparPor.includes("grupo_de_cierre") || (filtros?.grupo_de_cierre?.length ?? 0) > 0;

export interface FilaVenta {
  dealId: string;
  dia: string;
  semana: string;
  mes: string;
  area: string;
  canal: string | null;
  cuenta: string | null;
  dueno: string | null;
  cohorte: string | null;
}

function consultaAgrupada<D extends DimensionVenta>(
  db: Db,
  opciones: ConsultaAgrupada<D, D | MedidaVenta>,
  grupoDeCierreSql?: SQL<string | null>,
) {
  const { dias, dimensiones } = fuente(db, opciones.rango, grupoDeCierreSql);
  // Agrupar por cohorte abre cada venta en cada ciclo de su deal (525 fase 1): la fila C4 es la cifra filtrada por C4.
  // La lista sigue mostrando la cohorte derivada del deal (una por fila).
  const porCiclo = opciones.agruparPor.includes("cohorte" as D);
  const ciclo = agrupacionPorCiclo(db, cicloDelHecho, { id: deals.id, cohorteDerivada: dimensiones.cohorte }, deals.programId, porCiclo,
    [{ programId: opciones.programId, cohortes: (opciones.filtros as Filtros<DimensionVenta> | undefined)?.cohorte }]);
  const cohortes = (opciones.filtros as Filtros<DimensionVenta> | undefined)?.cohorte;
  const porSku = agrupacionPorSku(db, opciones.programId, opciones.filtrosDeSku, cohortesDeLinea(cohortes), opciones.agruparPor);
  const deGrupo = { ...(porCiclo ? { ...dimensiones, cohorte: ciclo.columna } : dimensiones), ...porSku?.dimensiones } as typeof dimensiones;
  const elegidas = seleccionarDimensiones(deGrupo, opciones.agruparPor);
  const grupo = [...porSku?.grupoPrevio ?? [], ...opciones.agruparPor.map((nombre) => deGrupo[nombre])];
  let consulta = db.select({ ...elegidas, ventas: sql<number>`count(*)::int` }).from(dias)
    .innerJoin(deals, and(eq(deals.id, dias.dealId), vigente(deals)))
    .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
    .leftJoin(cicloDelHecho, ciclo.union)
    .where(and(
      eq(deals.programId, opciones.programId),
      condicionDeSkuParaDeal(db, opciones.programId, deals.id, opciones.filtrosDeSku, cohortesDeLinea(cohortes)),
      condicionesDeFiltros(dimensiones, opciones.filtros, {
        cohorte: (ids) => dealIdEnCiclos(db, ids, deals.id),
      }),
      incluyendoAnulados(dias),
    ))
    .groupBy(...grupo).$dynamic();
  // El SKU se une después del WHERE solo porque la unión es opcional; el SQL sale con el JOIN en su lugar.
  if (porSku) consulta = consulta.innerJoin(porSku.tabla, eq(porSku.tabla.dealId, deals.id));
  return consulta.orderBy(...ordenDeGrupos({ ...deGrupo, ventas: sql<number>`count(*)::int` }, grupo, opciones.orden));
}

function grupoSiSePide<D extends DimensionVenta>(db: Db, opciones: ConsultaAgrupada<D, D | MedidaVenta>) {
  return pideGrupoDeCierre(opciones.agruparPor, opciones.filtros as Filtros<DimensionVenta> | undefined)
    ? grupoDeCierreDeLasVentas(db, [opciones])
    : Promise.resolve(undefined);
}

export async function agrupar<D extends DimensionVenta>(
  db: Db,
  opciones: ConsultaAgrupada<D, D | MedidaVenta>,
): Promise<Array<Record<D, string | null> & { ventas: number }>> {
  return unaVezPorSolicitud(db, claveDe("agruparVentas", opciones.programId, opciones.rango.desde,
    opciones.rango.hasta, opciones.agruparPor, filtrosEfectivos(opciones.filtros), opciones.filtrosDeSku, opciones.orden, opciones.pagina), async () =>
    await aplicarPagina(consultaAgrupada(db, opciones, await grupoSiSePide(db, opciones)), opciones.pagina) as Array<Record<D, string | null> & { ventas: number }>);
}

export async function contarGrupos<D extends DimensionVenta>(db: Db, opciones: ConsultaAgrupada<D, D | MedidaVenta>): Promise<number> {
  return unaVezPorSolicitud(db, claveDe("contarGruposDeVentas", opciones.programId, opciones.rango.desde,
    opciones.rango.hasta, opciones.agruparPor, filtrosEfectivos(opciones.filtros), opciones.filtrosDeSku, opciones.orden), () =>
    grupoSiSePide(db, opciones).then((grupo) => totalDeConsulta(db, consultaAgrupada(db, { ...opciones, pagina: undefined }, grupo))));
}

/** Un programa de una lista de ventas por conjunto (438): su alcance de siempre, con su rango, SKU y filtros. */
type ProgramaDeVentas<D extends DimensionVenta> = AlcanceDeHecho & { filtros?: Filtros<D> };
/** Una fila de una lista por conjunto: la venta de siempre y el programa al que pertenece. */
export type FilaVentaDePrograma = FilaVenta & { programId: string };
type ListaDeProgramas<D extends DimensionVenta> = { programas: readonly ProgramaDeVentas<D>[]; orden?: Orden<D>; pagina: Pagina };

export async function listar<D extends DimensionVenta = DimensionVenta>(
  db: Db,
  opciones: ConsultaDeLista<D, D>,
): Promise<ListaPaginada<FilaVenta>> {
  const { filas, total } = await listarDeProgramas(db, { programas: [opciones], orden: opciones.orden, pagina: opciones.pagina });
  return { filas: filas.map(sinPrograma), total };
}

/**
 * La lista de ventas de VARIOS programas en una sola lista paginada (438), ordenada primero por programa y con el
 * programa en cada fila: quien la recorre entera pagina por FILAS, nunca por programa, y reparte después. `listar` es su
 * lista de uno y comparte su clave de memoria.
 */
export async function listarDeProgramas<D extends DimensionVenta = DimensionVenta>(
  db: Db,
  opciones: ListaDeProgramas<D>,
): Promise<ListaPaginada<FilaVentaDePrograma>> {
  // Las filas se reparten por programa: un programa repetido no sabría cuáles son suyas.
  if (new Set(opciones.programas.map((programa) => programa.programId)).size < opciones.programas.length) {
    throw new Error("listarDeProgramas: cada programa entra una sola vez");
  }
  // Sin programas no hay frontera que filtrar: la consulta leería todos.
  if (opciones.programas.length === 0) return { filas: [], total: 0 };
  return unaVezPorSolicitud(db, claveDe("listarVentas", opciones.programas.map((programa) => claveDe(programa.programId,
    programa.rango.desde, programa.rango.hasta, filtrosEfectivos(programa.filtros), programa.filtrosDeSku)), opciones.orden, opciones.pagina), () =>
    leerLista(db, opciones));
}

/**
 * El where de siempre de un programa. La subconsulta de ventas lee el rango UNIÓN de los programas pedidos, así que cada
 * programa vuelve a acotar el día de la venta a SU rango: con uno solo es el mismo `between` del `having`.
 */
function alcanceDelPrograma<D extends DimensionVenta>(db: Db, fuenteLeida: ReturnType<typeof fuente>, programa: ProgramaDeVentas<D>) {
  return and(
    eq(deals.programId, programa.programId),
    between(fuenteLeida.dias.dia, programa.rango.desde, programa.rango.hasta),
    condicionDeSkuParaDeal(db, programa.programId, deals.id, programa.filtrosDeSku, cohortesDeLinea((programa.filtros as Filtros<DimensionVenta> | undefined)?.cohorte)),
    condicionesDeFiltros(fuenteLeida.dimensiones, programa.filtros, {
      cohorte: (ids) => dealIdEnCiclos(db, ids, deals.id),
    }),
  );
}

async function leerLista<D extends DimensionVenta = DimensionVenta>(
  db: Db,
  opciones: ListaDeProgramas<D>,
): Promise<ListaPaginada<FilaVentaDePrograma>> {
  const union = {
    desde: opciones.programas.reduce((menor, { rango }) => rango.desde < menor ? rango.desde : menor, opciones.programas[0].rango.desde),
    hasta: opciones.programas.reduce((mayor, { rango }) => rango.hasta > mayor ? rango.hasta : mayor, opciones.programas[0].rango.hasta),
  };
  // El grupo de cierre solo se calcula si algún programa filtra por él; la fila de la lista no lo trae (se agrupa o se filtra).
  const grupo = opciones.programas.some((programa) => pideGrupoDeCierre([], programa.filtros as Filtros<DimensionVenta> | undefined))
    ? await grupoDeCierreDeLasVentas(db, opciones.programas)
    : undefined;
  const construir = () => {
    const leida = fuente(db, union, grupo);
    const { dias, dimensiones, deLaFila } = leida;
    return {
      dimensiones,
      consulta: db.select({ programId: deals.programId, dealId: deals.id, ...deLaFila }).from(dias)
        .innerJoin(deals, and(eq(deals.id, dias.dealId), vigente(deals)))
        .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId)).where(and(
          or(...opciones.programas.map((programa) => alcanceDelPrograma(db, leida, programa))),
          incluyendoAnulados(dias),
        )),
    };
  };
  const principal = construir();
  const orden = expresionDeOrden(principal.dimensiones, opciones.orden);
  // El programa primero: con uno solo no cambia el orden, y con varios cada programa queda junto.
  const consulta = aplicarPagina(principal.consulta.$dynamic().orderBy(asc(deals.programId), ...(orden ? [orden] : [])), opciones.pagina);
  const [filas, total] = await Promise.all([consulta, totalDeConsulta(db, construir().consulta)]);
  return { filas, total };
}
