import { and, between, eq, inArray, sql } from "drizzle-orm";
import { cohorts, definicionCitas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import {
  agrupacionPorCiclo,
  aplicarPagina,
  condicionesDeFiltros,
  expresionDeOrden,
  ordenDeGrupos,
  filtrosEfectivos,
  seleccionarDimensiones,
  totalDeConsulta,
} from "@/lib/queries/hechos/consultar";
import type { ConsultaAgrupada, ConsultaDeLista, Filtros, ListaPaginada } from "@/lib/queries/hechos/dimensiones";
import { agrupacionPorSku, cohortesDeLinea, condicionDeSkuParaDeal } from "@/lib/queries/filtros-de-sku";
import { ETIQUETA_DE_RESULTADO } from "@/lib/deals/estado-de-llamada";
import { fueCancelada, fueReagendada } from "@/lib/deals/resultados-de-llamada";
import { TIPOS_DE_CITA } from "@/lib/deals/tipo-de-cita";
import { dealIdEnCiclos } from "@/lib/queries/deal-en-ciclo";
import { alias } from "drizzle-orm/pg-core";

/** El ciclo al que se abre cada fila al agrupar por cohorte (525 fase 1, `agrupacionPorCiclo`). */
const cicloDelHecho = alias(cohorts, "ciclo_de_la_cita");

export type DimensionCita = "dia" | "semana" | "mes" | "area" | "canal" | "cuenta" | "dueno" | "cohorte" | "etapa" | "ocurrio" | "resultado" | "tipo";
export type MedidaCita = "citas" | "shows";

/** Sin cancelada ni reagendada: este hecho no las trae (`cuenta_en_citas`), y ofrecerlas filtraría a cero. */
export const VALORES_DE_RESULTADO_DE_CITA = Object.entries(ETIQUETA_DE_RESULTADO)
  .filter(([valor]) => !fueCancelada(valor) && !fueReagendada(valor))
  .map(([valor, etiqueta]) => ({ valor, etiqueta }));

export const VALORES_DE_TIPO_DE_CITA = Object.entries(TIPOS_DE_CITA).map(([valor, ficha]) => ({ valor, etiqueta: ficha.nombre }));

/**
 * LAS CITAS LEEN SU DEFINICIÓN ÚNICA (407 fase 2, migración 0160): `crm_definicion.citas` ya trae la vigencia (llamada y deal
 * no anulados, la llamada suelta sí cuenta), el día de Bogotá de la agenda, área, canal y cuenta del envío de origen, y si la
 * cita ocurrió. Aquí solo van el filtro de programa, el de SKU y los filtros del llamador. Las vistas del MCP leen la misma.
 */
const dimensiones = {
  dia: definicionCitas.dia,
  semana: definicionCitas.semana,
  mes: definicionCitas.mes,
  area: definicionCitas.area,
  canal: definicionCitas.canal,
  cuenta: definicionCitas.cuenta,
  dueno: definicionCitas.dueno,
  cohorte: definicionCitas.cohorteId,
  etapa: definicionCitas.etapa,
  ocurrio: definicionCitas.ocurrio,
  resultado: definicionCitas.resultado,
  tipo: definicionCitas.tipo,
} as const;

const medidaDeShows = sql<number>`count(*) filter (where ${eq(definicionCitas.ocurrio, "si")})::int`;
const medidaDeCitas = sql<number>`count(*) filter (where ${eq(definicionCitas.cuentaEnCitas, "si")})::int`;

export interface FilaCita {
  callId: string;
  dealId: string | null;
  dia: string;
  semana: string;
  mes: string;
  area: string;
  canal: string | null;
  cuenta: string | null;
  dueno: string | null;
  cohorte: string | null;
  etapa: string | null;
  ocurrio: string;
  resultado: string;
  tipo: string;
}

function alcance(db: Db, opciones: Pick<ConsultaDeLista<DimensionCita, string>, "programId" | "rango" | "filtros" | "filtrosDeSku">) {
  return and(
    eq(definicionCitas.programaId, opciones.programId),
    condicionDeSkuParaDeal(db, opciones.programId, definicionCitas.idDelDeal, opciones.filtrosDeSku,
      cohortesDeLinea((opciones.filtros as Filtros<DimensionCita> | undefined)?.cohorte)),
    between(definicionCitas.dia, opciones.rango.desde, opciones.rango.hasta),
    eq(definicionCitas.cuentaEnCitas, "si"),
    condicionesDeFiltros(dimensiones, opciones.filtros, {
      cohorte: (ids) => dealIdEnCiclos(db, ids, definicionCitas.idDelDeal),
    }),
  );
}

function consultaAgrupada<D extends DimensionCita>(
  db: Db,
  opciones: ConsultaAgrupada<D, D | MedidaCita>,
) {
  // Por cohorte, cada cita abre en cada ciclo de su deal (525 fase 1, `agrupacionPorCiclo`); la lista muestra la derivada.
  const porCiclo = opciones.agruparPor.includes("cohorte" as D);
  const ciclo = agrupacionPorCiclo(db, cicloDelHecho, { id: definicionCitas.idDelDeal, cohorteDerivada: definicionCitas.cohorteId },
    definicionCitas.programaId, porCiclo,
    [{ programId: opciones.programId, cohortes: (opciones.filtros as Filtros<DimensionCita> | undefined)?.cohorte }]);
  const porSku = agrupacionPorSku(db, opciones.programId, opciones.filtrosDeSku,
    cohortesDeLinea((opciones.filtros as Filtros<DimensionCita> | undefined)?.cohorte), opciones.agruparPor);
  const deGrupo = { ...(porCiclo ? { ...dimensiones, cohorte: ciclo.columna } : dimensiones), ...porSku?.dimensiones } as typeof dimensiones;
  const elegidas = seleccionarDimensiones(deGrupo, opciones.agruparPor);
  const grupo = [...porSku?.grupoPrevio ?? [], ...opciones.agruparPor.map((nombre) => deGrupo[nombre])];
  let consulta = db.select({
    ...elegidas,
    citas: medidaDeCitas,
    shows: medidaDeShows,
  }).from(definicionCitas)
    .leftJoin(cicloDelHecho, ciclo.union)
    .where(alcance(db, opciones))
    .groupBy(...grupo).$dynamic();
  // El SKU se une después del WHERE solo porque la unión es opcional; el SQL sale con el JOIN en su lugar.
  if (porSku) consulta = consulta.innerJoin(porSku.tabla, eq(porSku.tabla.dealId, definicionCitas.idDelDeal));
  return consulta.orderBy(...ordenDeGrupos({ ...deGrupo, citas: medidaDeCitas, shows: medidaDeShows }, grupo, opciones.orden));
}

export async function agrupar<D extends DimensionCita>(
  db: Db,
  opciones: ConsultaAgrupada<D, D | MedidaCita>,
): Promise<Array<Record<D, string | null> & { citas: number; shows: number }>> {
  return unaVezPorSolicitud(db, claveDe("agruparCitas", opciones.programId, opciones.rango.desde,
    opciones.rango.hasta, opciones.agruparPor, filtrosEfectivos(opciones.filtros), opciones.filtrosDeSku, opciones.orden, opciones.pagina), async () =>
    await aplicarPagina(consultaAgrupada(db, opciones), opciones.pagina) as Array<Record<D, string | null> & { citas: number; shows: number }>);
}

export async function contarGrupos<D extends DimensionCita>(db: Db, opciones: ConsultaAgrupada<D, D | MedidaCita>): Promise<number> {
  return unaVezPorSolicitud(db, claveDe("contarGruposDeCitas", opciones.programId, opciones.rango.desde,
    opciones.rango.hasta, opciones.agruparPor, filtrosEfectivos(opciones.filtros), opciones.filtrosDeSku, opciones.orden), () =>
    totalDeConsulta(db, consultaAgrupada(db, { ...opciones, pagina: undefined })));
}

export async function listar<D extends DimensionCita = DimensionCita>(
  db: Db,
  opciones: ConsultaDeLista<D, D>,
): Promise<ListaPaginada<FilaCita>> {
  return unaVezPorSolicitud(db, claveDe("listarCitas", opciones.programId, opciones.rango.desde,
    opciones.rango.hasta, filtrosEfectivos(opciones.filtros), opciones.filtrosDeSku, opciones.orden, opciones.pagina), () =>
    leerLista(db, opciones));
}

async function leerLista<D extends DimensionCita = DimensionCita>(
  db: Db,
  opciones: ConsultaDeLista<D, D>,
): Promise<ListaPaginada<FilaCita>> {
  const construir = () => db.select({ callId: definicionCitas.idDeLaLlamada, dealId: definicionCitas.idDelDeal, ...dimensiones }).from(definicionCitas)
    .where(alcance(db, opciones));
  let consulta = construir().$dynamic();
  const orden = expresionDeOrden(dimensiones, opciones.orden);
  if (orden) consulta = consulta.orderBy(orden);
  consulta = aplicarPagina(consulta, opciones.pagina);
  const [filas, total] = await Promise.all([consulta, totalDeConsulta(db, construir())]);
  return { filas, total };
}

/** Cuántas Citas tiene cada uno de estos deals en toda su vida, sin periodo. Un deal sin citas no sale. */
export async function citasPorDeal(db: Db, opciones: { programIds: readonly string[]; dealIds: readonly string[] }): Promise<Map<string, number>> {
  if (opciones.dealIds.length === 0) return new Map();
  const filas = await db.select({ dealId: definicionCitas.idDelDeal, citas: medidaDeCitas }).from(definicionCitas)
    .where(and(inArray(definicionCitas.programaId, [...opciones.programIds]), inArray(definicionCitas.idDelDeal, [...opciones.dealIds])))
    .groupBy(definicionCitas.idDelDeal);
  return new Map(filas.flatMap(({ dealId, citas }) => (dealId ? [[dealId, citas] as const] : [])));
}
