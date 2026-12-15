import { and, asc, between, eq, or, sql } from "drizzle-orm";
import { cohorts, deals, submissions } from "@/lib/db/schema";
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
import { alias } from "drizzle-orm/pg-core";

/** El ciclo al que se abre cada fila al agrupar por cohorte (525 fase 1, `agrupacionPorCiclo`). */
const cicloDelHecho = alias(cohorts, "ciclo_de_la_venta");

export type DimensionVenta = "dia" | "semana" | "mes" | "area" | "canal" | "cuenta" | "campana" | "utm_content" | "utm_term" | "dueno" | "cohorte";
export type MedidaVenta = "ventas";

/**
 * El dia de la venta por deal viene de `ventasConDiaEn` (la UNICA definicion de venta, ADR 0024):
 * una fila por deal vendido en el rango, con `vigente(deals)` aplicado dentro. Se une a `deals`
 * —tabla real, con `vigente(deals)` INLINE en el JOIN para el guardian de vigencia— y a su envio
 * de origen para las dimensiones de atribucion. El subconsulta no se correlaciona: es un conjunto
 * cerrado que se une por `dealId` (AGENTS.md).
 */
function fuente(db: Db, rango: { desde: string; hasta: string }) {
  const dias = ventasConDiaEn(db, rango).as("ventas_con_dia");
  const dimensiones = {
    ...dimensionesDeDate(dias.dia),
    ...dimensionesDeOrigen(
      submissions.id,
      submissions.utmSource,
      submissions.utmMedium,
      deals.programId,
    ),
    campana: submissions.utmCampaign,
    utm_content: submissions.utmContent,
    utm_term: submissions.utmTerm,
    dueno: deals.ownerUserId,
    cohorte: deals.cohortId,
  } as const;
  return { dias, dimensiones };
}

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
) {
  const { dias, dimensiones } = fuente(db, opciones.rango);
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

export async function agrupar<D extends DimensionVenta>(
  db: Db,
  opciones: ConsultaAgrupada<D, D | MedidaVenta>,
): Promise<Array<Record<D, string | null> & { ventas: number }>> {
  return unaVezPorSolicitud(db, claveDe("agruparVentas", opciones.programId, opciones.rango.desde,
    opciones.rango.hasta, opciones.agruparPor, filtrosEfectivos(opciones.filtros), opciones.filtrosDeSku, opciones.orden, opciones.pagina), async () =>
    await aplicarPagina(consultaAgrupada(db, opciones), opciones.pagina) as Array<Record<D, string | null> & { ventas: number }>);
}

export async function contarGrupos<D extends DimensionVenta>(db: Db, opciones: ConsultaAgrupada<D, D | MedidaVenta>): Promise<number> {
  return unaVezPorSolicitud(db, claveDe("contarGruposDeVentas", opciones.programId, opciones.rango.desde,
    opciones.rango.hasta, opciones.agruparPor, filtrosEfectivos(opciones.filtros), opciones.filtrosDeSku, opciones.orden), () =>
    totalDeConsulta(db, consultaAgrupada(db, { ...opciones, pagina: undefined })));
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
  const construir = () => {
    const leida = fuente(db, union);
    const { dias, dimensiones } = leida;
    return {
      dimensiones,
      consulta: db.select({ programId: deals.programId, dealId: deals.id, ...dimensiones }).from(dias)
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
