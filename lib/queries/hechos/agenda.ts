import { fechaAnclaAgendaCreada } from "@/lib/queries/metricas-filtros";
import type { CortePauta } from "@/lib/queries/atribucion-de-pauta";
import { filtrarDealsDelCorte } from "@/lib/queries/deals-del-corte-de-pauta";
import { and, between, eq, inArray, lte, or, sql, type AnyColumn } from "drizzle-orm";
import { calls, cohorts, definicionAgendas, definicionCitas, deals, submissions } from "@/lib/db/schema";
import { TIPOS_DE_PRIMERA_CITA } from "@/lib/deals/tipo-de-cita";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import {
  agrupacionPorCiclo,
  aplicarPagina,
  condicionesDeFiltros,
  expresionDeOrden,
  ordenDeGrupos,
  filtrosEfectivos,
  repartirPorPrograma,
  seleccionarDimensiones,
  totalDeConsulta,
} from "@/lib/queries/hechos/consultar";
import type { AlcanceDeHecho, ConsultaAgrupada, ConsultaDeLista, Filtros, ListaPaginada } from "@/lib/queries/hechos/dimensiones";
import { dimensionesDeFecha } from "@/lib/queries/hechos/fechas";
import { dimensionesDeOrigen } from "@/lib/queries/hechos/origen";
import { llamadaSinDealAnulado } from "@/lib/queries/llamada-sin-deal-anulado";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { columnasUtmDelEnvio } from "@/lib/atribucion/utm-del-envio";
import type { utmsDeLaProyeccion } from "@/lib/atribucion/utm-del-envio";
import { agrupacionPorSku, cohortesDeLinea, condicionDeSkuParaDeal, FILTROS_DE_SKU } from "@/lib/queries/filtros-de-sku";
import { dealEnCiclo, dealIdEnCiclos, type FiltroDeCohorte, cohortesDelFiltro } from "@/lib/queries/deal-en-ciclo";
import { alias } from "drizzle-orm/pg-core";

/** El ciclo al que se abre cada fila al agrupar por cohorte (525 fase 1, `agrupacionPorCiclo`). */
const cicloDelHecho = alias(cohorts, "ciclo_de_la_agenda");

export type DimensionAgenda = "dia" | "semana" | "mes" | "hora" | "area" | "canal" | "cuenta" | "campana" | "utm_source" | "utm_medium" | "utm_content" | "utm_term" | "categoria" | "tiene_envio" | "dueno" | "cohorte" | "etapa";
export type MedidaAgenda = "agendas";

/**
 * LAS AGENDAS LEEN SU DEFINICIÓN ÚNICA (407 fase 2, migración 0160): `crm_definicion.agendas` ya trae la vigencia (llamada y
 * deal no anulados, la llamada suelta sí cuenta), el día de Bogotá de la creación, el origen (área, canal, cuenta, UTM) y el
 * dueño, la cohorte y la etapa del deal. Aquí solo van el filtro de programa, el de SKU, el corte `creadaHasta` y los filtros
 * del llamador. Las vistas del MCP leen la misma definición.
 */
const dimensiones = {
  dia: definicionAgendas.dia,
  semana: definicionAgendas.semana,
  mes: definicionAgendas.mes,
  hora: definicionAgendas.hora,
  area: definicionAgendas.area,
  canal: definicionAgendas.canal,
  cuenta: definicionAgendas.cuenta,
  campana: definicionAgendas.campana,
  utm_source: definicionAgendas.utmSource,
  utm_medium: definicionAgendas.utmMedium,
  utm_content: definicionAgendas.utmContent,
  utm_term: definicionAgendas.utmTerm,
  categoria: definicionAgendas.categoria,
  tiene_envio: definicionAgendas.tieneEnvio,
  dueno: definicionAgendas.dueno,
  cohorte: definicionAgendas.cohorteId,
  etapa: definicionAgendas.etapa,
} as const;

/**
 * Las dos lecturas que siguen sobre las TABLAS (la traza UTM agregada y el predicado de área que otras consultas montan sobre
 * `calls`, `deals` y `submissions`) no pueden leer la vista: usan la misma definición de día y de origen en TypeScript
 * (`fechas.ts` y `origen.ts`, gemelas de `crm_definicion`, comparadas en `tests/mcp-definicionAgendas-unica.test.ts`).
 */
const diaDeCreacion = dimensionesDeFecha(calls.createdAt).dia;
const areaDeTablas = dimensionesDeOrigen(submissions.id, submissions.utmSource, submissions.utmMedium, calls.programId).area;

export interface FilaAgenda {
  callId: string;
  dealId: string | null;
  dia: string;
  semana: string;
  mes: string;
  hora: string;
  horaMinuto: string;
  area: string;
  canal: string | null;
  cuenta: string | null;
  dueno: string | null;
  cohorte: string | null;
  etapa: string | null;
}

type ConsultaAgendaAgrupada<D extends DimensionAgenda> = ConsultaAgrupada<D, D | MedidaAgenda> & {
  creadaHasta?: Date;
  /** D-20: solo la primera cita de cada deal (Agendadas de Pauta). Lo pone `agendasDePauta`, nadie más. */
  soloPrimeraCita?: boolean;
};

type ConsultaAgendaLista<D extends DimensionAgenda> = ConsultaDeLista<D, D | "horaMinuto"> & {
  creadaHasta?: Date;
  soloPrimeraCita?: boolean;
};

export type GrupoDeTrazaDeAgenda = Parameters<typeof utmsDeLaProyeccion>[0] & { agendas: number };

/** Agendas con envío de origen, agregadas en SQL por la tupla UTM que consume el emparejador. */
export async function agruparTrazas(
  db: Db,
  opciones: { programId: string; rango: { desde: string; hasta: string } },
): Promise<GrupoDeTrazaDeAgenda[]> {
  return await db.select({
    ...columnasUtmDelEnvio,
    agendas: sql<number>`count(*)::int`,
  }).from(calls)
    .innerJoin(deals, and(eq(deals.id, calls.dealId), incluyendoAnulados(deals)))
    .innerJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
    .where(and(
      eq(calls.programId, opciones.programId),
      between(diaDeCreacion, opciones.rango.desde, opciones.rango.hasta),
      vigente(calls),
      vigente(deals),
    ))
    .groupBy(...Object.values(columnasUtmDelEnvio));
}

/**
 * D-20 (hub-simple.md): Agendadas de Pauta cuenta solo la primera cita de cada deal, la que compró la pauta. El tipo lo
 * decide `crm_definicion.citas.tipo` (Primera o Setting); una reagenda o un seguimiento ya no suman agendas.
 * `any(array(...))` y no `in (...)`: la vista numera todas las citas con una ventana y, unida con `in`, Postgres la
 * recalculaba por cada agenda (271 veces en una consulta). El arreglo se calcula una sola vez por consulta.
 */
function esPrimeraCitaDelDeal(db: Db, idDeLaLlamada: AnyColumn) {
  const primeras = db.select({ id: definicionCitas.idDeLaLlamada }).from(definicionCitas)
    .where(inArray(definicionCitas.tipo, [...TIPOS_DE_PRIMERA_CITA]));
  return sql`${idDeLaLlamada} = any(array(${primeras}))`;
}

function alcance(db: Db, opciones: AlcanceDeHecho & { filtros?: Filtros<DimensionAgenda>; creadaHasta?: Date; soloPrimeraCita?: boolean }) {
  return and(
    eq(definicionAgendas.programaId, opciones.programId),
    condicionDeSkuParaDeal(db, opciones.programId, definicionAgendas.idDelDeal, opciones.filtrosDeSku, cohortesDeLinea(opciones.filtros?.cohorte)),
    between(definicionAgendas.dia, opciones.rango.desde, opciones.rango.hasta),
    condicionesDeFiltros(dimensiones, opciones.filtros, {
      cohorte: (ids) => dealIdEnCiclos(db, ids, definicionAgendas.idDelDeal),
    }),
    opciones.creadaHasta ? lte(definicionAgendas.creadaEn, opciones.creadaHasta) : undefined,
    opciones.soloPrimeraCita ? esPrimeraCitaDelDeal(db, definicionAgendas.idDeLaLlamada) : undefined,
  );
}

/** Un programa de una lectura de agendas por conjunto (438): su alcance de siempre, con su rango, SKU y filtros. */
export type ProgramaDeAgendas<D extends DimensionAgenda> = AlcanceDeHecho & { filtros?: Filtros<D> };
/** Lo que comparten los programas de una lectura por conjunto: cómo se agrupa, el corte `creadaHasta` y la primera cita. */
type ComunDeAgendas<D extends DimensionAgenda> = Omit<ConsultaAgendaAgrupada<D>, keyof AlcanceDeHecho | "filtros">;
type FilaAgrupada<D extends DimensionAgenda> = Record<D, string | null> & { agendas: number };

/**
 * La consulta agrupada de VARIOS programas (438): el OR del alcance de siempre de cada uno, con su rango, SKU y filtros, y
 * el programa en el select y el group by para repartir las filas. Con un programa es la consulta de siempre.
 */
function consultaAgrupada<D extends DimensionAgenda>(
  db: Db,
  programas: readonly ProgramaDeAgendas<D>[],
  opciones: ComunDeAgendas<D>,
) {
  // Por cohorte, cada agenda abre en cada ciclo de su deal (525 fase 1, `agrupacionPorCiclo`); la lista muestra la derivada.
  const porCiclo = opciones.agruparPor.includes("cohorte" as D);
  const ciclo = agrupacionPorCiclo(db, cicloDelHecho, { id: definicionAgendas.idDelDeal, cohorteDerivada: definicionAgendas.cohorteId },
    definicionAgendas.programaId, porCiclo,
    programas.map((programa) => ({
      programId: programa.programId,
      cohortes: (programa.filtros as Filtros<DimensionAgenda> | undefined)?.cohorte,
    })));
  // Por SKU solo con UN programa (528): la tabla de SKUs es de un programa, y quien agrupa por SKU es una consulta de uno.
  const porSku = programas.length === 1
    ? agrupacionPorSku(db, programas[0].programId, programas[0].filtrosDeSku,
      cohortesDeLinea((programas[0].filtros as Filtros<DimensionAgenda> | undefined)?.cohorte), opciones.agruparPor)
    : null;
  if (!porSku && programas.length !== 1 && opciones.agruparPor.some((nombre) => (FILTROS_DE_SKU as readonly string[]).includes(nombre))) {
    throw new Error("agruparDeProgramas: agrupar por SKU es de un solo programa");
  }
  const deGrupo = { ...(porCiclo ? { ...dimensiones, cohorte: ciclo.columna } : dimensiones), ...porSku?.dimensiones } as typeof dimensiones;
  const elegidas = seleccionarDimensiones(deGrupo, opciones.agruparPor);
  const grupo = [definicionAgendas.programaId, ...porSku?.grupoPrevio ?? [], ...opciones.agruparPor.map((nombre) => deGrupo[nombre])];
  let consulta = db.select({ programId: definicionAgendas.programaId, ...elegidas, agendas: sql<number>`count(*)::int` }).from(definicionAgendas)
    .leftJoin(cicloDelHecho, ciclo.union)
    .where(or(...programas.map((programa) => alcance(db, { ...opciones, ...programa }))))
    .groupBy(...grupo).$dynamic();
  // El SKU se une después del WHERE solo porque la unión es opcional; el SQL sale con el JOIN en su lugar.
  if (porSku) consulta = consulta.innerJoin(porSku.tabla, eq(porSku.tabla.dealId, definicionAgendas.idDelDeal));
  return consulta.orderBy(...ordenDeGrupos({ ...deGrupo, agendas: sql<number>`count(*)::int` }, grupo, opciones.orden));
}

/** Las partes de la clave de memoria de un programa agrupado: las de `agrupar` de un programa, así las dos comparten la lectura. */
function partesDeClaveDeAgrupar<D extends DimensionAgenda>(programa: ProgramaDeAgendas<D>, opciones: ComunDeAgendas<D>): unknown[] {
  return [programa.programId, programa.rango.desde, programa.rango.hasta, opciones.agruparPor, filtrosEfectivos(programa.filtros),
    programa.filtrosDeSku, opciones.orden, opciones.pagina, opciones.creadaHasta, opciones.soloPrimeraCita ?? false];
}

export async function agrupar<D extends DimensionAgenda>(
  db: Db,
  opciones: ConsultaAgendaAgrupada<D>,
): Promise<Array<FilaAgrupada<D>>> {
  return unaVezPorSolicitud(db, claveDe("agruparAgendas", ...partesDeClaveDeAgrupar(opciones, opciones)), async () => repartirPorPrograma([opciones],
    await aplicarPagina(consultaAgrupada(db, [opciones], opciones), opciones.pagina) as Array<FilaAgrupada<D> & { programId: string }>)[0]);
}

/**
 * Las agendas agrupadas de VARIOS programas en una consulta (438), un resultado por programa en el orden pedido. Cada
 * programa queda en la memoria con la clave de `agrupar`: quien lo pida solo después no vuelve a la base. Sin página:
 * una página de filas mezcladas no es la página de ningún programa.
 */
export async function agruparDeProgramas<D extends DimensionAgenda>(
  db: Db,
  opciones: Omit<ComunDeAgendas<D>, "pagina"> & { programas: readonly ProgramaDeAgendas<D>[] },
): Promise<Array<Array<FilaAgrupada<D>>>> {
  // Las filas se reparten por programa: un programa repetido no sabría cuáles son suyas.
  if (new Set(opciones.programas.map((programa) => programa.programId)).size < opciones.programas.length) {
    throw new Error("agruparDeProgramas: cada programa entra una sola vez");
  }
  return unaVezPorElemento(db, opciones.programas, (programa) => claveDe("agruparAgendas", ...partesDeClaveDeAgrupar(programa, opciones)), async (faltantes) =>
    repartirPorPrograma(faltantes, await consultaAgrupada(db, faltantes, opciones) as Array<FilaAgrupada<D> & { programId: string }>));
}

export async function contarGrupos<D extends DimensionAgenda>(db: Db, opciones: ConsultaAgendaAgrupada<D>): Promise<number> {
  return unaVezPorSolicitud(db, claveDe("contarGruposDeAgendas", opciones.programId, opciones.rango.desde,
    opciones.rango.hasta, opciones.agruparPor, filtrosEfectivos(opciones.filtros), opciones.filtrosDeSku, opciones.orden, opciones.creadaHasta,
    opciones.soloPrimeraCita ?? false), () =>
    totalDeConsulta(db, consultaAgrupada(db, [opciones], { ...opciones, pagina: undefined })));
}

export async function listar<D extends DimensionAgenda = DimensionAgenda>(
  db: Db,
  opciones: ConsultaAgendaLista<D>,
): Promise<ListaPaginada<FilaAgenda>> {
  return unaVezPorSolicitud(db, claveDe("listarAgendas", opciones.programId, opciones.rango.desde,
    opciones.rango.hasta, filtrosEfectivos(opciones.filtros), opciones.filtrosDeSku, opciones.orden, opciones.pagina, opciones.creadaHasta,
    opciones.soloPrimeraCita ?? false), () =>
    leerLista(db, opciones));
}

async function leerLista<D extends DimensionAgenda = DimensionAgenda>(
  db: Db,
  opciones: ConsultaAgendaLista<D>,
): Promise<ListaPaginada<FilaAgenda>> {
  const construir = () => db.select({
    callId: definicionAgendas.idDeLaLlamada,
    dealId: definicionAgendas.idDelDeal,
    ...dimensiones,
    horaMinuto: definicionAgendas.horaMinuto,
  }).from(definicionAgendas).where(alcance(db, opciones));
  let consulta = construir().$dynamic();
  const orden = expresionDeOrden({ ...dimensiones, horaMinuto: definicionAgendas.horaMinuto }, opciones.orden);
  if (orden) consulta = consulta.orderBy(orden);
  consulta = aplicarPagina(consulta, opciones.pagina);
  const [filas, total] = await Promise.all([consulta, totalDeConsulta(db, construir())]);
  return { filas, total };
}

/**
 * LAS DOS PREGUNTAS DE AGENDAS (412 F, contrato de unicidad pedido por Mani el 10-nov, ADR 0115 N1).
 * Ninguna otra función escribe el filtro de área para agendas: quien cuente agendas de pauta llama
 * `agendasDePauta` (o `agendasDePautaDeProgramas`, la misma pregunta por conjunto); quien cuente las de una cohorte
 * (todos los orígenes) llama `agendasDeLaCohorte`.
 * `tests/agendas-una-pregunta.test.ts` hace divergir las dos y vigila que el filtro no se escriba fuera.
 */
const AREA_DE_PAUTA: string[] = ["paid"];

function filtrosDeAreaDePauta() {
  return { area: AREA_DE_PAUTA };
}

/** El predicado canónico del área Paid para cualquier lectura de citas. */
export function condicionDeAreaDePauta() {
  return condicionesDeFiltros({ area: areaDeTablas }, filtrosDeAreaDePauta());
}

/** Agendas de área Paid: primeras citas vigentes de cada deal (D-20) creadas en el rango; con `cohorteId` solo las de esa cohorte. */
export async function agendasDePauta<D extends DimensionAgenda = "dia">(
  db: Db,
  opciones: {
    programId: string;
    rango: { desde: string; hasta: string };
    cohorteId?: FiltroDeCohorte;
    creadaHasta?: Date;
    agruparPor?: readonly D[];
  },
): Promise<Array<FilaAgrupada<D>>> {
  return (await agendasDePautaDeProgramas(db, { programas: [opciones], creadaHasta: opciones.creadaHasta, agruparPor: opciones.agruparPor }))[0];
}

/**
 * `agendasDePauta` de VARIOS programas en una consulta (438), un resultado por programa en el orden pedido; cada uno con
 * su rango y su cohorte. Es la misma pregunta: un programa solo da lo mismo que `agendasDePauta`, que es su lista de uno.
 */
export async function agendasDePautaDeProgramas<D extends DimensionAgenda = "dia">(
  db: Db,
  opciones: {
    programas: ReadonlyArray<{ programId: string; rango: { desde: string; hasta: string }; cohorteId?: FiltroDeCohorte }>;
    creadaHasta?: Date;
    agruparPor?: readonly D[];
  },
): Promise<Array<Array<FilaAgrupada<D>>>> {
  return await agruparDeProgramas<D | "area" | "cohorte">(db, {
    programas: opciones.programas.map((programa) => ({
      programId: programa.programId,
      rango: programa.rango,
      filtros: { ...filtrosDeAreaDePauta(), ...(programa.cohorteId ? { cohorte: cohortesDelFiltro(programa.cohorteId) } : {}) } as Filtros<D | "area" | "cohorte">,
    })),
    agruparPor: (opciones.agruparPor ?? ["dia"]) as readonly D[],
    creadaHasta: opciones.creadaHasta,
    soloPrimeraCita: true,
  }) as Array<Array<FilaAgrupada<D>>>;
}

/** Total de agendas de una cohorte, de TODOS los orígenes (la meta de agendas es de la cohorte, no de Paid). */
export async function agendasDeLaCohorte(
  db: Db,
  opciones: { programId: string; rango: { desde: string; hasta: string }; cohorteId: string },
): Promise<number> {
  const filas = await agrupar<"cohorte">(db, {
    programId: opciones.programId,
    rango: opciones.rango,
    agruparPor: [],
    filtros: { cohorte: [opciones.cohorteId] },
  });
  return filas.reduce((total, fila) => total + fila.agendas, 0);
}

/** Lista de las agendas de pauta (la misma pregunta de `agendasDePauta`, fila por fila). */
export async function listarAgendasDePauta(
  db: Db,
  opciones: Omit<ConsultaAgendaLista<"area">, "filtros">,
): Promise<ListaPaginada<FilaAgenda>> {
  return await listar<"area">(db, { ...opciones, filtros: { area: AREA_DE_PAUTA }, soloPrimeraCita: true });
}

/** Las agendas creadas del corte heredan el envío del deal; conserva el ancla y la primera cita (D-20) de agendasDePauta. */
export async function agendasPorDiaDelCorte(db: Db, args: {
  programId: string; desde: string; hasta: string; creadaHasta?: Date; cohorteId?: FiltroDeCohorte; corte: CortePauta;
}) {
  const dia = fechaAnclaAgendaCreada();
  const citas = await db.select({ dia, dealId: deals.id, envioId: deals.submissionOrigenId }).from(calls)
    .innerJoin(deals, and(eq(deals.id, calls.dealId), eq(deals.programId, args.programId), vigente(deals)))
    .where(and(eq(calls.programId, args.programId), vigente(calls), llamadaSinDealAnulado(db),
      between(dia, args.desde, args.hasta),
      args.creadaHasta ? lte(calls.createdAt, args.creadaHasta) : undefined,
      args.cohorteId ? dealEnCiclo(db, args.cohorteId) : undefined,
      esPrimeraCitaDelDeal(db, calls.id)));
  const ids = await filtrarDealsDelCorte(db, args.programId, args.corte,
    citas.map((c) => ({ id: c.dealId, submissionOrigenId: c.envioId })));
  const porDia = new Map<string, number>();
  for (const cita of citas) {
    if (ids.has(cita.dealId)) porDia.set(cita.dia, (porDia.get(cita.dia) ?? 0) + 1);
  }
  return [...porDia].map(([dia, agendas]) => ({ dia, agendas }));
}

export async function agendasDelCorte(db: Db, args: Parameters<typeof agendasPorDiaDelCorte>[1]): Promise<number> {
  return (await agendasPorDiaDelCorte(db, args)).reduce((total, dia) => total + dia.agendas, 0);
}
