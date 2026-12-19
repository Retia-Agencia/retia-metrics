import { corteSinElCanalMeta } from "@/lib/pauta/corte-de-pauta";
import { idsDeDealsDelCorte } from "@/lib/queries/deals-del-corte-de-pauta";
import type { CortePauta } from "@/lib/queries/atribucion-de-pauta";
import { saldosDeDeals } from "@/lib/queries/saldo";
import { dineroDeUnaVenta, dineroDeVentas, type DineroDeVentas } from "@/lib/queries/dinero-de-ventas";
import { and, asc, desc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db as dbDeLaApp } from "@/lib/db";
import { citaPorVenirDeDealAbierto, noAsistio, noAsistioSql, ocurrio, ocurrioSql } from "@/lib/deals/resultados-de-llamada";
import { citaMarcadaConfirmadaSql } from "@/lib/deals/confirmacion-de-cita";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { esAdministrador, veEquipoComercial, veTableroDelPrograma, type Rol } from "@/lib/auth/roles";
import { dealVisiblePara, type AlcanceDeals } from "@/lib/auth/alcance-deals";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { calls, deals, definicionCitas, dealEtapaHistorial, leads, piezas, sources, submissions, users } from "@/lib/db/schema";
import { cajaConMonedaDelPrograma, claveDeAlcance, lineasVendidasDelRango, ventasDelRangoConValor, type Alcance, type CajaPorMoneda, type LineaVendidaDelRango, type Rango } from "@/lib/queries/dashboard";
import { claveCloserSql, claveDeCloser, etiquetaDeCloserSql } from "@/lib/closers/identidad";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { atendidaSinGrain } from "@/lib/queries/sin-grain";
import { conAbonoVigente, conLlamadaSinGrain, filtroAtendidos, filtroPerdidosConPagos, sinValorVendido } from "@/lib/queries/banderas-del-pulso";
import {
  fechaAnclaAgendaCreada, fechaAnclaCall, fechaAnclaDealCreado, fechaAnclaEnvio, fechaAnclaLead, filtroAgendasCreadas,
  closerDelMovimiento, citaDebida, citaDebidaSinMarcar, citaNiCanceladaNiReagendada, dealsDelArea, filtroCierres, filtroCortesias, filtroDealsCreados, filtroDealsDesde, filtroDealsDesdeQueAgendaron, filtroDealsQueAgendaron, type OrigenDeDeal, filtroLeads, filtroLlamadas, llamadaOcurrio, porClaveDeDeal,
  movimientosDeCaja, sumaDeCaja, usuarioDelMovimiento, type MovimientosDeCaja,
  primerosMovimientosDeVenta, ventasConDiaEn, filtroNoShows, citaVencidaSinResultado, filtroAgendasFuturas,
} from "@/lib/queries/metricas-filtros";
import { diaEnBogota } from "@/lib/queries/hechos/fechas";
import { grupoDeCitas, miembrosDe, pendientesDe } from "@/lib/queries/tasas-del-grupo";
import {
  CLAVE_SIN_DUENO,
  esMetricaDeEmbudo,
  leerEmbudoConMiembros,
  miembrosDeLaCifra,
  type MetricaDeEmbudo,
} from "@/lib/queries/embudo-con-filas";
import { filtroDeEnvios } from "@/lib/queries/hechos/envio";
import { idsDelDealDeLaPersona } from "@/lib/queries/deal-de-la-persona";
import {
  esMetricaDeEmbudoFormulario,
  noAgendaronDelFormulario,
  type MetricaDeEmbudoFormulario,
} from "@/lib/queries/embudo-formulario";
import { condicionesDeFiltros } from "@/lib/queries/hechos/consultar";
import { dimensionesDeOrigen } from "@/lib/queries/hechos/origen";
import { categoriaUtmSql, piezaDesconocidaSql } from "@/lib/atribucion/canal-sql";
import { categoriaDeUtm } from "@/lib/atribucion/canal";
import { cargarEscalera, ESCALONES_QUE_PAGARON, GRUPOS_DE_VENTA, esEscalon, esGrupoDeCierre, filtrarEscalera, type Escalon, type EnvioDeOrigen } from "@/lib/queries/escalera";
import { utmsDeLaProyeccion } from "@/lib/atribucion/utm-del-envio";
import { cargarRoasDePauta, filtrarEnviosDePauta, type NivelPauta, type PasoPauta } from "@/lib/queries/roas-de-pauta";
import { diasEntre } from "@/lib/dias-habiles";
import { cartera, TRAMOS_POR_COBRAR, tramoPorCobrar } from "@/lib/queries/cartera";
import { compromisosVerbales, TRAMOS_DE_COMPROMISO, tramoDeCompromiso } from "@/lib/queries/compromisos-verbales";
import { criterioDeCloserDeLista } from "@/lib/metricas/registro";
import { fechaDeInstanteEnBogota } from "@/lib/format";
import type { TipoDeCita } from "@/lib/deals/tipo-de-cita";
import {
  cargarEmbudoComercial,
  esMetricaDelEmbudoComercial,
  type AreaEmbudoComercial,
  type MetricaDelEmbudoComercial,
  type OrigenEmbudoComercial,
  type PasoEmbudoComercial,
} from "@/lib/queries/embudo-comercial";
import type { FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";

export type Metrica =
  | "caja"
  | "agendas"
  | "canceladas"
  | "citas_debidas"
  | "citas_sin_marcar"
  | "shows"
  | "no_shows"
  | "shows_sin_grain"
  | "cierres"
  | "skus_vendidos"
  | "cortesias"
  | "leads"
  | "deals_creados"
  | "deals_por_dueno"
  | "deals_que_agendaron"
  | "deals_desde_completo"
  | "deals_desde_parcial"
  | "completos_que_agendaron"
  | "parciales_que_agendaron"
  | "agendas_creadas"
  | "registros"
  | "agendas_futuras"
  | "contratado"
  | "sin_resultado"
  | "atendidos_sin_valor"
  | "atendidos_sin_grain"
  | "perdidos_con_pagos"
  | MetricaDeFotoDeCartera
  | MetricaDeGrupo
  | MetricaDeEmbudo
  | MetricaDeEmbudoFormulario
  | MetricaDelEmbudoComercial
  | "pauta_meta"
  | "escalera";

/**
 * Las listas de las tasas (ADR 0079): deals del grupo de citas, con show, con show vendidos hoy, y
 * sin show (el no-show por semana del ticket 189, la otra mitad del grupo).
 */
const METRICAS_DE_GRUPO = ["grupo_citas", "grupo_shows", "grupo_vendidos", "grupo_sin_show", "grupo_pendientes"] as const;
type MetricaDeGrupo = (typeof METRICAS_DE_GRUPO)[number];
type MetricaSql = Exclude<Metrica, MetricaDeGrupo | MetricaDeEmbudo | MetricaDeEmbudoFormulario | MetricaDelEmbudoComercial | MetricaDeFotoDeCartera | "escalera" | "pauta_meta" | "skus_vendidos">;

/** Las dos fotos de hoy de plata por perseguir: sus deals y tramos salen de `compromisos-verbales.ts` y `cartera.ts`. */
const METRICAS_DE_FOTO_DE_CARTERA = ["compromisos_verbales", "por_cobrar_hoy"] as const;
type MetricaDeFotoDeCartera = (typeof METRICAS_DE_FOTO_DE_CARTERA)[number];

function esMetricaDeFotoDeCartera(metrica: Metrica): metrica is MetricaDeFotoDeCartera {
  return (METRICAS_DE_FOTO_DE_CARTERA as readonly string[]).includes(metrica);
}

function esMetricaDeGrupo(metrica: Metrica): metrica is MetricaDeGrupo {
  return (METRICAS_DE_GRUPO as readonly string[]).includes(metrica);
}

/** Las métricas que no se atribuyen a un closer: con closer no hay cifra ("—"), nunca el programa entero. */
export const METRICAS_SIN_CLOSER: readonly Metrica[] = [
  "leads", "deals_creados", "deals_que_agendaron", "deals_desde_completo", "deals_desde_parcial",
  "completos_que_agendaron", "parciales_que_agendaron", "agendas_creadas", "registros",
  "embudo_comercial_creados", "embudo_comercial_agendaron", "embudo_comercial_shows", "embudo_comercial_compraron",
];
/** Las métricas que son una foto de hoy: el periodo no las acota (las banderas del 191). */
export const METRICAS_FOTO_DE_HOY: readonly Metrica[] = ["atendidos_sin_valor", "atendidos_sin_grain", "perdidos_con_pagos", ...METRICAS_DE_FOTO_DE_CARTERA];
export const TAMANO_PAGINA = 50;
/** Una página de filas: su número (desde 1) y cuántas trae; la pantalla usa `TAMANO_PAGINA`. */
export interface PaginaDeMetrica { numero: number; tamano: number }

function dependeDelReloj(metrica: Metrica): boolean {
  return metrica === "citas_debidas"
    || metrica === "citas_sin_marcar"
    || metrica === "agendas_futuras"
    || metrica === "sin_resultado"
    || metrica === "pauta_meta"
    || metrica === "escalera"
    || esMetricaDeGrupo(metrica)
    || esMetricaDeEmbudo(metrica);
}

/** La misma reja que abre cada lista del Hub, compartida por la página y otros clientes. */
export function capacidadParaMetrica({
  metrica,
  tieneOrigen,
}: {
  metrica: Metrica;
  tieneOrigen: boolean;
}): (rol: Rol | null | undefined) => boolean {
  const esListaDeOrigen = metrica === "registros" || metrica === "agendas_creadas"
    || (metrica === "escalera" && tieneOrigen);
  if (metrica === "pauta_meta" || esListaDeOrigen) return veTableroDelPrograma;
  // Las cuatro listas del embudo comercial abren para pauta con la capacidad del tablero (ADR 0138,
  // enmienda al 0052): su proyección conserva persona y etapa, sin closer, deal ni monto.
  if (esMetricaDelEmbudoComercial(metrica)) return veTableroDelPrograma;
  if (metrica === "no_agendaron") return veEquipoComercial;
  return esAdministrador;
}

export interface FiltrosDeMetrica {
  corte?: CortePauta;
  programId: string | readonly string[];
  rango: Rango;
  /** La clave de identidad del closer (ticket 167): `users.id` o `historico:<texto>`. */
  claveCloser?: string | null;
  moneda?: string;
  /** El filtro de cohorte del Hub (377): acota con `dealEnCiclo` (ADR 0147) el universo de toda métrica con deal. */
  cohorteId?: FiltroDeCohorte;
  nombreDeSku?: string | null;
  skuId?: string | null;
  /**
   * Solo SKUs vendidos y Vendido: las líneas de SKUs que cuentan como cupo, una fila por cupo. Es la lista de toda cifra
   * de cupos (Llevamos, hoy, la semana, el mes, cada SKU). Sin él entra también un 1:1 vendido.
   */
  soloCupo?: boolean;
  /** Mitad opcional del embudo comercial; manual es el deal sin envío de origen. */
  origenDeal?: OrigenEmbudoComercial;
  /** Instante compartido con el Inbox para decidir qué cita ya pasó. */
  ahora?: Date;
  /** Fecha de calendario que entrega hoyEnBogota(), nunca el reloj del navegador. */
  hoy: string;
  /** El paso o la etapa de la cifra en el embudo por etapas; en Deals creados, la etapa de hoy del deal. */
  etapa?: string;
  /** Solo el embudo por etapas (ticket 188): el tramo de "sin dueño por antigüedad". */
  antiguedad?: string;
  /** Solo Compromisos verbales y Por cobrar hoy: el tramo de la foto; sin él, todos. */
  tramo?: string;
  /** Solo registros y agendas creadas: filtros de la misma dimensión que pinta Hub › Origen. */
  source?: string | null;
  medium?: string | null;
  categoria?: "con_utm" | "sin_utm" | "macro" | "pieza_desconocida";
  /** Solo registros (Envíos, 429): completos o parciales; sin él, los dos. */
  tipo?: "completo" | "parcial";
  /** Solo Citas: tipo calculado de cada cita dentro de su deal. */
  tipoDeCita?: TipoDeCita;
  /** Solo Citas: las que el closer marcó como confirmadas (421, la línea «Confirmadas» del panel de Citas). */
  confirmacion?: "confirmada";
  area?: string;
  /** El canal de `FiltroDeDeals`: `null` es «Sin UTM»; ausente no filtra. En registros es el del propio envío. */
  canal?: string | null;
  /** Solo registros y agendas creadas: el `utm_campaign` crudo (Pauta profundiza canal, campaña y contenido). */
  campaign?: string | null;
  /** Solo agendas creadas: lo que paso con la cita. `show` es cualquier resultado que ocurrio. */
  resultado?: "show" | "no_show";
  /** Solo No agendaron: la fecha usada para ordenar la lista. */
  orden?: "envio" | "actividad";
  /** Solo No agendaron: el alcance de deals de quien pide; un closer ve solo los deals que abre (decisión 1 del 561). */
  alcanceDelRol?: AlcanceDeals;
  /** Solo la escalera de conversión (ADR 0109): el escalón y la calidad de la cifra. */
  escalon?: string;
  grupo?: string;
  /** Solo la escalera: ventas de pago completo o parcial. Con los filtros de origen de arriba, reparte las ventas por canal y campaña. */
  pago?: "completo" | "parcial";
  calidad?: string;
  nivel?: NivelPauta;
  idMeta?: string;
  paso?: PasoPauta;
}

/**
 * Los campos de `FiltrosDeMetrica` que entran a la clave de la memoria por solicitud (437). Un llamador puede
 * traer más (la página pasa `origen`, `periodo`, `slug`): no cambian la consulta, así que no separan la lectura.
 * `satisfies` exige los mismos campos que el tipo, ni uno más ni uno menos: un filtro nuevo obliga a decidir aquí.
 */
const CAMPOS_DE_LA_CLAVE = {
  programId: true, rango: true, claveCloser: true, moneda: true, cohorteId: true, nombreDeSku: true, skuId: true, soloCupo: true, origenDeal: true, ahora: true,
  hoy: true, etapa: true, antiguedad: true, tramo: true, source: true, medium: true, categoria: true, tipo: true, tipoDeCita: true, confirmacion: true, area: true, canal: true,
  campaign: true, resultado: true, orden: true, escalon: true, grupo: true, pago: true, calidad: true, nivel: true,
  idMeta: true, paso: true, corte: true, alcanceDelRol: true,
} as const satisfies Record<keyof FiltrosDeMetrica, true>;

/** Solo los filtros que deciden la consulta, sin los vacíos: dos llamadas con la misma consulta dan la misma clave. */
function filtrosDeLaClave(filtros: Partial<FiltrosDeMetrica>): Partial<FiltrosDeMetrica> {
  return Object.fromEntries(
    Object.entries(filtros).filter(([campo, valor]) => campo in CAMPOS_DE_LA_CLAVE && valor !== undefined),
  ) as Partial<FiltrosDeMetrica>;
}

export interface FilaDeMetrica {
  id: string;
  dealId: string | null;
  fecha: string;
  /** Instante de la cita, solo para las filas que salen de calls. */
  citaEn?: Date | null;
  /** Estado crudo de la cita; la UI lo traduce con el vocabulario del dominio. */
  resultado?: string | null;
  closer: string | null;
  /** La clave de identidad del closer (ticket 167): `users.id` o `historico:<texto>`. */
  claveCloser: string;
  etapa: string | null;
  antiguedad: number;
  bucket: string;
  moneda: string | null;
  monto: number | null;
  /** Solo en listas de ventas (369): lo abonado a esa venta, a hoy. `null` si no tiene saldo calculable. */
  recaudado?: number | null;
  /** Solo en listas de ventas (369): lo que falta de esa venta (un sobrepago no resta). */
  porCobrar?: number | null;
  concepto: string | null;
  nota: string | null;
  cantidad: number;
  persona: { nombre: string | null; leadId: string } | null;
  ultimaActividad?: string | null;
  /** Solo durante el agregado de Vendido: ids del grupo para pedir su total al módulo central. */
  dealIds?: string[];
}

interface SubtotalDeMetrica {
  cantidad: number;
  caja: CajaPorMoneda[];
}

export interface ResumenDeMetrica {
  programId: string;
  disponible: boolean;
  subtotal: SubtotalDeMetrica;
  /** Solo en listas de ventas (369): Vendido, Recaudado y Por cobrar de TODAS las ventas de la lista. */
  dinero?: DineroDeVentas;
  /** Solo Por cobrar hoy: deals en Abonado cuyo saldo no se puede calcular. Van aparte: no suman cero ni caen en un tramo. */
  sinSaldoCalculable?: number;
  /** Cruce de las tres dimensiones, agregado en SQL; nunca contiene filas de negocio. */
  grupos: Array<
    Pick<FilaDeMetrica, "closer" | "claveCloser" | "etapa" | "bucket" | "moneda" | "monto" | "cantidad">
    & { dealId?: null; persona?: null }
  >;
}

export interface ListaDeMetrica extends ResumenDeMetrica {
  pagina: number;
  filas: FilaDeMetrica[];
}

/** Quita del resultado todo contexto comercial antes de enviarlo a quien solo ve el tablero. */
export function proyectarParaTablero<T extends ListaDeMetrica>(lista: T, esAdmin: boolean): T {
  if (esAdmin) return lista;
  const ocultar = <F extends object>(fila: F) => ({
    ...fila,
    closer: null,
    claveCloser: null,
    dealId: null,
    persona: null,
    ultimaActividad: null,
  });
  return {
    ...lista,
    filas: lista.filas.map(ocultar),
    grupos: lista.grupos.map(ocultar),
  } as T;
}

/** Pauta conserva nombre y etapa; el contexto comercial solo sale para quien ve el equipo. */
export function proyectarParaPauta<T extends ListaDeMetrica>(lista: T, veEquipo: boolean): T {
  if (veEquipo) return lista;
  const ocultar = <F extends object>(fila: F) => ({ ...fila, closer: null, claveCloser: null,
    dealId: null, monto: null, recaudado: null, porCobrar: null, ultimaActividad: null });
  return { ...lista, dinero: undefined, filas: lista.filas.map(ocultar), grupos: lista.grupos.map(ocultar) } as T;
}

export function proyectarListaSegunRol<T extends ListaDeMetrica>(
  lista: T,
  o: {
    rol: Rol | null | undefined;
    metrica: string;
    esListaDePauta: boolean;
    esListaDeOrigen: boolean;
  },
): T {
  if (o.esListaDePauta || o.esListaDeOrigen) {
    return proyectarParaPauta(lista, veEquipoComercial(o.rol));
  }
  // Las listas del embudo comercial abren para pauta con su proyección: persona y etapa, sin
  // closer, deal ni monto (ADR 0138). Quien ve el equipo conserva la vista comercial.
  if (esMetricaDelEmbudoComercial(o.metrica)) {
    return proyectarParaPauta(lista, veEquipoComercial(o.rol));
  }
  return proyectarParaTablero(
    lista,
    o.metrica === "no_agendaron" ? veEquipoComercial(o.rol) : esAdministrador(o.rol),
  );
}

/**
 * Lo que cambia de una métrica a otra: de qué tabla sale la fila, qué fecha la ancla y
 * de qué columna sale el closer. Todo lo demás (antigüedad, buckets, paginación) es común.
 */
interface FuenteDeMetrica {
  id: SQL | SQL.Aliased | PgColumn;
  fecha: SQL<string>;
  /** El texto visible del closer (etiqueta). */
  columnaCloser: PgColumn | SQL;
  /** La clave de identidad del closer (ticket 167): `users.id` o `historico:<texto>`. */
  claveCloser: SQL<string>;
}

/** Alias del derivado de ventas que une la lista de cierres; la fecha de la fila lo nombra (ADR 0136). */
const VENTAS_DE_LA_LISTA = "ventas_de_la_lista";

/**
 * `caja` es la subconsulta de `movimientosDeCaja` (abonos y devoluciones, 242), solo en la métrica de caja: la lista lee
 * la misma definición que la cifra, así que su suma cuadra con ella.
 */
function fuenteDe(metrica: MetricaSql, caja: MovimientosDeCaja | null): FuenteDeMetrica {
  switch (metrica) {
    case "caja":
      if (!caja) throw new Error("La lista de caja exige sus movimientos (movimientosDeCaja).");
      return {
        id: caja.id,
        fecha: sql<string>`${caja.fecha}`,
        columnaCloser: closerDelMovimiento(caja),
        claveCloser: claveCloserSql(sql`${caja.registradoPorUserId}`, sql`${caja.closerTexto}`),
      };
    case "agendas":
    case "canceladas":
    case "citas_debidas":
    case "citas_sin_marcar":
    case "agendas_futuras":
    case "shows":
    case "no_shows":
    case "shows_sin_grain":
    case "sin_resultado":
      return {
        id: calls.id,
        fecha: fechaAnclaCall(),
        columnaCloser: etiquetaDeCloserSql(),
        claveCloser: claveCloserSql(calls.closerUserId),
      };
    case "leads":
      return {
        id: leads.id,
        fecha: fechaAnclaLead(),
        columnaCloser: etiquetaDeCloserSql(),
        claveCloser: claveCloserSql(users.id, users.closerId),
      };
    case "cierres":
    case "contratado":
      // La fecha de la venta es la de `ventasConDiaEn` (primer pago, ADR 0136): la lista une ese derivado con este alias.
      return {
        id: deals.id,
        fecha: sql<string>`"${sql.raw(VENTAS_DE_LA_LISTA)}"."dia"`,
        columnaCloser: etiquetaDeCloserSql(),
        claveCloser: claveCloserSql(users.id, users.closerId),
      };
    case "cortesias":
      return {
        id: deals.id,
        fecha: diaEnBogota(dealEtapaHistorial.fecha),
        columnaCloser: etiquetaDeCloserSql(),
        claveCloser: claveCloserSql(users.id, users.closerId),
      };
    case "atendidos_sin_valor":
    case "atendidos_sin_grain":
    case "perdidos_con_pagos":
      return {
        id: deals.id,
        fecha: diaEnBogota(deals.createdAt),
        columnaCloser: etiquetaDeCloserSql(),
        claveCloser: claveCloserSql(users.id, users.closerId),
      };
    // El closer es solo contexto (el dueño del deal); solo Deals por dueño se filtra por él.
    case "deals_creados":
    case "deals_por_dueno":
    case "deals_que_agendaron":
    case "deals_desde_completo":
    case "deals_desde_parcial":
    case "completos_que_agendaron":
    case "parciales_que_agendaron":
      return {
        id: deals.id,
        fecha: fechaAnclaDealCreado(),
        columnaCloser: etiquetaDeCloserSql(),
        claveCloser: claveCloserSql(users.id, users.closerId),
      };
    case "agendas_creadas":
      return {
        id: calls.id,
        fecha: fechaAnclaAgendaCreada(),
        columnaCloser: etiquetaDeCloserSql(),
        claveCloser: claveCloserSql(users.id, users.closerId),
      };
    case "registros":
      return {
        id: submissions.id,
        fecha: fechaAnclaEnvio(),
        columnaCloser: etiquetaDeCloserSql(),
        claveCloser: claveCloserSql(users.id, users.closerId),
      };
  }
}

/**
 * Las columnas de la consulta. En el resumen (`pagina === null`) se agrupa en Postgres y
 * las columnas de fila salen nulas: el resumen nunca transfiere filas de negocio.
 */
function camposDe(metrica: MetricaSql, fuente: FuenteDeMetrica, hoy: string, resumen: boolean, caja: MovimientosDeCaja | null) {
  const esCaja = metrica === "caja";
  const esContratado = metrica === "contratado";
  const esLlamada = ["agendas", "canceladas", "citas_debidas", "citas_sin_marcar", "agendas_futuras", "shows", "no_shows", "shows_sin_grain", "sin_resultado", "agendas_creadas"].includes(metrica);
  // Las agendas futuras tienen edad cero; no se inventa un quinto bucket negativo.
  const edad = sql<number>`greatest(0, ${hoy}::date - (${fuente.fecha})::date)`;
  const bucket = sql<string>`case
    when ${edad} <= 7 then '0-7'
    when ${edad} <= 30 then '8-30'
    when ${edad} <= 90 then '31-90'
    else '>90' end`;
  // En el resumen las columnas de fila no existen: salen nulas con el tipo de la fila.
  const nulo = sql<string>`null::text`;
  const persona = resumen
    ? sql<FilaDeMetrica["persona"]>`null::jsonb`
    : sql<FilaDeMetrica["persona"]>`case when ${leads.id} is null then null else jsonb_build_object('nombre', ${leads.nombre}, 'leadId', ${leads.id}) end`;

  let montoDeLaFila = sql<number | null>`null::float8`;
  // Una devolución es su propia fila, con monto negativo y su motivo en la nota (242, ADR 0067).
  if (esCaja && caja) {
    montoDeLaFila = resumen
      ? sql<number | null>`${sumaDeCaja(caja)}`
      : sql<number | null>`${caja.monto}::float8`;
  }
  if (esContratado) {
    montoDeLaFila = resumen
      ? sql<number | null>`null::float8`
      : sql<number | null>`${deals.valorVendidoUsd}::float8`;
  }

  return {
    id: resumen ? nulo : sql<string>`${fuente.id}::text`,
    dealId: resumen ? nulo : sql<string | null>`${deals.id}::text`,
    fecha: resumen ? nulo : sql<string>`${fuente.fecha}::text`,
    citaEn: resumen || !esLlamada ? sql<Date | null>`null::timestamptz` : sql<Date | null>`coalesce(${calls.fechaAgenda}, ${calls.fechaLlamada})`.mapWith(calls.fechaAgenda),
    resultado: resumen || !esLlamada ? nulo : sql<string | null>`${calls.resultado}::text`,
    closer: resumen
      ? sql<string | null>`min(${fuente.columnaCloser})`
      : sql<string | null>`${fuente.columnaCloser}`,
    // La clave de identidad del closer (ticket 167): constante dentro del grupo
    // (se agrupa por ella), asi que `min(...)` en el resumen la deja intacta.
    claveCloser: resumen
      ? sql<string>`min(${fuente.claveCloser})`
      : fuente.claveCloser,
    etapa: sql<string | null>`${deals.etapa}::text`,
    antiguedad: resumen ? sql<number>`0::int` : edad,
    bucket: bucket.as("bucket_antiguedad"),
    moneda: esCaja && caja
      ? sql<string | null>`${caja.moneda}`
      : esContratado
        ? resumen ? sql<string>`min('USD'::text)` : sql<string>`'USD'::text`
        : nulo,
    monto: montoDeLaFila,
    concepto: esCaja && caja && !resumen
      ? sql<string | null>`case when ${caja.tipo} = 'devolucion' then 'Devolución' end`
      : nulo,
    nota: esCaja && caja && !resumen ? sql<string | null>`${caja.nota}` : nulo,
    cantidad: resumen ? sql<number>`count(*)::int` : sql<number>`1::int`,
    dealIds: esContratado && resumen
      ? sql<string[]>`array_remove(array_agg(distinct ${deals.id}), null)`
      : sql<string[]>`array[]::text[]`,
    persona,
  };
}

/**
 * La consulta de cada métrica, con el MISMO filtro que su cifra en el dashboard
 * (`metricas-filtros.ts`). Los joins solo aportan contexto (deal, etapa, closer): son
 * `left join` para no descartar un abono, una llamada o un lead sin deal. `vigente()` va
 * dentro de cada cadena porque el guardián de vigencia la lee cadena por cadena.
 */
function consultaDe(
  metrica: MetricaSql,
  campos: ReturnType<typeof camposDe>,
  alcance: Alcance,
  filtros: FiltrosDeMetrica,
  db: Db,
  idsDelCorte: string[] | undefined,
  caja: MovimientosDeCaja | null,
) {
  switch (metrica) {
    case "caja":
      if (!caja) throw new Error("La lista de caja exige sus movimientos (movimientosDeCaja).");
      // Los joins solo aportan contexto: el universo (y su vigencia) es el de `movimientosDeCaja`, el mismo de la cifra.
      return db
        .select(campos)
        .from(caja)
        .leftJoin(deals, and(eq(deals.id, caja.dealId), eq(deals.programId, alcance.programId), vigente(deals)))
        .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
        .leftJoin(users, usuarioDelMovimiento(caja))
        .where(
          and(
            filtros.moneda ? eq(caja.moneda, filtros.moneda) : undefined,
            incluyendoAnulados(caja),
            vigente(deals),
          ),
        );
    case "agendas":
    case "canceladas":
    case "citas_debidas":
    case "citas_sin_marcar":
    case "shows":
    case "no_shows":
    case "shows_sin_grain":
      return db
        .select(campos)
        .from(calls)
        .leftJoin(deals, and(eq(deals.id, calls.dealId), eq(deals.programId, calls.programId), vigente(deals)))
        .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
        .leftJoin(users, eq(users.id, calls.closerUserId))
        .where(
          and(
            filtroLlamadas({
              ...alcance,
              soloDealsDe: idsDelCorte
                ? { ids: idsDelCorte }
                : filtros.area ? { area: filtros.area } : undefined,
            }, db),
            metrica === "agendas" ? citaNiCanceladaNiReagendada() : undefined,
            metrica === "agendas" && filtros.tipoDeCita ? inArray(
              calls.id,
              db.select({ id: definicionCitas.idDeLaLlamada }).from(definicionCitas)
                .where(eq(definicionCitas.tipo, filtros.tipoDeCita)),
            ) : undefined,
            metrica === "agendas" && filtros.confirmacion ? citaMarcadaConfirmadaSql() : undefined,
            metrica === "citas_debidas" ? citaDebida(filtros.ahora ?? new Date()) : undefined,
            metrica === "citas_sin_marcar" ? citaDebidaSinMarcar(filtros.ahora ?? new Date()) : undefined,
            metrica === "canceladas" ? eq(calls.resultado, "cancelada") : undefined,
            metrica === "shows" ? llamadaOcurrio() : undefined,
            metrica === "no_shows" ? filtroNoShows(alcance, db) : undefined,
            metrica === "shows_sin_grain" ? atendidaSinGrain() : undefined,
            vigente(calls),
            vigente(deals),
          ),
        );
    case "agendas_futuras":
      // El deal se une SIN la vigencia en el join: así un deal anulado queda presente y `vigente`
      // del where lo saca, en vez de convertirlo en una llamada suelta.
      return db
        .select(campos)
        .from(calls)
        .leftJoin(deals, and(eq(deals.id, calls.dealId), eq(deals.programId, calls.programId)))
        .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
        .leftJoin(users, eq(users.id, calls.closerUserId))
        .where(
          and(
            filtroAgendasFuturas(alcance, db, filtros.ahora ?? new Date()),
            vigente(calls),
            vigente(deals),
          ),
        );
    case "sin_resultado":
      return db
        .select(campos)
        .from(calls)
        .innerJoin(deals, and(eq(deals.id, calls.dealId), eq(deals.programId, calls.programId), vigente(deals)))
        .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
        .leftJoin(users, eq(users.id, calls.closerUserId))
        .where(
          and(
            filtroLlamadas(alcance, db),
            citaVencidaSinResultado(filtros.ahora ?? new Date(), "excluir"),
            vigente(calls),
            vigente(deals),
          ),
        );
    case "leads": {
      // Un lead puede tener varias oportunidades históricas. Su contexto es UNA sola:
      // la vigente más reciente, con id como desempate. El lead sigue contando una vez.
      const ultimoDeal = db
        .selectDistinctOn([deals.leadId], { id: deals.id })
        .from(deals)
        .where(and(eq(deals.programId, alcance.programId), vigente(deals)))
        .orderBy(deals.leadId, desc(deals.createdAt), desc(deals.id));
      return db
        .select(campos)
        .from(leads)
        .leftJoin(
          deals,
          and(
            eq(deals.leadId, leads.id),
            eq(deals.programId, leads.programId),
            inArray(deals.id, ultimoDeal),
            vigente(deals),
          ),
        )
        .leftJoin(users, eq(users.id, deals.ownerUserId))
        .where(and(filtroLeads(alcance, db), vigente(deals)));
    }
    case "cierres":
    case "contratado": {
      const ventas = ventasConDiaEn(db, alcance.rango).as(VENTAS_DE_LA_LISTA);
      return db
        .select(campos)
        .from(deals)
        .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
        .leftJoin(users, eq(users.id, deals.ownerUserId))
        .innerJoin(ventas, and(eq(ventas.dealId, deals.id), incluyendoAnulados(ventas)))
        .where(and(
          filtroCierres(alcance, db),
          // La lista de ventas de un área (Pauta, cumplimiento): la misma regla que la cifra de ventas de esa área.
          idsDelCorte ? inArray(deals.id, idsDelCorte) : filtros.area ? inArray(deals.id, dealsDelArea(db, alcance.programId, filtros.area)) : undefined,
          vigente(deals),
        ));
    }
    case "cortesias":
      return db
        .select(campos)
        .from(deals)
        .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
        .leftJoin(users, eq(users.id, deals.ownerUserId))
        .innerJoin(
          dealEtapaHistorial,
          and(
            eq(dealEtapaHistorial.dealId, deals.id),
            inArray(dealEtapaHistorial.id, primerosMovimientosDeVenta(db)),
          ),
        )
        .where(and(filtroCortesias(alcance, db), vigente(deals)));
    case "deals_creados":
    case "deals_por_dueno":
      return db
        .select(campos)
        .from(deals)
        .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
        .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
        .leftJoin(users, eq(users.id, deals.ownerUserId))
        .where(and(
          // Los mismos deals de Deals creados; con closer, los de ese dueño de hoy, y la clave vacía son los sin dueño.
          filtroDealsCreados(metrica === "deals_por_dueno" ? { ...alcance, claveCloser: null } : alcance, db),
          metrica === "deals_por_dueno" ? porClaveDeDeal(alcance.claveCloser) : undefined,
          filtros.etapa ? eq(deals.etapa, filtros.etapa as EtapaDeal) : undefined,
          vigente(deals),
        ));
    case "deals_que_agendaron":
      return db
        .select(campos)
        .from(deals)
        .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
        .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
        .leftJoin(users, eq(users.id, deals.ownerUserId))
        .where(and(filtroDealsQueAgendaron(alcance, db), vigente(deals)));
    case "deals_desde_completo":
    case "deals_desde_parcial":
    case "completos_que_agendaron":
    case "parciales_que_agendaron": {
      const origen: OrigenDeDeal = metrica === "deals_desde_completo" || metrica === "completos_que_agendaron" ? "completo" : "parcial";
      const filtro = metrica === "deals_desde_completo" || metrica === "deals_desde_parcial"
        ? filtroDealsDesde(origen, alcance, db)
        : filtroDealsDesdeQueAgendaron(origen, alcance, db);
      return db
        .select(campos)
        .from(deals)
        .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
        .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
        .leftJoin(users, eq(users.id, deals.ownerUserId))
        .where(and(filtro, vigente(deals)));
    }
    case "agendas_creadas":
      // Una llamada suelta (sin deal) también es una agenda: el join solo aporta contexto.
      return db
        .select(campos)
        .from(calls)
        .leftJoin(deals, and(eq(deals.id, calls.dealId), eq(deals.programId, calls.programId), vigente(deals)))
        .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
        .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
        .leftJoin(users, eq(users.id, deals.ownerUserId))
        .where(and(
          filtroAgendasCreadas(alcance, db),
          idsDelCorte ? inArray(calls.dealId, idsDelCorte) : undefined,
          condicionesDeFiltros({
            ...dimensionesDeOrigen(submissions.id, submissions.utmSource, submissions.utmMedium, calls.programId),
            utm_source: submissions.utmSource,
            utm_medium: submissions.utmMedium,
            campana: submissions.utmCampaign,
            categoria: categoriaUtmSql(),
          }, {
            ...(filtros.source !== undefined ? { utm_source: [filtros.source] } : {}),
            ...(filtros.medium !== undefined ? { utm_medium: [filtros.medium] } : {}),
            ...(filtros.campaign !== undefined ? { campana: [filtros.campaign] } : {}),
            ...(filtros.categoria && filtros.categoria !== "pieza_desconocida" ? { categoria: [filtros.categoria] } : {}),
            ...(filtros.area && !idsDelCorte ? { area: [filtros.area] } : {}),
          }),
          // Sin envío de origen, las columnas UTM llegan nulas y la regla diría "sin_utm"; la tabla de
          // Pauta la pone en su propia fila, así que una categoría pedida exige el envío.
          filtros.categoria ? isNotNull(submissions.id) : undefined,
          filtros.resultado === "no_show" ? noAsistioSql() : undefined,
          filtros.resultado === "show" ? ocurrioSql() : undefined,
          vigente(calls),
          vigente(deals),
        ));
    case "registros":
      return db
        .select(campos)
        .from(submissions)
        .innerJoin(sources, eq(sources.id, submissions.sourceId))
        // El deal de la persona, no el que nació de este envío: uno abierto a mano o desde otro
        // envío también es suyo, y "Sin deal" mentiría (24-oct, medido: 295 de 305 en un programa).
        .leftJoin(deals, and(
          eq(deals.leadId, submissions.leadId),
          eq(deals.programId, sources.programId),
          inArray(deals.id, idsDelDealDeLaPersona(db, alcance.programId)),
          vigente(deals),
        ))
        .leftJoin(leads, and(eq(leads.id, submissions.leadId), eq(leads.programId, sources.programId)))
        .leftJoin(users, eq(users.id, deals.ownerUserId))
        .where(and(
          filtroDeEnvios({
            universo: "completos_y_parciales",
            programId: alcance.programId,
            rango: alcance.rango,
            filtros: {
              ...(filtros.tipo ? { tipo: [filtros.tipo] } : {}),
              ...(filtros.source !== undefined ? { utm_source: [filtros.source] } : {}),
              ...(filtros.medium !== undefined ? { utm_medium: [filtros.medium] } : {}),
              ...(filtros.campaign !== undefined ? { campana: [filtros.campaign] } : {}),
              ...(filtros.categoria && filtros.categoria !== "pieza_desconocida" ? { categoria: [filtros.categoria] } : {}),
              ...(filtros.area ? { area: [filtros.area] } : {}),
              ...(filtros.canal !== undefined ? { canal: [filtros.canal] } : {}),
            },
          }),
          // Envios de contenido con codigo desconocido (ADR 0108): la lista detras de esa cifra.
          filtros.categoria === "pieza_desconocida"
            ? piezaDesconocidaSql(
                db.select({ codigo: sql<string>`lower(${piezas.codigo})` })
                  .from(piezas)
                  .where(and(eq(piezas.programId, alcance.programId), vigente(piezas))),
              )
            : undefined,
          alcance.claveCloser ? sql`false` : undefined,
          vigente(deals),
        ));
    case "atendidos_sin_valor":
    case "atendidos_sin_grain":
      // Las banderas del Pulso (ticket 191): foto de hoy, con el mismo universo que su cifra.
      return db
        .select(campos)
        .from(deals)
        .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
        .leftJoin(users, eq(users.id, deals.ownerUserId))
        .where(and(
          filtroAtendidos(db, alcance),
          metrica === "atendidos_sin_valor" ? sinValorVendido() : conLlamadaSinGrain(db),
          vigente(deals),
        ));
    case "perdidos_con_pagos":
      // Bandera de integridad (ticket 405): Cierre perdido con abonos vigentes, mismo universo que su cifra.
      return db
        .select(campos)
        .from(deals)
        .leftJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
        .leftJoin(users, eq(users.id, deals.ownerUserId))
        .where(and(filtroPerdidosConPagos(db, alcance), conAbonoVigente(db), vigente(deals)));
  }
}

/** Edad y bucket de una fila, con la misma regla que el SQL de `camposDe`. */
function edadYBucket(fecha: string, hoy: string): { antiguedad: number; bucket: string } {
  const antiguedad = Math.max(0, diasEntre(fecha, hoy));
  const bucket = antiguedad <= 7 ? "0-7" : antiguedad <= 30 ? "8-30" : antiguedad <= 90 ? "31-90" : ">90";
  return { antiguedad, bucket };
}

/**
 * Las tres listas de las tasas (ADR 0079, ticket 187): los deals del grupo de citas, los que
 * tuvieron show y los que con show están vendidos hoy. Salen del MISMO módulo que la cifra, así la
 * lista tiene tantas filas como dice la tasa. La pertenencia se decide en memoria (la cohorte de
 * citas), por eso el resumen se agrupa aquí; a esta escala el grupo son cientos de deals.
 */
async function leerMetricaDeGrupo(
  metrica: MetricaDeGrupo,
  alcance: Alcance,
  filtros: FiltrosDeMetrica,
  pagina: PaginaDeMetrica | null,
  db: Db,
): Promise<FilaDeMetrica[]> {
  const grupo = await grupoDeCitas(db, {
    programId: alcance.programId,
    rango: alcance.rango,
    ahora: filtros.ahora ?? new Date(),
    cohorteId: alcance.cohorteId,
    nombreDeSku: alcance.nombreDeSku,
    skuId: alcance.skuId,
    canal: alcance.canal,
    // El grupo de citas de Paid (D-A, tabla semanal de Pauta): la misma lectura que la cifra de esa tabla.
    area: filtros.area === "paid" ? "paid" : undefined,
    corte: filtros.corte,
  });
  const base = metrica === "grupo_pendientes"
    ? pendientesDe(grupo, filtros.claveCloser)
    : miembrosDe(grupo, filtros.claveCloser);
  const miembros = base.filter((m) =>
    metrica === "grupo_citas" ? true
      : metrica === "grupo_shows" ? m.conShow
      : metrica === "grupo_sin_show" ? !m.conShow
      : metrica === "grupo_pendientes" ? true
      : m.conShow && m.vendido,
  );
  const personas = pagina === null ? new Map() : await personasDeDeals(db, alcance.programId, miembros.map((m) => m.dealId));
  return paginarOAgrupar(miembros.map((m) => filaDeDeal(m, filtros.hoy, personas)), pagina);
}

/** Una fila de lista hecha de un deal que se decidió en memoria (grupo de citas o embudo). */
function filaDeDeal(
  m: { dealId: string; fecha: string; closer: string | null; claveCloser: string; etapa: string | null },
  hoy: string,
  personas: ReadonlyMap<string, FilaDeMetrica["persona"]> = new Map(),
): FilaDeMetrica {
  return {
    id: m.dealId,
    dealId: m.dealId,
    fecha: m.fecha,
    closer: m.closer,
    claveCloser: m.claveCloser,
    etapa: m.etapa,
    ...edadYBucket(m.fecha, hoy),
    moneda: null,
    monto: null,
    concepto: null,
    nota: null,
    cantidad: 1,
    persona: personas.get(m.dealId) ?? null,
    ultimaActividad: null,
  };
}

async function leerMetricaNoAgendaron(
  alcance: Alcance,
  filtros: FiltrosDeMetrica,
  pagina: PaginaDeMetrica | null,
  db: Db,
): Promise<FilaDeMetrica[]> {
  const todos = await noAgendaronDelFormulario(db, { programId: alcance.programId, rango: alcance.rango });
  const delAlcance = filtros.alcanceDelRol
    ? todos.filter((miembro) => dealVisiblePara(filtros.alcanceDelRol!, miembro.claveCloser === CLAVE_SIN_DUENO ? null : miembro.claveCloser))
    : todos;
  const miembros = filtros.claveCloser ? delAlcance.filter((miembro) => miembro.claveCloser === filtros.claveCloser) : delAlcance;
  const filas = miembros.map((miembro): FilaDeMetrica => ({
    id: miembro.id,
    dealId: miembro.dealId,
    fecha: miembro.fecha,
    closer: miembro.closer,
    claveCloser: miembro.claveCloser,
    etapa: miembro.etapa,
    ...edadYBucket(miembro.fecha, filtros.hoy),
    moneda: null,
    monto: null,
    concepto: null,
    nota: null,
    cantidad: 1,
    persona: { nombre: miembro.nombre, leadId: miembro.leadId },
    ultimaActividad: miembro.ultimaActividad,
  }));
  filas.sort((a, b) => {
    const campo = filtros.orden === "actividad" ? "ultimaActividad" : "fecha";
    return (a[campo] ?? "").localeCompare(b[campo] ?? "") || a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id);
  });
  return paginarOAgrupar(filas, pagina);
}

function hayFiltroDeOrigen(f: FiltrosDeMetrica): boolean {
  return f.source !== undefined || f.medium !== undefined || f.campaign !== undefined || f.categoria !== undefined;
}

/** El origen de un deal contra los filtros de Pauta, con la MISMA regla de categoria que pinta la tabla. */
function coincideConOrigen(envio: EnvioDeOrigen | null, f: FiltrosDeMetrica): boolean {
  // Un deal sin envio de origen no tiene UTM que filtrar: solo cabe si no se pidio ninguno.
  if (envio === null) return false;
  const u = utmsDeLaProyeccion(envio);
  const d = { source: u.source, medium: u.medium, campaign: u.campaign, content: u.content, term: u.term };
  return (f.source === undefined || d.source === f.source)
    && (f.medium === undefined || d.medium === f.medium)
    && (f.campaign === undefined || d.campaign === f.campaign)
    && (f.categoria === undefined || categoriaDeUtm(d) === f.categoria);
}

/**
 * Las dos fotos de hoy de plata por perseguir: Compromisos verbales (deals por su fecha límite) y Por cobrar hoy (saldo en USD de
 * los deals en Abonado). Cada fila lleva su tramo en `bucket`; el periodo no las mueve.
 */
async function leerFotoDeCartera(
  metrica: MetricaDeFotoDeCartera,
  alcance: Alcance,
  filtros: FiltrosDeMetrica,
  pagina: PaginaDeMetrica | null,
  db: Db,
): Promise<FilaDeMetrica[]> {
  const { programId, cohorteId, nombreDeSku, skuId, canal, claveCloser } = alcance;
  const filtro = { programId, cohorteId, nombreDeSku, skuId, canal, claveCloser };
  const base = { dealId: "", etapa: null, moneda: null, monto: null, concepto: null, nota: null, cantidad: 1, ultimaActividad: null };
  const filas: FilaDeMetrica[] = metrica === "compromisos_verbales"
    ? (await compromisosVerbales(db, filtro)).map((deal): FilaDeMetrica => {
      const tramo = tramoDeCompromiso(deal.fechaLimitePago, filtros.hoy);
      return {
        ...base, id: deal.dealId, dealId: deal.dealId, fecha: deal.fechaLimitePago ?? "", closer: deal.closer, claveCloser: deal.claveCloser,
        etapa: deal.etapa, antiguedad: deal.fechaLimitePago === null ? 0 : Math.max(0, diasEntre(deal.fechaLimitePago, filtros.hoy)),
        bucket: TRAMOS_DE_COMPROMISO.find((t) => t.clave === tramo)!.nombre, persona: { nombre: deal.nombreLead, leadId: deal.leadId },
      };
    })
    : (await cartera(db, filtro, filtros.hoy)).conSaldo.map((deal): FilaDeMetrica => ({
      ...base, id: deal.dealId, dealId: deal.dealId, fecha: deal.fechaLimite ?? "", closer: deal.closer, claveCloser: deal.claveCloser,
      etapa: "ganado_parcial", antiguedad: Math.max(0, deal.diasDeAtraso ?? 0), moneda: deal.moneda, monto: deal.saldo,
      bucket: TRAMOS_POR_COBRAR.find((t) => t.clave === tramoPorCobrar(deal.diasDeAtraso))!.nombre, persona: { nombre: deal.nombreLead, leadId: deal.leadId },
    }));
  const delTramo = filtros.tramo === undefined ? filas : filas.filter((fila) => fila.bucket === nombreDeTramo(metrica, filtros.tramo!));
  // Lo más vencido primero; lo que no tiene fecha, al final.
  delTramo.sort((a, b) => (a.fecha === "") === (b.fecha === "") ? a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id) : a.fecha === "" ? 1 : -1);
  return paginarOAgrupar(delTramo, pagina);
}

/** El catálogo de tramos de una foto de plata por perseguir; `undefined` si la métrica no es una de las dos. */
export function tramosDeLaFoto(metrica: Metrica): readonly { clave: string; nombre: string; vencido?: boolean }[] | undefined {
  return metrica === "compromisos_verbales" ? TRAMOS_DE_COMPROMISO : metrica === "por_cobrar_hoy" ? TRAMOS_POR_COBRAR : undefined;
}

/** El nombre legible de un tramo de la foto, que es la etiqueta con la que sus filas entran al desglose por antigüedad. */
export function nombreDeTramo(metrica: Metrica, clave: string): string | undefined {
  return tramosDeLaFoto(metrica)?.find((tramo) => tramo.clave === clave)?.nombre;
}

/**
 * La lista de la escalera de conversión (ticket 320, ADR 0109): los deals de la cifra, del MISMO
 * cálculo que la pinta (`cargarEscalera`). Sin escalón son todos los del universo del periodo.
 * Un escalón que no existe da una lista vacía, nunca la escalera entera.
 */
async function leerMetricaDeEscalera(
  alcance: Alcance,
  filtros: FiltrosDeMetrica,
  pagina: PaginaDeMetrica | null,
  db: Db,
): Promise<FilaDeMetrica[]> {
  const miembros = await miembrosDeLaEscalera(alcance, filtros, db);
  const personas = pagina === null ? new Map() : await personasDeDeals(db, alcance.programId, miembros.map((m) => m.dealId));
  return paginarOAgrupar(miembros.map((m) => filaDeDeal(m, filtros.hoy, personas)), pagina);
}

/** Los deals de la cifra de la escalera, sin paginar: los comparten la lista y el total de dinero (369). */
async function miembrosDeLaEscalera(alcance: Alcance, filtros: FiltrosDeMetrica, db: Db) {
  const escalon = filtros.escalon;
  if (filtros.grupo !== undefined && !esGrupoDeCierre(filtros.grupo)) return [];
  // Pauta pide grupos de escalones: "ventas" son los cuatro que pagaron y "despues" los que pagaron rapido o tarde.
  const grupo = esGrupoDeCierre(filtros.grupo) ? filtros.grupo : undefined;
  const escalones = grupo !== undefined ? undefined
    : escalon === "ventas" ? ESCALONES_QUE_PAGARON : escalon === "despues" ? (["pago_rapido", "pago_despues"] as const) : undefined;
  // "cita_sin_resultado" no es un escalón: es la marca aparte de la escalera (353).
  const citaSinResultado = escalon === "cita_sin_resultado";
  if (escalon !== undefined && escalones === undefined && !citaSinResultado && !esEscalon(escalon)) return [];
  const cargada = await cargarEscalera(db, alcance, filtros.ahora);
  const delOrigen = hayFiltroDeOrigen(filtros);
  return filtrarEscalera(cargada, {
    escalon: escalones || citaSinResultado ? undefined : (escalon as Escalon | undefined),
    citaSinResultado: citaSinResultado || undefined,
    escalones,
    grupo,
    pago: filtros.pago,
    claveCloser: filtros.claveCloser,
    calidad: filtros.calidad,
    cohorteId: filtros.cohorteId ?? undefined,
  }).filter((deal) => !delOrigen || coincideConOrigen(deal.envio, filtros));
}

function personasDeDeals(db: Db, programId: string, dealIds: readonly string[]) {
  if (dealIds.length === 0) return Promise.resolve(new Map<string, FilaDeMetrica["persona"]>());
  // Dos listas de una misma pantalla suelen compartir deals: una lectura por conjunto de ids (437).
  return unaVezPorSolicitud(db, claveDe("personasDeDeals", programId, [...dealIds]), () => leerPersonasDeDeals(db, programId, dealIds));
}

async function leerPersonasDeDeals(db: Db, programId: string, dealIds: readonly string[]) {
  const filas = await db.select({ dealId: deals.id, nombre: leads.nombre, leadId: leads.id })
    .from(deals)
    .innerJoin(leads, and(eq(leads.id, deals.leadId), eq(leads.programId, deals.programId)))
    .where(and(eq(deals.programId, programId), inArray(deals.id, [...dealIds]), vigente(deals)));
  return new Map(filas.map((fila) => [fila.dealId, { nombre: fila.nombre, leadId: fila.leadId }]));
}

/**
 * Las listas del embudo por etapas (ticket 188): los deals que forman la cifra, del MISMO
 * cálculo que la pinta (`embudo-con-filas.ts`). El dueño filtra igual que en toda lista.
 */
async function leerMetricaDeEmbudo(
  metrica: MetricaDeEmbudo,
  alcance: Alcance,
  filtros: FiltrosDeMetrica,
  pagina: PaginaDeMetrica | null,
  db: Db,
): Promise<FilaDeMetrica[]> {
  const embudo = await leerEmbudoConMiembros(db, alcance, filtros.ahora);
  const miembros = miembrosDeLaCifra(embudo, metrica, filtros, filtros.claveCloser);
  const personas = pagina === null ? new Map() : await personasDeDeals(db, alcance.programId, miembros.map((m) => m.dealId));
  return paginarOAgrupar(miembros.map((m) => filaDeDeal(m, filtros.hoy, personas)), pagina);
}

const PASO_POR_METRICA_COMERCIAL: Readonly<Record<MetricaDelEmbudoComercial, PasoEmbudoComercial>> = {
  embudo_comercial_creados: "creados",
  embudo_comercial_agendaron: "agendaron",
  embudo_comercial_shows: "tuvieron_show",
  embudo_comercial_compraron: "compraron",
};

async function leerMetricaDelEmbudoComercial(
  metrica: MetricaDelEmbudoComercial,
  alcance: Alcance,
  filtros: FiltrosDeMetrica,
  pagina: PaginaDeMetrica | null,
  db: Db,
): Promise<FilaDeMetrica[]> {
  const pasos = await cargarEmbudoComercial(
    db, alcance, filtros.origenDeal, filtros.area as AreaEmbudoComercial | undefined,
  );
  const idsDelPaso = pasos.find((paso) => paso.paso === PASO_POR_METRICA_COMERCIAL[metrica])!.dealIds;
  // El corte de pauta (campaña o anuncio) acota el universo a los deals atribuidos a ese objeto, para
  // que la barra de la tabla por campaña y su lista den la misma cifra (458).
  let ids = idsDelPaso;
  if (filtros.corte) {
    const delCorte = new Set(await idsDeDealsDelCorte(db, alcance.programId, filtros.corte));
    ids = idsDelPaso.filter((id) => delCorte.has(id));
  }
  if (ids.length === 0) return [];
  const filas = await db.select({
    dealId: deals.id,
    fecha: fechaAnclaDealCreado(),
    closer: etiquetaDeCloserSql(),
    claveCloser: claveCloserSql(users.id, users.closerId),
    etapa: deals.etapa,
  })
    .from(deals)
    .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
    .leftJoin(users, eq(users.id, deals.ownerUserId))
    .where(and(eq(deals.programId, alcance.programId), inArray(deals.id, ids), vigente(deals)));
  const personas = pagina === null ? new Map() : await personasDeDeals(db, alcance.programId, ids);
  const miembros = filas
    .map((fila) => filaDeDeal(fila, filtros.hoy, personas))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id));
  return paginarOAgrupar(miembros, pagina);
}

/**
 * Una página de filas ya ordenadas, o (`pagina === null`) el resumen agrupado por closer, etapa
 * y antigüedad, igual que el `GROUP BY` de las métricas SQL.
 */
function paginarOAgrupar(filas: FilaDeMetrica[], pagina: PaginaDeMetrica | null): FilaDeMetrica[] {
  if (pagina !== null) {
    return filas.slice((pagina.numero - 1) * pagina.tamano, pagina.numero * pagina.tamano);
  }
  const grupos = new Map<string, FilaDeMetrica>();
  for (const fila of filas) {
    const clave = `${fila.claveCloser}\u0000${fila.etapa}\u0000${fila.bucket}`;
    const existente = grupos.get(clave);
    if (existente) {
      existente.cantidad += 1;
      if (existente.monto !== null && fila.monto !== null) existente.monto += fila.monto;
    } else grupos.set(clave, { ...fila, id: "", dealId: null, fecha: "", antiguedad: 0, persona: null });
  }
  return [...grupos.values()];
}

/**
 * Lee el resumen (`pagina === null`, agrupado en Postgres) o una página de filas
 * (`limit`/`offset` en Postgres, más antiguas primero). La proyección cambia; el universo no.
 */
async function leerMetrica(
  metrica: Metrica,
  alcance: Alcance,
  filtros: FiltrosDeMetrica,
  pagina: PaginaDeMetrica | null,
  db: Db,
): Promise<FilaDeMetrica[]> {
  if (dependeDelReloj(metrica) && filtros.ahora === undefined) {
    return leerMetricaSinMemoria(metrica, alcance, filtros, pagina, db);
  }
  const filtrosDeClave: Partial<FiltrosDeMetrica> = {
    ...filtros,
    programId: alcance.programId,
    rango: alcance.rango,
    claveCloser: alcance.claveCloser ?? null,
    cohorteId: alcance.cohorteId ?? null,
    nombreDeSku: alcance.nombreDeSku ?? null,
    skuId: alcance.skuId ?? null,
  };
  if (!dependeDelReloj(metrica)) delete filtrosDeClave.ahora;
  const filtrosNormalizados = filtrosDeLaClave(filtrosDeClave);
  return unaVezPorSolicitud(db, claveDe("leerMetrica", metrica, claveDeAlcance(alcance), filtrosNormalizados, pagina), () =>
    leerMetricaSinMemoria(metrica, alcance, filtros, pagina, db));
}

async function leerMetricaSinMemoria(
  metrica: Metrica,
  alcance: Alcance,
  filtros: FiltrosDeMetrica,
  pagina: PaginaDeMetrica | null,
  db: Db,
): Promise<FilaDeMetrica[]> {
  if (metrica === "pauta_meta") return leerMetricaDePauta(alcance, filtros, pagina, db);
  if (metrica === "skus_vendidos" || metrica === "contratado") {
    return leerLineasVendidas(metrica, alcance, filtros, pagina, db);
  }
  if (esMetricaDeGrupo(metrica)) return leerMetricaDeGrupo(metrica, alcance, filtros, pagina, db);
  if (esMetricaDeEmbudo(metrica)) return leerMetricaDeEmbudo(metrica, alcance, filtros, pagina, db);
  if (esMetricaDelEmbudoComercial(metrica)) return leerMetricaDelEmbudoComercial(metrica, alcance, filtros, pagina, db);
  if (esMetricaDeEmbudoFormulario(metrica)) return leerMetricaNoAgendaron(alcance, filtros, pagina, db);
  if (metrica === "escalera") return leerMetricaDeEscalera(alcance, filtros, pagina, db);
  if (esMetricaDeFotoDeCartera(metrica)) return leerFotoDeCartera(metrica, alcance, filtros, pagina, db);
  const resumen = pagina === null;
  const caja = metrica === "caja" ? movimientosDeCaja(alcance, db) : null;
  const fuente = fuenteDe(metrica, caja);
  const campos = camposDe(metrica, fuente, filtros.hoy, resumen, caja);
  const idsDelCorte = filtros.corte && (metrica === "agendas_creadas" || metrica === "cierres"
    || metrica === "agendas" || metrica === "citas_debidas" || metrica === "citas_sin_marcar" || metrica === "shows")
    ? await idsDeDealsDelCorte(db, alcance.programId, filtros.corte) : undefined;
  const consulta = consultaDe(metrica, campos, alcance, filtros, db, idsDelCorte, caja);

  if (resumen) {
    // El alias evita repetir el parámetro de hoy con posiciones distintas: Postgres no
    // considera $1 y $7 la misma expresión al validar un GROUP BY.
    const dimensiones: SQL[] = [
      // Se agrupa por la CLAVE de identidad del closer (ticket 167): asi un mismo
      // closer con cuenta no se parte entre su FK y una fila historica sin FK que
      // trae su texto. El codigo opaco de la lista hashea exactamente esta clave.
      fuente.claveCloser,
      sql`${deals.etapa}`,
      sql`"bucket_antiguedad"`,
    ];
    if (caja) dimensiones.push(sql`${caja.moneda}`);
    return consulta.groupBy(...dimensiones);
  }

  return consulta
    .orderBy(asc(fuente.fecha), asc(fuente.id))
    .limit(pagina.tamano)
    .offset((pagina.numero - 1) * pagina.tamano);
}

async function lineasVendidasDeLaLista(
  alcance: Alcance,
  filtros: FiltrosDeMetrica,
  db: Db,
): Promise<LineaVendidaDelRango[]> {
  const lineas = await lineasVendidasDelRango(alcance, db);
  if (!filtros.area || lineas.length === 0) return lineas;
  const ids = new Set((await dealsLeidosDelArea(db, alcance.programId, filtros.area)).map((fila) => fila.id));
  return lineas.filter((linea) => ids.has(linea.dealId));
}

async function leerLineasVendidas(
  metrica: "skus_vendidos" | "contratado",
  alcance: Alcance,
  filtros: FiltrosDeMetrica,
  pagina: PaginaDeMetrica | null,
  db: Db,
): Promise<FilaDeMetrica[]> {
  const lineas = await lineasVendidasDeLaLista(alcance, filtros, db);
  const ids = [...new Set(lineas.map((linea) => linea.dealId))];
  if (ids.length === 0) return [];
  const personas = pagina === null ? new Map() : await personasDeDeals(db, alcance.programId, ids);
  const filas = lineas.map((linea) => ({
      ...filaDeDeal({
        dealId: linea.dealId, etapa: linea.etapa, closer: linea.closer,
        claveCloser: linea.claveCloser, fecha: linea.dia,
      }, filtros.hoy, personas),
      id: linea.lineaId,
      monto: metrica === "contratado" ? linea.precio : null,
      moneda: metrica === "contratado" ? "USD" : null,
      recaudado: metrica === "contratado" && linea.saldo !== null ? linea.abonado : null,
      porCobrar: metrica === "contratado" && linea.saldo !== null ? Math.max(0, linea.saldo) : null,
      concepto: metrica === "skus_vendidos" ? linea.skuNombre : null,
      nota: metrica === "skus_vendidos" ? linea.skuSlug : null,
    })).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id));
  return paginarOAgrupar(filas, pagina);
}

async function leerMetricaDePauta(
  alcance: Alcance,
  filtros: FiltrosDeMetrica,
  pagina: PaginaDeMetrica | null,
  db: Db,
): Promise<FilaDeMetrica[]> {
  if (!filtros.nivel || !filtros.paso) return [];
  const ahora = filtros.ahora ?? new Date();
  const vista = await cargarRoasDePauta(db, alcance.programId, alcance.rango, filtros.hoy, ahora, alcance.cohorteId ?? null, corteSinElCanalMeta(filtros.corte));
  const envios = filtrarEnviosDePauta(vista.envios, filtros.nivel, filtros.idMeta);
  const filas: FilaDeMetrica[] = [];
  const base = (e: (typeof envios)[number], id: string, fecha: string, dealId: string | null, etapa: string | null): FilaDeMetrica => {
    const antiguedad = Math.max(0, diasEntre(fecha, filtros.hoy));
    return { id, dealId, fecha, closer: null, claveCloser: "", etapa, antiguedad,
      bucket: antiguedad <= 7 ? "0-7" : antiguedad <= 30 ? "8-30" : antiguedad <= 90 ? "31-90" : ">90",
      moneda: null, monto: null, concepto: null, nota: null, cantidad: 1,
      persona: { nombre: e.nombre, leadId: e.leadId }, ultimaActividad: null };
  };
  for (const e of envios) {
    if (filtros.paso === "registro" && e.cuentaComoRegistro) filas.push(base(e, e.envioId, e.diaEnvio, e.dealId, e.etapa));
    else if (filtros.paso === "venta" && e.venta) filas.push(base(e, e.venta.dealId, e.venta.dia, e.venta.dealId, e.venta.etapa));
    else if (filtros.paso !== "venta") for (const c of e.citas) {
      const cabe = filtros.paso === "agenda" || (filtros.paso === "show" && ocurrio(c.resultado))
        || (filtros.paso === "no_show" && noAsistio(c.resultado))
        || (filtros.paso === "pendiente" && citaPorVenirDeDealAbierto(c, { etapa: e.etapa, tieneVenta: e.venta !== null }, ahora));
      if (cabe) filas.push(base(e, c.id, fechaDeInstanteEnBogota(c.fecha), c.dealId, c.etapa));
    }
  }
  filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id));
  await ponerCloserEnPauta(filas, filtros.paso, db);
  return paginarOAgrupar(filas, pagina);
}

/**
 * El closer de cada fila de Pauta: el de la llamada en agenda, show y no show (id = la llamada) y el
 * dueño del deal en registro y venta. Es la misma etiqueta y clave de identidad que usan las demás listas.
 */
async function ponerCloserEnPauta(filas: FilaDeMetrica[], paso: PasoPauta, db: Db): Promise<void> {
  const porLlamada = paso === "agenda" || paso === "show" || paso === "no_show" || paso === "pendiente";
  const llaves = [...new Set(filas.map((f) => (porLlamada ? f.id : f.dealId)).filter((id): id is string => id !== null))];
  if (llaves.length === 0) return;
  const lecturas = porLlamada
    ? await db.select({ llave: calls.id, closer: etiquetaDeCloserSql(), clave: claveCloserSql(calls.closerUserId) })
      .from(calls).leftJoin(users, eq(users.id, calls.closerUserId)).where(and(inArray(calls.id, llaves), vigente(calls)))
    : await db.select({ llave: deals.id, closer: etiquetaDeCloserSql(), clave: claveCloserSql(users.id, users.closerId) })
      .from(deals).leftJoin(users, eq(users.id, deals.ownerUserId)).where(and(inArray(deals.id, llaves), vigente(deals)));
  const porLlave = new Map(lecturas.map((l) => [l.llave, l]));
  for (const fila of filas) {
    const lectura = porLlave.get((porLlamada ? fila.id : fila.dealId) ?? "");
    if (lectura) { fila.closer = lectura.closer; fila.claveCloser = lectura.clave; }
  }
}

function subtotal(grupos: readonly Pick<FilaDeMetrica, "cantidad" | "moneda" | "monto">[]): SubtotalDeMetrica {
  const caja = new Map<string, number>();
  let cantidad = 0;
  for (const grupo of grupos) {
    cantidad += grupo.cantidad;
    if (grupo.moneda !== null && grupo.monto !== null) {
      caja.set(grupo.moneda, (caja.get(grupo.moneda) ?? 0) + grupo.monto);
    }
  }
  return {
    cantidad,
    caja: [...caja].map(([moneda, total]) => ({ moneda, total: Math.round(total * 100) / 100 })),
  };
}

/**
 * ¿La lista lleva dinero? (369): Vendido abre líneas; Ventas y los escalones que pagaron abren deals. Todas llevan
 * las tres columnas (Vendido · Recaudado · Por cobrar) y su total al pie; las demás conservan su columna de siempre.
 */
export function esListaDeVentas(metrica: Metrica, filtros: Pick<FiltrosDeMetrica, "escalon" | "grupo" | "pago"> = {}): boolean {
  if (metrica === "contratado" || metrica === "cierres") return true;
  if (metrica !== "escalera") return false;
  return filtros.pago !== undefined
    || filtros.escalon === "ventas"
    || (ESCALONES_QUE_PAGARON as readonly string[]).includes(filtros.escalon ?? "")
    || GRUPOS_DE_VENTA.some((grupo) => grupo === filtros.grupo);
}

/** Los deals de una lista de ventas, sin paginar: el MISMO universo que la cifra y que la lista. */
async function dealsLeidosDelArea(db: Db, programId: string, area: string) {
  return unaVezPorSolicitud(db, claveDe("dealsLeidosDelArea", programId, area), () =>
    dealsDelArea(db, programId, area));
}

async function dealsDeLaListaDeVentas(metrica: Metrica, alcance: Alcance, filtros: FiltrosDeMetrica, db: Db): Promise<string[]> {
  if (metrica === "escalera") return (await miembrosDeLaEscalera(alcance, filtros, db)).map((m) => m.dealId);
  const ids = (await ventasDelRangoConValor(alcance, db)).map((venta) => venta.dealId);
  if (filtros.corte && metrica === "cierres") {
    const idsDelCorte = new Set(await idsDeDealsDelCorte(db, alcance.programId, filtros.corte));
    return ids.filter((id) => idsDelCorte.has(id));
  }
  if (!filtros.area || ids.length === 0) return ids;
  // El dinero de la lista sale de las MISMAS filas: con área, solo las ventas de esa área.
  const delArea = new Set((await dealsLeidosDelArea(db, alcance.programId, filtros.area)).map((fila) => fila.id));
  return ids.filter((id) => delArea.has(id));
}

/** Una sección por programa: no existe una salida que mezcle sus filas. */
export async function resumenDeMetrica(metrica: Metrica, filtros: FiltrosDeMetrica, db: Db = dbDeLaApp): Promise<ResumenDeMetrica[]> {
  const leer = async () => {
    const programas = typeof filtros.programId === "string" ? [filtros.programId] : [...new Set(filtros.programId)];
    return Promise.all(programas.map(async (programId) => {
      const alcance = { ...filtros, programId };
      const grupos = await leerMetrica(metrica, alcance, filtros, null, db);
      const dinero = metrica === "contratado"
        ? await dineroDeVentasDeLineas(await lineasVendidasDeLaLista(alcance, filtros, db), db)
        : esListaDeVentas(metrica, filtros)
        ? await dineroDeVentas(db, await dealsDeLaListaDeVentas(metrica, alcance, filtros, db))
        : undefined;
      const sinSaldoCalculable = metrica === "por_cobrar_hoy"
        ? (await cartera(db, { programId, cohorteId: alcance.cohorteId, nombreDeSku: alcance.nombreDeSku, skuId: alcance.skuId, canal: alcance.canal, claveCloser: alcance.claveCloser }, filtros.hoy)).sinSaldoCalculable
        : undefined;
      const subtotalSinMonedas = subtotal(grupos);
      // D-3: la lista de «Entró a caja» sin abonos es 0 en la moneda filtrada o, sin filtro, en la del programa, igual que la cifra.
      const subtotalDelResumen = metrica === "caja" ? { ...subtotalSinMonedas, caja: cajaConMonedaDelPrograma(subtotalSinMonedas.caja, filtros.moneda) } : subtotalSinMonedas;
      const subtotalCentralizado = dinero
        ? { ...subtotalDelResumen, caja: [{ moneda: "USD", total: dinero.vendido }] }
        : subtotalDelResumen;
      return {
        programId,
        disponible: !(METRICAS_SIN_CLOSER.includes(metrica) && filtros.claveCloser),
        subtotal: subtotalCentralizado,
        ...(dinero ? { dinero } : {}),
        ...(sinSaldoCalculable === undefined ? {} : { sinSaldoCalculable }),
        grupos: grupos.map(({ closer, claveCloser, etapa, bucket, moneda, monto, cantidad }) => ({
          dealId: null,
          closer,
          claveCloser,
          etapa,
          bucket,
          moneda,
          monto,
          cantidad,
          persona: null,
        })),
      };
    }));
  };
  if (filtros.ahora === undefined && dependeDelReloj(metrica)) return leer();
  return unaVezPorSolicitud(db, claveDe("resumenDeMetrica", metrica, filtrosDeLaClave(filtros)), leer);
}

function dineroDeVentasDeLineas(lineas: readonly LineaVendidaDelRango[], db: Db): Promise<DineroDeVentas> {
  return dineroDeVentas(
    db, lineas.map((linea) => linea.dealId), lineas, { elConjuntoSonLasLineas: true },
  );
}

/**
 * El resumen de una cifra cuyos deals ya se decidieron en memoria (el embudo por etapas, ticket
 * 188): la misma agrupación que `resumenDeMetrica`, sin volver a la base por cada celda.
 */
export function resumenDeDeals(
  programId: string,
  miembros: readonly { dealId: string; fecha: string; closer: string | null; claveCloser: string; etapa: string | null }[],
  hoy: string,
): ResumenDeMetrica {
  const grupos = paginarOAgrupar(miembros.map((m) => filaDeDeal(m, hoy)), null);
  return {
    programId,
    disponible: true,
    subtotal: subtotal(grupos),
    grupos: grupos.map(({ closer, claveCloser, etapa, bucket, moneda, monto, cantidad }) => ({
      dealId: null,
      closer,
      claveCloser,
      etapa,
      bucket,
      moneda,
      monto,
      cantidad,
      persona: null,
    })),
  };
}

/** El total incluye todas las páginas; las filas solo la página pedida, de `tamano` filas (la pantalla, `TAMANO_PAGINA`). */
export async function listaDeMetrica(
  metrica: Metrica,
  filtros: FiltrosDeMetrica,
  pagina = 1,
  db: Db = dbDeLaApp,
  tamano = TAMANO_PAGINA,
): Promise<ListaDeMetrica[]> {
  if (!Number.isSafeInteger(pagina) || pagina < 1 || pagina > 1_000_000) throw new Error("Página inválida");
  if (!Number.isSafeInteger(tamano) || tamano < 1) throw new Error("Tamaño de página inválido");
  const secciones = await resumenDeMetrica(metrica, filtros, db);
  return Promise.all(secciones.map(async (seccion) => ({
    ...seccion,
    pagina,
    filas: await conDineroPorVenta(
      metrica,
      filtros,
      await leerMetrica(metrica, { ...filtros, programId: seccion.programId }, filtros, { numero: pagina, tamano }, db),
      db,
    ),
  })));
}

/** Pone Recaudado y Por cobrar en listas por deal; las líneas de Vendido ya traen su propio saldo (D-23). */
async function conDineroPorVenta(metrica: Metrica, filtros: FiltrosDeMetrica, filas: FilaDeMetrica[], db: Db): Promise<FilaDeMetrica[]> {
  if (!esListaDeVentas(metrica, filtros) || metrica === "contratado") return filas;
  const ids = filas.flatMap((fila) => (fila.dealId ? [fila.dealId] : []));
  const saldos = await saldosDeDeals(db, ids);
  return filas.map((fila) => {
    const dinero = fila.dealId ? dineroDeUnaVenta(saldos.get(fila.dealId)) : null;
    return {
      ...fila,
      monto: dinero?.vendido ?? null,
      moneda: dinero ? "USD" : fila.moneda,
      recaudado: dinero?.recaudado ?? null,
      porCobrar: dinero?.porCobrar ?? null,
    };
  });
}

/** Una línea de un desglose del resumen: la etiqueta, cuántos y, en caja, cuánto por moneda. */
/** Cómo se llama el grupo sin responsable, por el criterio de closer de la lista: si es el dueño del deal, «Sin dueño»; si es quien tomó la llamada o registró el abono, «Sin closer». */
export function sinCloserDe(metrica: Metrica): string {
  return criterioDeCloserDeLista(metrica) === "dueno_del_deal" ? "Sin dueño" : "Sin closer";
}

export interface LineaDeDesglose {
  etiqueta: string;
  cantidad: number;
  caja: CajaPorMoneda[];
}

export interface DesglosesDelResumen {
  porCloser: LineaDeDesglose[];
  porEtapa: LineaDeDesglose[];
  porAntiguedad: LineaDeDesglose[];
}

const ORDEN_DE_BUCKETS = ["0-7", "8-30", "31-90", ">90", ...[...TRAMOS_DE_COMPROMISO, ...TRAMOS_POR_COBRAR].map((tramo) => tramo.nombre)];

/**
 * Parte el resumen en los tres desgloses que pide el ADR 0067 (closer, etapa, antigüedad).
 * El cruce de las tres dimensiones ya viene agregado de Postgres; aquí solo se re-suma en
 * memoria, sin filas de negocio. Cada desglose suma exactamente el subtotal.
 */
export function desglosesDelResumen(
  grupos: ResumenDeMetrica["grupos"],
  nombreDeEtapa: (etapa: string) => string,
  sinCloser: string = "Sin closer",
): DesglosesDelResumen {
  type Grupo = ResumenDeMetrica["grupos"][number];

  /**
   * `claveDe` decide QUÉ se junta y `etiquetaDe` CÓMO se lee. Se separan por el closer:
   * `Ana` y `  ANA  ` son el mismo (ADR 0030) y juntarlos por el texto los partiría en dos.
   */
  function desglosar(claveDe: (grupo: Grupo) => string, etiquetaDe: (grupo: Grupo) => string): LineaDeDesglose[] {
    const porClave = new Map<string, { etiqueta: string; grupos: Grupo[] }>();
    for (const grupo of grupos) {
      const clave = claveDe(grupo);
      const existente = porClave.get(clave);
      if (existente) existente.grupos.push(grupo);
      else porClave.set(clave, { etiqueta: etiquetaDe(grupo), grupos: [grupo] });
    }
    return [...porClave.values()].map(({ etiqueta, grupos: delGrupo }) => {
      const total = subtotal(delGrupo);
      return { etiqueta, cantidad: total.cantidad, caja: total.caja };
    });
  }

  const etiquetaDeCloser = (g: Grupo) => g.closer?.trim() || sinCloser;
  const etiquetaDeEtapa = (g: Grupo) => (g.etapa ? nombreDeEtapa(g.etapa) : "Sin deal");

  const porCantidad = (a: LineaDeDesglose, b: LineaDeDesglose) =>
    b.cantidad - a.cantidad || a.etiqueta.localeCompare(b.etiqueta);

  return {
    porCloser: desglosar((g) => (g.closer ? claveDeCloser(g.closer) : ""), etiquetaDeCloser).sort(porCantidad),
    porEtapa: desglosar(etiquetaDeEtapa, etiquetaDeEtapa).sort(porCantidad),
    porAntiguedad: desglosar((g) => g.bucket, (g) => g.bucket).sort(
      (a, b) => ORDEN_DE_BUCKETS.indexOf(a.etiqueta) - ORDEN_DE_BUCKETS.indexOf(b.etiqueta),
    ),
  };
}
