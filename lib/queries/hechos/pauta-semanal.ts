import { ROTULO_COSTO_HISTORICO_NO_DISPONIBLE } from "@/lib/pauta/corte-de-pauta";
import { cierreDelDiaDeBogota } from "@/lib/format";
import { objetoPerteneceAlCorte, type CortePauta } from "@/lib/queries/atribucion-de-pauta";
import { idsDeDealsDelCorte } from "@/lib/queries/deals-del-corte-de-pauta";
import { objetosParaAtribucionDePauta } from "@/lib/queries/objetos-para-atribucion";
import { and, between, count, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { gastoPauta, pautaObjetos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { convertirGasto } from "@/lib/pauta/convertir-gasto";
import { costoPorVenta } from "@/lib/pauta/costo-por-venta";
import { motivoDeGasto } from "@/lib/pauta/cobertura-de-gasto";
import type { Rango } from "@/lib/queries/dashboard";
import { dineroDeConjuntosDeVentas, type DineroDeVentas } from "@/lib/queries/dinero-de-ventas";
import * as agenda from "@/lib/queries/hechos/agenda";
import * as envio from "@/lib/queries/hechos/envio";
import { cuentaDelGasto, cuentasDeProgramas, esGastoPaid, gastoConvertidoDeRangos, NOMBRE_SIN_CUENTA, type VistaGasto } from "@/lib/queries/hechos/gasto";
import { dimensionesDeDate } from "@/lib/queries/hechos/fechas";
import * as venta from "@/lib/queries/hechos/venta";
import { valoresVendidosDeDeals } from "@/lib/queries/saldo";
import { semanasDelRango } from "@/lib/rangos";
import { costoPorAgendaDelCrm, type CostoPorAgendaDelCrm } from "@/lib/queries/hechos/costo-agenda-crm";
import { costoPorAgendaDeVentanas, type CostoPorAgenda } from "@/lib/semaforo/costo-por-agenda";
import { tasasDeRangos, type TasasDelRango } from "@/lib/trm/consultar";
import { diasDelRango } from "@/lib/dias-habiles";
import { nombreCorto, VOCABULARIO_PAUTA_SEMANAL } from "@/lib/vocabulario-metricas";
import { estadoDeCobertura, type RazonConCobertura } from "@/lib/cobertura";
import { cargarRoasDePauta, cargarRoasDeRangos, type RenglonRoas, type VistaRoasDePauta } from "@/lib/queries/roas-de-pauta";
import { showPorCitaDeRangos, type ShowPorCita } from "@/lib/queries/tasa-show-por-cita";
import { ROTULO_PORCENTAJE_DE_SHOW } from "@/lib/hub/explicaciones-de-comercial";
import { claveDe, unaVezPorElemento } from "@/lib/db/por-solicitud";
import { tramosDePlanDeProgramas } from "@/lib/catalogo/plan-inversion";
import { diferenciaContraElPlan, planDelRango, type PlanDelRango, type TramoDePlan } from "@/lib/pauta/plan-de-inversion";
import { type FiltroDeCohorte, cohortesDelFiltro } from "@/lib/queries/deal-en-ciclo";

type BloquePautaSemanal = "general" | "comercial" | "trafico";
/** Las columnas de la tabla: una por semana (lunes a domingo, Bogotá) o una por día (414). */
export type PasoDeTablaDePauta = "semana" | "dia";

/** `?tabla=dia` en la URL; cualquier otro valor es la tabla por semana (un filtro de lectura, no una escritura). */
export function pasoDeTablaDePauta(valor: string | string[] | undefined): PasoDeTablaDePauta {
  return valor === "dia" ? "dia" : "semana";
}
export type UnidadPautaSemanal = "COP" | "USD" | "conteo" | "razon" | "porcentaje";
export type ClavePautaSemanal =
  | "inversion" | "inversion_planeada" | "diferencia_plan" | "agendas" | "costo_agenda_crm" | "ventas" | "cac" | "facturacion" | "vendido_cohorte" | "ventas_cohorte" | "roas" | "profit"
  | "show_por_cita" | "ventas_sobre_llamadas" | "ventas_sobre_citas"
  | "cpm" | "ctr" | "llegada_landing" | "conversion_landing" | "agendas_meta" | "costo_agenda_meta" | "frecuencia";

export interface CoberturaPautaSemanal {
  estado: "ok" | "parcial" | "sin_dato";
  razon: string | null;
}

export interface CeldaPautaSemanal {
  valor: number | null;
  cobertura: CoberturaPautaSemanal;
  /** Desglose que la UI formatea; hoy solo la inversión que no fue agenda ni lanzamiento. */
  otrasCampanasCop?: number;
  /**
   * Las dos partes con que se calculó una razón o una resta, en el orden de la fórmula de su explicación (419):
   * "Con los números de esta cifra". Solo en filas de razón o resta; `null` en una parte = no se tiene.
   */
  partes?: readonly [number | null, number | null];
  /** Una aclaración que no es falta de datos: sale en la explicación de la celda, sin marcarla parcial. */
  nota?: string;
}

export interface CeldasPautaSemanal {
  total: CeldaPautaSemanal;
  /** `porColumna[i]` es la celda de `columnas[i]` de la vista: una semana o un día, según el paso. */
  porColumna: CeldaPautaSemanal[];
}

/** Una cuenta de Meta debajo de su fila (416, «Por cuenta»); `cuentaId` nulo = el gasto cargado a mano. */
export interface SubfilaPautaSemanal {
  cuentaId: string | null;
  nombre: string;
  celdas: CeldasPautaSemanal;
}

export interface FilaPautaSemanal {
  clave: ClavePautaSemanal;
  bloque: BloquePautaSemanal;
  nombre: string;
  unidad: UnidadPautaSemanal;
  celdas: CeldasPautaSemanal;
  /**
   * Solo con «Por cuenta» y solo en las filas de Meta (`CLAVES_POR_CUENTA`): una subfila por cuenta del programa con
   * gasto o agendas en el periodo. En Inversión y Agendas según Meta suman la fila (lo vigila `tests/pauta-por-cuenta`).
   */
  subfilas?: SubfilaPautaSemanal[];
}

/** Las filas que se abren por cuenta (diseño §4.3): lo que Meta da por cuenta. Lo del CRM no tiene cuenta. */
export const CLAVES_POR_CUENTA = [
  "inversion", "inversion_planeada", "diferencia_plan", "agendas_meta", "costo_agenda_meta",
] as const satisfies readonly ClavePautaSemanal[];

export interface PuntoDiarioPautaSemanal {
  dia: string;
  inversionCop: number | null;
  agendas: number;
  /** Las ventas de Paid de ese día, las mismas que suma la celda Ventas (420, la gráfica diaria). */
  ventas: number;
  /** Su valor vendido en USD (`valoresVendidosDeDeals`); una venta sin valor suma 0 y se cuenta aparte. */
  vendidoUsd: number;
  ventasSinValor: number;
}

export interface VistaPautaSemanal {
  paso: PasoDeTablaDePauta;
  /** Por semana, las del rango; por día, cada día del rango hasta hoy (un día que no ha llegado no tiene nada que medir). */
  columnas: Rango[];
  filas: FilaPautaSemanal[];
  /** Serie diaria del mismo universo para la gráfica del contrato 370. */
  dias: PuntoDiarioPautaSemanal[];
}

/** D-11: el corte de semana (lunes) es el de `fechas.ts`, no una copia del `date_trunc`. */
const semanaDelGasto = dimensionesDeDate(gastoPauta.fecha).semana;

type GastoAgrupado = {
  /** `cuentaDelGasto`: la cuenta de Meta del objeto del gasto; nula en el gasto cargado a mano (416). */
  cuentaId: string | null;
  semana: string;
  fecha: string;
  moneda: string;
  filas: number;
  monto: number;
  montoConImpresiones: number;
  impresiones: number | null;
  filasImpresiones: number;
  impresionesConClics: number | null;
  clicsConImpresiones: number | null;
  filasClics: number;
  filasCtr: number;
  clicsConLanding: number | null;
  vistasLanding: number | null;
  vistasConClics: number | null;
  filasLanding: number;
  filasLlegada: number;
  impresionesConAlcance: number | null;
  alcance: number | null;
  filasAlcance: number;
};

type VentaSinValor = { dealId: string; dia: string; semana: string };
type VentaLeida = VentaSinValor & { valor: number | null };
type Conteos = { agendas: number; ventas: number; vendido: number; ventasSinValor: number; registrosPorDia: Array<{ dia: string; envios: number }> };

const OK: CoberturaPautaSemanal = { estado: "ok", razon: null };
const celda = (valor: number | null, cobertura: CoberturaPautaSemanal = OK, otrasCampanasCop?: number): CeldaPautaSemanal =>
  ({ valor, cobertura, ...(otrasCampanasCop !== undefined ? { otrasCampanasCop } : {}) });
/** La celda con las partes de su fórmula; una celda sin valor no las lleva (no hay cuenta que mostrar). */
const conPartes = (c: CeldaPautaSemanal, partes: readonly [number | null, number | null]): CeldaPautaSemanal =>
  c.valor === null ? c : { ...c, partes };
/**
 * Ventas sobre llamadas y sobre citas cuentan las ventas por su fecha de venta y las llamadas o citas del mismo periodo:
 * pueden pasar de 100 %. No se acota; la celda explica por qué (una nota, el dato está completo).
 */
const NOTA_TASA_SOBRE_CIEN = (referencia: "llamadas" | "citas") =>
  `Incluye ventas de ${referencia} de periodos anteriores: la venta cuenta en el periodo del pago, no en el de la ${referencia === "llamadas" ? "llamada" : "cita"}.`;
/** La nota de una tasa de ventas sobre llamadas o citas que pasa de 100 %; null si no pasa. La comparten Pauta y el resumen del MCP. */
export const notaDeTasaSobreCien = (valor: number | null, referencia: "llamadas" | "citas"): string | null =>
  valor !== null && valor > 1 ? NOTA_TASA_SOBRE_CIEN(referencia) : null;
export const conNotaSobreCien = (c: CeldaPautaSemanal, referencia: "llamadas" | "citas"): CeldaPautaSemanal => {
  const nota = notaDeTasaSobreCien(c.valor, referencia);
  return nota ? { ...c, nota } : c;
};
const sinDato = (razon: string): CeldaPautaSemanal => celda(null, { estado: "sin_dato", razon });

function coberturaDeColumnas(filas: number, presentes: number, sinDatoMeta = true): CoberturaPautaSemanal {
  if (filas === 0 || presentes === 0) return { estado: "sin_dato", razon: sinDatoMeta ? "Sin dato de Meta" : "Sin datos" };
  if (presentes < filas) return { estado: "parcial", razon: "Meta no informó todas las filas" };
  return OK;
}

function sumarCampo(filas: readonly GastoAgrupado[], campo: keyof GastoAgrupado): number {
  return filas.reduce((total, fila) => total + Number(fila[campo] ?? 0), 0);
}

/** Convierte filas con la TRM ya leída: `porDia` cubre todos sus días (438: una lectura de TRM para la tabla entera). */
function convertirFilas(
  filas: readonly GastoAgrupado[],
  porDia: ReadonlyMap<string, number>,
  campo: "monto" | "montoConImpresiones",
  destino: "COP" | "USD",
): { valor: number | null; razon: string | null } {
  if (filas.length === 0) return { valor: 0, razon: null };
  const convertido = convertirGasto(
    filas.map((fila) => ({ dia: fila.fecha, monto: fila[campo], moneda: fila.moneda })),
    porDia,
    destino,
  );
  if (convertido.diasSinTrm.length > 0) {
    return { valor: null, razon: `Falta TRM para ${convertido.diasSinTrm.join(", ")}` };
  }
  return { valor: convertido.montos.reduce<number>((total, monto) => total + (monto ?? 0), 0), razon: null };
}

/**
 * Las ventas de Paid de los alcances de un lote (438), uno por programa: la lista por conjunto se recorre por páginas de
 * FILAS (el número de páginas no crece con los programas) y se reparte por programa. Con corte, el alcance no filtra por
 * área y se recorta después a los deals del corte; el valor vendido se lee aparte, una vez para todas las entradas.
 */
async function leerVentasDeAlcances(db: Db, alcances: readonly Plan[]): Promise<VentaSinValor[][]> {
  const programas = alcances.map(({ args, corte }) => ({
    programId: args.programId,
    rango: args.rango,
    filtros: { ...(corte ? {} : { area: ["paid"] }), ...(args.cohorteId ? { cohorte: cohortesDelFiltro(args.cohorteId) } : {}) },
  }));
  const filas: Array<VentaSinValor & { programId: string }> = [];
  const tamano = 500;
  for (let offset = 0; ; offset += tamano) {
    const pagina = await venta.listarDeProgramas<"dia" | "semana" | "area" | "cohorte">(db, {
      programas,
      orden: { campo: "dia", sentido: "asc" },
      pagina: { limite: tamano, offset },
    });
    filas.push(...pagina.filas.map(({ programId, dealId, dia, semana }) => ({ programId, dealId, dia, semana })));
    if (filas.length >= pagina.total) break;
  }
  return alcances.map(({ args, corte }) => {
    const idsDelCorte = corte ? new Set(corte.idsDelCorte) : null;
    return filas.filter((fila) => fila.programId === args.programId && (!idsDelCorte || idsDelCorte.has(fila.dealId)))
      .map(({ dealId, dia, semana }) => ({ dealId, dia, semana }));
  });
}

function enRango(dia: string, rango: Rango): boolean {
  return dia >= rango.desde && dia <= rango.hasta;
}

function conteosDelRango(args: {
  rango: Rango;
  agendas: Array<{ dia: string; agendas: number }>;
  ventas: VentaLeida[];
  registros: Array<{ dia: string; envios: number }>;
  dinero: DineroDeVentas;
}): Conteos {
  const agendas = args.agendas.filter((fila) => enRango(fila.dia, args.rango)).reduce((n, fila) => n + fila.agendas, 0);
  const ventas = args.ventas.filter((fila) => enRango(fila.dia, args.rango));
  return {
    agendas,
    ventas: ventas.length,
    vendido: args.dinero.vendido,
    ventasSinValor: ventas.filter((fila) => fila.valor === null).length,
    registrosPorDia: args.registros.filter((fila) => enRango(fila.dia, args.rango)),
  };
}

function coberturaDeVenta(conteos: Conteos): CoberturaPautaSemanal {
  if (conteos.ventasSinValor === 0) return OK;
  return { estado: "parcial", razon: `${conteos.ventasSinValor} ventas sin valor vendido` };
}

function celdaDeRazonConCobertura(razon: RazonConCobertura, motivoVacio: string): CeldaPautaSemanal {
  const estado = estadoDeCobertura(razon);
  const motivo = razon.motivo ?? ((razon.agendasPendientes ?? 0) > 0
    ? `${razon.agendasPendientes} ${razon.agendasPendientes === 1 ? "agenda pendiente" : "agendas pendientes"}`
    : motivoVacio);
  if (estado === "no_calculable") return sinDato(motivo);
  return celda(razon.valor, estado === "parcial" ? { estado: "parcial", razon: motivo } : OK);
}

/**
 * Conversión de la landing: el numerador cuenta solo los registros de los días en que Meta mandó vistas de la landing
 * (el mismo universo del denominador, como `ctr` y `llegada_landing`). Los registros de un día sin vistas no entran;
 * si los hay, la celda queda parcial y dice cuántos días fueron.
 */
export function registrosConVistas(
  gastos: ReadonlyArray<Pick<GastoAgrupado, "fecha" | "filasLanding">>,
  registrosPorDia: ReadonlyArray<{ dia: string; envios: number }>,
  coberturaDeFilas: CoberturaPautaSemanal,
): { registros: number; cobertura: CoberturaPautaSemanal } {
  const diasConVistas = new Set(gastos.filter((fila) => fila.filasLanding > 0).map((fila) => fila.fecha));
  const sinVistas = registrosPorDia.filter((fila) => fila.envios > 0 && !diasConVistas.has(fila.dia));
  const registros = registrosPorDia.filter((fila) => diasConVistas.has(fila.dia)).reduce((n, fila) => n + fila.envios, 0);
  if (sinVistas.length === 0) return { registros, cobertura: coberturaDeFilas };
  const dias = new Set(sinVistas.map((fila) => fila.dia)).size;
  return { registros, cobertura: { estado: "parcial", razon: `${dias} ${dias === 1 ? "día" : "días"} sin vistas de Meta` } };
}

/**
 * Inversión planeada y Diferencia contra el plan (417), a partir de la celda Inversión que ya se pinta y del plan de la
 * misma columna: la diferencia resta las DOS cifras que se ven, así se puede comprobar a mano.
 */
function celdasDelPlan(inversion: CeldaPautaSemanal, planeada: PlanDelRango): Pick<Record<ClavePautaSemanal, CeldaPautaSemanal>, "inversion_planeada" | "diferencia_plan"> {
  const diferencia = diferenciaContraElPlan({ valor: inversion.valor, razon: inversion.cobertura.razon }, planeada);
  return {
    inversion_planeada: planeada.valor === null ? sinDato(planeada.razon) : celda(planeada.valor),
    diferencia_plan: diferencia.valor === null ? sinDato(diferencia.razon) : conPartes(celda(diferencia.valor), diferencia.partes!),
  };
}

/** El plan de una columna según el corte: el plan es por cuenta, así que solo se mide sin corte o cortando a una cuenta. */
function planDeLaColumna(
  rango: Rango,
  hoy: string,
  tramos: readonly TramoDePlan[],
  gastos: readonly GastoAgrupado[],
  porDia: ReadonlyMap<string, number>,
  corte: CortePauta | null | undefined,
): PlanDelRango {
  if (corte && corte.nivel !== "cuenta_meta") {
    return { valor: null, razon: "El plan es por cuenta de Meta: no se compara con un canal, una campaña, un conjunto o un anuncio" };
  }
  return planDelRango({
    rango,
    hoy,
    tramos: corte ? tramos.filter((t) => t.cuentaId === corte.id) : tramos,
    gastos: gastos.map((g) => ({ cuentaId: g.cuentaId, fecha: g.fecha, monto: g.monto })),
    pesosPorDolar: porDia,
  });
}

function celdasDelRango(
  porDia: ReadonlyMap<string, number>,
  rango: Rango,
  gastos: readonly GastoAgrupado[],
  conteos: Conteos,
  gastoUsd: VistaGasto | null,
  costoMeta: CostoPorAgenda | null,
  costoCrm: CostoPorAgendaDelCrm | null,
  showPorCita: ShowPorCita,
  roasDeCohorte: RenglonRoas | null,
  corte: CortePauta | null | undefined,
  planeada: PlanDelRango,
): Record<ClavePautaSemanal, CeldaPautaSemanal> {
  const filasGasto = gastos.reduce((n, fila) => n + fila.filas, 0);
  const inversionCop = convertirFilas(gastos, porDia, "monto", "COP");
  const gastoCpmCop = convertirFilas(gastos.filter((fila) => fila.filasImpresiones > 0), porDia, "montoConImpresiones", "COP");
  const otrasCampanasCop = inversionCop.valor === null ? undefined : costoCrm?.gastoOtras;
  const inversionUsd = corte ? convertirFilas(gastos, porDia, "monto", "USD") : null;
  const coberturaVenta = coberturaDeVenta(conteos);
  const razonGasto = !gastoUsd ? "Sin gasto de Meta para este corte"
    : gastoUsd.diasSinTrm.length > 0 ? `Falta TRM para ${gastoUsd.diasSinTrm.join(", ")}`
    : motivoDeGasto(gastoUsd.cobertura);
  const impresiones = sumarCampo(gastos, "impresiones");
  const presentesImpresiones = sumarCampo(gastos, "filasImpresiones");
  const clicsConImpresiones = sumarCampo(gastos, "clicsConImpresiones");
  const impresionesConClics = sumarCampo(gastos, "impresionesConClics");
  const landing = sumarCampo(gastos, "vistasLanding");
  const vistasConClics = sumarCampo(gastos, "vistasConClics");
  const clicsConLanding = sumarCampo(gastos, "clicsConLanding");
  const presentesLanding = sumarCampo(gastos, "filasLanding");
  const alcance = sumarCampo(gastos, "alcance");
  const impresionesConAlcance = sumarCampo(gastos, "impresionesConAlcance");
  const presentesAlcance = sumarCampo(gastos, "filasAlcance");
  const coberturaImpresiones = coberturaDeColumnas(filasGasto, presentesImpresiones);
  const coberturaCtr = coberturaDeColumnas(filasGasto, sumarCampo(gastos, "filasCtr"));
  const coberturaLanding = coberturaDeColumnas(filasGasto, sumarCampo(gastos, "filasLlegada"));
  const conversion = registrosConVistas(gastos, conteos.registrosPorDia, coberturaDeColumnas(filasGasto, presentesLanding));
  const costoCobertura = costoMeta?.costoCobertura;
  const costoMetaCelda = !costoMeta || !costoCobertura ? sinDato(ROTULO_COSTO_HISTORICO_NO_DISPONIBLE) : costoCobertura.valor === null
    ? sinDato(costoCobertura.motivo ?? (costoMeta.agendasMeta === 0 ? "Sin agendas según Meta" : "Sin gasto de agenda"))
    : conPartes(celda(costoCobertura.valor, costoCobertura.faltan > 0
      ? { estado: "parcial", razon: costoCobertura.motivo }
      : OK), [costoMeta.gasto, costoMeta.agendasMeta]);

  const inversion = filasGasto === 0
    ? sinDato(razonGasto)
    : inversionCop.valor === null
    ? sinDato(inversionCop.razon ?? "No se puede convertir la inversión")
    : celda(inversionCop.valor, OK, otrasCampanasCop);
  // Costo por venta (415): las MISMAS dos cifras que pintan las celdas Inversión y Ventas de este rango.
  const cac = costoPorVenta({ inversionCop: inversion.valor, motivoSinInversion: inversion.cobertura.razon, ventas: conteos.ventas });

  return {
    inversion,
    ...celdasDelPlan(inversion, planeada),
    agendas: celda(conteos.agendas),
    costo_agenda_crm: !costoCrm ? sinDato(ROTULO_COSTO_HISTORICO_NO_DISPONIBLE) : costoCrm.costo.valor === null
      ? sinDato(costoCrm.costo.motivo ?? (costoCrm.agendasCrm === 0 ? "Sin agendas del CRM en el periodo" : "Sin gasto de agenda"))
      : conPartes(celda(costoCrm.costo.valor, costoCrm.costo.faltan > 0
        ? { estado: "parcial", razon: costoCrm.costo.motivo }
        : OK), [costoCrm.gasto, costoCrm.agendasCrm]),
    ventas: celda(conteos.ventas),
    cac: cac.valor === null
      ? sinDato(cac.motivo ?? "Faltan datos para calcularlo")
      : conPartes(celda(cac.valor), [inversion.valor, conteos.ventas]),
    facturacion: celda(conteos.vendido, coberturaVenta),
    // D-2: el numerador del ROAS (y del Profit) a la vista, de la MISMA lectura que el ROAS: ROAS = esta fila ÷ gasto en USD.
    vendido_cohorte: roasDeCohorte
      ? celda(roasDeCohorte.valorVendidoUsd, roasDeCohorte.sinValorVendido > 0
        ? { estado: "parcial", razon: `${roasDeCohorte.sinValorVendido} ventas sin valor vendido` } : OK)
      : sinDato("Vendido por cohorte no disponible"),
    ventas_cohorte: roasDeCohorte ? celda(roasDeCohorte.ventas) : sinDato("Ventas por cohorte no disponibles"),
    roas: roasDeCohorte
      ? conPartes(celdaDeRazonConCobertura(roasDeCohorte.roas, "Sin datos para calcular ROAS"), [roasDeCohorte.valorVendidoUsd, roasDeCohorte.gastoUsd])
      : sinDato("ROAS por cohorte no disponible"),
    profit: corte && filasGasto === 0 ? sinDato(razonGasto)
      : inversionUsd?.razon ? sinDato(inversionUsd.razon)
      : corte && roasDeCohorte?.sinValorVendido ? sinDato("Falta el valor vendido de parte de las ventas")
      : roasDeCohorte
      ? (() => {
        const base = celdaDeRazonConCobertura(roasDeCohorte.roas, "Sin datos para calcular profit");
        return base.valor === null
          ? base
          : conPartes(celda(roasDeCohorte.valorVendidoUsd - (roasDeCohorte.gastoUsd ?? 0), base.cobertura), [roasDeCohorte.valorVendidoUsd, roasDeCohorte.gastoUsd ?? 0]);
      })()
      : sinDato("Profit por cohorte no disponible"),
    show_por_cita: conPartes(
      showPorCita.porcentaje === null
        ? sinDato(showPorCita.citasQueYaDebianOcurrir === 0
          ? "Sin citas de Paid que ya debían ocurrir"
          : "Todas las citas de Paid debidas siguen sin resultado")
        : celda(showPorCita.porcentaje, showPorCita.sinMarcar > 0
          ? { estado: "parcial", razon: `${showPorCita.sinMarcar} sin resultado` }
          : OK),
      [showPorCita.realizadas, showPorCita.citasQueYaDebianOcurrir],
    ),
    ventas_sobre_llamadas: conNotaSobreCien(conPartes(
      showPorCita.realizadas === 0
        ? sinDato(showPorCita.citasQueYaDebianOcurrir > 0 && showPorCita.sinMarcar === showPorCita.citasQueYaDebianOcurrir
          ? "Todas las citas de Paid debidas siguen sin resultado"
          : "Sin llamadas realizadas de Paid en el periodo")
        // Su denominador depende del resultado de la cita: misma cobertura que show_por_cita.
        : celda(conteos.ventas / showPorCita.realizadas, showPorCita.sinMarcar > 0
          ? { estado: "parcial", razon: `${showPorCita.sinMarcar} sin resultado` }
          : OK),
      [conteos.ventas, showPorCita.realizadas],
    ), "llamadas"),
    ventas_sobre_citas: conNotaSobreCien(conPartes(
      showPorCita.citasDelDia === 0
        ? sinDato("Sin citas de Paid en el periodo")
        : celda(conteos.ventas / showPorCita.citasDelDia),
      [conteos.ventas, showPorCita.citasDelDia],
    ), "citas"),
    cpm: filasGasto === 0
      ? sinDato(razonGasto)
      : gastoCpmCop.valor === null || impresiones === 0
      ? sinDato(gastoCpmCop.razon ?? "Sin dato de Meta")
      : conPartes(celda(gastoCpmCop.valor / impresiones * 1_000, coberturaImpresiones), [gastoCpmCop.valor, impresiones]),
    ctr: impresionesConClics === 0
      ? sinDato("Sin dato de Meta")
      : conPartes(celda(clicsConImpresiones / impresionesConClics, coberturaCtr), [clicsConImpresiones, impresionesConClics]),
    llegada_landing: clicsConLanding === 0
      ? sinDato("Sin dato de Meta")
      : conPartes(celda(vistasConClics / clicsConLanding, coberturaLanding), [vistasConClics, clicsConLanding]),
    conversion_landing: landing === 0
      ? sinDato("Sin dato de Meta")
      : conPartes(celda(conversion.registros / landing, conversion.cobertura), [conversion.registros, landing]),
    agendas_meta: !costoMeta ? sinDato(ROTULO_COSTO_HISTORICO_NO_DISPONIBLE) : costoMeta.agendasMeta === null
      ? sinDato("Sin dato de Meta")
      : filasGasto === 0
      ? sinDato(razonGasto)
      : celda(costoMeta.agendasMeta),
    costo_agenda_meta: costoMetaCelda,
    frecuencia: rango.desde !== rango.hasta
      ? sinDato("Meta no da el alcance de varios días")
      : alcance === 0 || impresionesConAlcance === 0
        ? sinDato("Sin dato de Meta")
        : conPartes(celda(impresionesConAlcance / alcance, coberturaDeColumnas(filasGasto, presentesAlcance)), [impresionesConAlcance, alcance]),
  };
}

const DEFINICION_FILAS: Array<Pick<FilaPautaSemanal, "clave" | "bloque" | "nombre" | "unidad">> = [
  { clave: "inversion", bloque: "general", nombre: VOCABULARIO_PAUTA_SEMANAL.inversion, unidad: "COP" },
  { clave: "inversion_planeada", bloque: "general", nombre: VOCABULARIO_PAUTA_SEMANAL.inversion_planeada, unidad: "COP" },
  { clave: "diferencia_plan", bloque: "general", nombre: VOCABULARIO_PAUTA_SEMANAL.diferencia_plan, unidad: "COP" },
  { clave: "agendas", bloque: "general", nombre: nombreCorto("agendadas"), unidad: "conteo" },
  { clave: "costo_agenda_crm", bloque: "general", nombre: VOCABULARIO_PAUTA_SEMANAL.costo_agenda_crm, unidad: "COP" },
  { clave: "ventas", bloque: "general", nombre: nombreCorto("ventas"), unidad: "conteo" },
  { clave: "cac", bloque: "general", nombre: VOCABULARIO_PAUTA_SEMANAL.cac, unidad: "COP" },
  { clave: "facturacion", bloque: "general", nombre: nombreCorto("vendido"), unidad: "USD" },
  { clave: "vendido_cohorte", bloque: "general", nombre: VOCABULARIO_PAUTA_SEMANAL.vendido_cohorte, unidad: "USD" },
  { clave: "ventas_cohorte", bloque: "general", nombre: VOCABULARIO_PAUTA_SEMANAL.ventas_cohorte, unidad: "conteo" },
  { clave: "roas", bloque: "general", nombre: VOCABULARIO_PAUTA_SEMANAL.roas, unidad: "razon" },
  { clave: "profit", bloque: "general", nombre: VOCABULARIO_PAUTA_SEMANAL.profit, unidad: "USD" },
  { clave: "show_por_cita", bloque: "comercial", nombre: ROTULO_PORCENTAJE_DE_SHOW, unidad: "porcentaje" },
  { clave: "ventas_sobre_llamadas", bloque: "comercial", nombre: nombreCorto("ventas_sobre_llamadas"), unidad: "porcentaje" },
  { clave: "ventas_sobre_citas", bloque: "comercial", nombre: nombreCorto("ventas_sobre_citas"), unidad: "porcentaje" },
  { clave: "cpm", bloque: "trafico", nombre: VOCABULARIO_PAUTA_SEMANAL.cpm, unidad: "COP" },
  { clave: "ctr", bloque: "trafico", nombre: VOCABULARIO_PAUTA_SEMANAL.ctr, unidad: "porcentaje" },
  { clave: "llegada_landing", bloque: "trafico", nombre: VOCABULARIO_PAUTA_SEMANAL.llegada_landing, unidad: "porcentaje" },
  { clave: "conversion_landing", bloque: "trafico", nombre: VOCABULARIO_PAUTA_SEMANAL.conversion_landing, unidad: "porcentaje" },
  { clave: "agendas_meta", bloque: "trafico", nombre: "Agendas de Meta", unidad: "conteo" },
  { clave: "costo_agenda_meta", bloque: "trafico", nombre: VOCABULARIO_PAUTA_SEMANAL.costo_agenda_meta, unidad: "COP" },
  { clave: "frecuencia", bloque: "trafico", nombre: VOCABULARIO_PAUTA_SEMANAL.frecuencia, unidad: "razon" },
];

function columnasDelPaso(rango: Rango, paso: PasoDeTablaDePauta, hoy: string): Rango[] {
  if (paso === "semana") return semanasDelRango(rango);
  return diasDelRango(rango.desde, rango.hasta < hoy ? rango.hasta : hoy).map((dia) => ({ desde: dia, hasta: dia }));
}

/**
 * Con corte de pauta (página de un programa) cada columna lee su ROAS, y por día son hasta 31: se leen de a pocas para
 * no llenar el pooler con cientos de consultas a la vez.
 */
const COLUMNAS_A_LA_VEZ = 4;
async function porColumnas<T, R>(items: readonly T[], leer: (item: T, indice: number) => Promise<R>): Promise<R[]> {
  const salida = new Array<R>(items.length);
  let siguiente = 0;
  await Promise.all(Array.from({ length: Math.min(COLUMNAS_A_LA_VEZ, items.length) }, async () => {
    while (siguiente < items.length) {
      const i = siguiente++;
      salida[i] = await leer(items[i], i);
    }
  }));
  return salida;
}

/** Las tasas de Comercial esperan citas que todavía no ocurren: en un tramo que sigue en curso son parciales (diseño §4.3). */
const CLAVES_COMERCIALES: readonly ClavePautaSemanal[] = ["show_por_cita", "ventas_sobre_llamadas", "ventas_sobre_citas"];
/** El plan (417) cuenta hasta hoy y el gasto de hoy todavía puede subir: en un tramo en curso también es parcial. */
const CLAVES_DEL_PLAN = ["inversion_planeada", "diferencia_plan"] as const satisfies readonly ClavePautaSemanal[];
function tramoEnCurso(rango: Rango, hoy: string, paso: PasoDeTablaDePauta, esTotal: boolean): string | null {
  if (rango.desde > hoy || rango.hasta < hoy) return null;
  return esTotal ? "El periodo sigue" : paso === "dia" ? "El día sigue" : "La semana sigue";
}
const parcialSiCompleta = (c: CeldaPautaSemanal, razon: string): CeldaPautaSemanal =>
  c.valor !== null && c.cobertura.estado === "ok" ? { ...c, cobertura: { estado: "parcial", razon } } : c;
const razonDelPlanEnCurso = (tramo: string) => `${tramo} en curso: el plan cuenta hasta hoy y el gasto de hoy todavía puede subir.`;
function marcarEnCurso(celdas: Record<ClavePautaSemanal, CeldaPautaSemanal>, rango: Rango, hoy: string, paso: PasoDeTablaDePauta, esTotal: boolean) {
  const tramo = tramoEnCurso(rango, hoy, paso, esTotal);
  if (!tramo) return celdas;
  const razon = `${tramo} en curso: faltan citas por ocurrir.`;
  const salida = { ...celdas };
  for (const clave of CLAVES_COMERCIALES) salida[clave] = parcialSiCompleta(salida[clave], razon);
  for (const clave of CLAVES_DEL_PLAN) salida[clave] = parcialSiCompleta(salida[clave], razonDelPlanEnCurso(tramo));
  return salida;
}

/**
 * Las subfilas de «Por cuenta» (416). La inversión sale de las MISMAS filas de gasto que la celda (agrupadas además por
 * `cuentaDelGasto`), así que las cuentas suman la celda; las agendas y el costo según Meta, del desglose por cuenta de
 * la misma lectura que llena la fila (`costoPorAgendaDeVentanas`). Si la celda de la fila no se puede calcular, la de la
 * cuenta tampoco y dice lo mismo. Las cuentas van de más a menos inversión; «Sin cuenta de Meta» al final.
 */
function subfilasPorCuenta(e: {
  rangos: Rango[];
  celdas: Array<Record<ClavePautaSemanal, CeldaPautaSemanal>>;
  gastos: readonly GastoAgrupado[];
  cuentas: Array<{ id: string; nombre: string }>;
  tasas: Map<string, number>;
  costos: Array<CostoPorAgenda | null>;
  /** El plan (417): los tramos del programa, para las subfilas de Inversión planeada y Diferencia contra el plan. */
  tramos: readonly TramoDePlan[];
  hoy: string;
  paso: PasoDeTablaDePauta;
  corte: CortePauta | null | undefined;
}): Map<ClavePautaSemanal, SubfilaPautaSemanal[]> {
  const inversionDe = (cuentaId: string | null, rango: Rango) => {
    const filas = e.gastos.filter((g) => g.cuentaId === cuentaId && enRango(g.fecha, rango));
    const convertido = convertirGasto(filas.map((g) => ({ dia: g.fecha, monto: g.monto, moneda: g.moneda })), e.tasas, "COP");
    // Un día sin TRM vale 0 solo para el orden (`convertido.total`); la celda de la fila decide si se muestra «—».
    return { valor: convertido.total, diasSinTrm: convertido.diasSinTrm.length, enUsd: filas.some((g) => g.moneda !== "COP") };
  };
  const conCuenta = (cuentaId: string | null) => e.gastos.some((g) => g.cuentaId === cuentaId)
    || (e.costos[0]?.porCuenta.find((c) => c.cuentaId === cuentaId)?.agendasMeta ?? 0) > 0;
  const enOrden = <R extends { id: string | null; inversion: number }>(filas: R[]) =>
    filas.sort((a, b) => Number(a.id === null) - Number(b.id === null) || b.inversion - a.inversion);
  const renglones = enOrden([...e.cuentas, { id: null, nombre: NOMBRE_SIN_CUENTA }]
    .filter((c) => conCuenta(c.id))
    .map((c) => ({ ...c, inversion: inversionDe(c.id, e.rangos[0]).valor })));
  // Las filas del plan (417) suman además las cuentas que tienen plan sin gasto: su plan cuenta en la fila.
  const renglonesDelPlan = enOrden([...renglones, ...e.cuentas
    .filter((c) => !renglones.some((r) => r.id === c.id) && e.tramos.some((t) => t.cuentaId === c.id))
    .map((c) => ({ ...c, inversion: 0 }))]);
  /**
   * La inversión de una cuenta sigue en COP (las cuentas suman la fila), con la misma conversión que la fila. Una cuenta
   * en USD lo dice (522); el orden de las cuentas se hace por lo convertible, y la cuenta con días sin TRM lo nombra.
   */
  const inversionDeLaCuenta = (fila: CeldaPautaSemanal, cuentaId: string | null, rango: Rango, esTotal: boolean): CeldaPautaSemanal => {
    const { valor, diasSinTrm, enUsd } = inversionDe(cuentaId, rango);
    const notas = [
      enUsd ? "Esta cuenta cobra en USD: su inversión se muestra en COP convertido con la TRM del día, igual que la fila Inversión." : null,
      esTotal && diasSinTrm > 0
        ? `Las cuentas van ordenadas por lo convertible; ${diasSinTrm} ${diasSinTrm === 1 ? "día" : "días"} sin TRM de esta cuenta no cuentan en el orden.`
        : null,
    ].filter((nota) => nota !== null);
    const base = fila.valor === null ? fila : celda(valor);
    return notas.length > 0 ? { ...base, nota: notas.join(" ") } : base;
  };
  /** El plan de UNA cuenta en la columna, con las mismas reglas que la fila (sin plan es «—», nunca 0). */
  const planDeLaCuenta = (cuentaId: string | null, rango: Rango): PlanDelRango => cuentaId === null
    ? { valor: null, razon: "El gasto cargado a mano no tiene cuenta de Meta ni plan" }
    : planDeLaColumna(rango, e.hoy, e.tramos.filter((t) => t.cuentaId === cuentaId),
      e.gastos.filter((g) => g.cuentaId === cuentaId && enRango(g.fecha, rango)), e.tasas, e.corte);
  const celdaDelPlan = (clave: "inversion_planeada" | "diferencia_plan", cuentaId: string | null, i: number): CeldaPautaSemanal => {
    const rango = e.rangos[i];
    const inversion = inversionDeLaCuenta(e.celdas[i].inversion, cuentaId, rango, i === 0);
    const celdas = celdasDelPlan(inversion, planDeLaCuenta(cuentaId, rango));
    const tramo = tramoEnCurso(rango, e.hoy, e.paso, i === 0);
    return tramo ? parcialSiCompleta(celdas[clave], razonDelPlanEnCurso(tramo)) : celdas[clave];
  };
  const celdaDe = (clave: (typeof CLAVES_POR_CUENTA)[number], cuentaId: string | null, i: number): CeldaPautaSemanal => {
    const fila = e.celdas[i][clave];
    const rango = e.rangos[i];
    if (clave === "inversion") return inversionDeLaCuenta(fila, cuentaId, rango, i === 0);
    if (clave === "inversion_planeada" || clave === "diferencia_plan") return celdaDelPlan(clave, cuentaId, i);
    if (fila.valor === null && (clave !== "costo_agenda_meta" || !e.costos[i])) return fila;
    const deLaCuenta = e.costos[i]?.porCuenta.find((c) => c.cuentaId === cuentaId);
    if (clave === "agendas_meta") return deLaCuenta?.agendasMeta === null ? sinDato("Sin dato de Meta") : celda(deLaCuenta?.agendasMeta ?? 0);
    if (!deLaCuenta || deLaCuenta.gasto === 0) return sinDato("Sin gasto de agenda de esta cuenta");
    const costo = deLaCuenta.costoCobertura;
    if (costo.valor === null) return sinDato(costo.motivo ?? (deLaCuenta.agendasMeta ? "Sin gasto de agenda" : "Sin agendas según Meta"));
    return conPartes(celda(costo.valor, costo.faltan > 0 ? { estado: "parcial", razon: costo.motivo } : OK), [deLaCuenta.gasto, deLaCuenta.agendasMeta]);
  };
  return new Map(CLAVES_POR_CUENTA.map((clave) => [clave, (CLAVES_DEL_PLAN.some((k) => k === clave) ? renglonesDelPlan : renglones).map((c) => ({
    cuentaId: c.id,
    nombre: c.nombre,
    celdas: { total: celdaDe(clave, c.id, 0), porColumna: e.rangos.slice(1).map((_, i) => celdaDe(clave, c.id, i + 1)) },
  }))]));
}

/** Una tabla de Pauta pedida: el programa, su periodo y cohorte, el paso de columnas y, solo en la página de un programa, el corte. */
export interface EntradaPautaSemanal {
  programId: string;
  rango: Rango;
  hoy: string;
  cohorteId: FiltroDeCohorte;
  paso?: PasoDeTablaDePauta;
  porCuenta?: boolean;
  corte?: CortePauta | null;
}

function claveDePautaSemanal(args: EntradaPautaSemanal): string {
  return claveDe("pauta-semanal", {
    programId: args.programId,
    rango: args.rango,
    hoy: args.hoy,
    cohorteId: args.cohorteId ?? "",
    paso: args.paso ?? "semana",
    porCuenta: args.porCuenta ?? false,
    corte: args.corte ? { nivel: args.corte.nivel, id: args.corte.id } : null,
  });
}

export async function cargarPautaSemanal(db: Db, args: EntradaPautaSemanal): Promise<VistaPautaSemanal> {
  return (await cargarPautasSemanales(db, [args]))[0];
}

/**
 * Las tablas de Pauta de VARIAS entradas (438) con un número de consultas que no crece con los programas: primero todas
 * las lecturas por conjunto, después el armado de cada entrada, que es el de siempre. Cada entrada queda en la memoria con
 * la clave de `cargarPautaSemanal`, que es su caso de una sola entrada.
 */
export async function cargarPautasSemanales(db: Db, entradas: readonly EntradaPautaSemanal[]): Promise<VistaPautaSemanal[]> {
  return unaVezPorElemento(db, entradas, claveDePautaSemanal, (faltantes) => leerPautasSemanales(db, faltantes));
}

/**
 * Lo que el corte de pauta resolvió para una entrada. El corte solo existe en la página de UN programa, así que sus
 * lecturas (objetos, deals, agendas del corte y registros del ROAS del periodo) siguen por entrada.
 */
interface LecturaDelCorte {
  corte: CortePauta;
  condicionDelGasto: SQL;
  idsDelCorte: string[];
  roasDelPeriodo: Promise<VistaRoasDePauta>;
}

/** Una entrada lista para leer: sus columnas, el instante en que maduran sus citas y, con corte, lo que el corte resolvió. */
interface Plan {
  args: EntradaPautaSemanal;
  paso: PasoDeTablaDePauta;
  columnas: Rango[];
  /** El periodo y sus columnas: `rangos[0]` es el total. */
  rangos: Rango[];
  ahora: Date;
  corte: LecturaDelCorte | null;
}

async function planDe(db: Db, args: EntradaPautaSemanal): Promise<Plan> {
  const paso = args.paso ?? "semana";
  const columnas = columnasDelPaso(args.rango, paso, args.hoy);
  // El mismo instante con y sin corte: una cita madura igual en las dos lecturas.
  const ahora = cierreDelDiaDeBogota(args.hoy);
  return { args, paso, columnas, rangos: [args.rango, ...columnas], ahora, corte: await leerCorte(db, args, ahora) };
}

async function leerCorte(db: Db, args: EntradaPautaSemanal, ahora: Date): Promise<LecturaDelCorte | null> {
  const { corte } = args;
  if (!corte) return null;
  const [objetos, idsDelCorte] = await Promise.all([
    objetosParaAtribucionDePauta(db, args.programId),
    idsDeDealsDelCorte(db, args.programId, corte),
  ]);
  const porMeta = new Map(objetos.map((objeto) => [objeto.idMeta, objeto]));
  const roasDelPeriodo = cargarRoasDePauta(db, args.programId, args.rango, args.hoy, ahora, null, corte);
  // Se espera en la lectura del lote; mientras llegan las demás entradas, un rechazo no queda sin manejar.
  roasDelPeriodo.catch(() => undefined);
  return {
    corte,
    condicionDelGasto: inArray(pautaObjetos.idMeta, objetos.filter((objeto) => objetoPerteneceAlCorte(objeto.idMeta, porMeta, corte))
      .map((objeto) => objeto.idMeta)),
    idsDelCorte,
    roasDelPeriodo,
  };
}

/**
 * Los lotes de lectura (438). Las lecturas por conjunto reparten sus filas por programa, así que en un lote cada programa
 * trae un solo alcance (rango, cohorte y corte) y todas las entradas comparten `hoy` (el instante del show por cita). El
 * Hub de todos es un solo lote; los lotes crecen con los alcances distintos de UN programa, nunca con los programas.
 */
function lotesDeLectura(planes: readonly Plan[]): Plan[][] {
  const lotes: Array<{ hoy: string; alcances: Map<string, string>; planes: Plan[] }> = [];
  for (const plan of planes) {
    const { programId, rango, cohorteId, corte, hoy } = plan.args;
    const alcance = claveDe(rango.desde, rango.hasta, cohorteId, corte ? `${corte.nivel}:${corte.id}` : "");
    const lote = lotes.find((candidato) => candidato.hoy === hoy && (candidato.alcances.get(programId) ?? alcance) === alcance);
    if (lote) {
      lote.alcances.set(programId, alcance);
      lote.planes.push(plan);
    } else {
      lotes.push({ hoy, alcances: new Map([[programId, alcance]]), planes: [plan] });
    }
  }
  return lotes.map((lote) => lote.planes);
}

/** Parte una lista plana en trozos de los tamaños dados, en orden: el reparto de una lectura por conjunto. */
function enTrozos<T>(plana: readonly T[], tamanos: readonly number[]): T[][] {
  let desde = 0;
  return tamanos.map((tamano) => {
    const trozo = plana.slice(desde, desde + tamano);
    desde += tamano;
    return trozo;
  });
}

/**
 * El gasto agrupado de los alcances de un lote en una consulta: el OR del predicado de siempre de cada programa (su rango
 * y, con corte, sus objetos) y el programa en el select y el group by para repartir.
 */
async function leerGastosAgrupados(db: Db, alcances: readonly Plan[]): Promise<GastoAgrupado[][]> {
  const filas = await db.select({
    programId: gastoPauta.programId,
    cuentaId: cuentaDelGasto,
    semana: semanaDelGasto,
    fecha: gastoPauta.fecha,
    moneda: gastoPauta.moneda,
    filas: count(),
    monto: sql<number>`sum(${gastoPauta.monto})::double precision`,
    montoConImpresiones: sql<number>`coalesce(sum(${gastoPauta.monto}) filter (where ${gastoPauta.impresiones} is not null), 0)::double precision`,
    impresiones: sql<number | null>`sum(${gastoPauta.impresiones})::double precision`,
    filasImpresiones: sql<number>`count(${gastoPauta.impresiones})::int`,
    impresionesConClics: sql<number | null>`sum(${gastoPauta.impresiones}) filter (where ${gastoPauta.clicsEnlace} is not null)::double precision`,
    clicsConImpresiones: sql<number | null>`sum(${gastoPauta.clicsEnlace}) filter (where ${gastoPauta.impresiones} is not null)::double precision`,
    filasClics: sql<number>`count(${gastoPauta.clicsEnlace})::int`,
    filasCtr: sql<number>`count(*) filter (where ${gastoPauta.impresiones} is not null and ${gastoPauta.clicsEnlace} is not null)::int`,
    clicsConLanding: sql<number | null>`sum(${gastoPauta.clicsEnlace}) filter (where ${gastoPauta.vistasLanding} is not null)::double precision`,
    vistasLanding: sql<number | null>`sum(${gastoPauta.vistasLanding})::double precision`,
    vistasConClics: sql<number | null>`sum(${gastoPauta.vistasLanding}) filter (where ${gastoPauta.clicsEnlace} is not null)::double precision`,
    filasLanding: sql<number>`count(${gastoPauta.vistasLanding})::int`,
    filasLlegada: sql<number>`count(*) filter (where ${gastoPauta.clicsEnlace} is not null and ${gastoPauta.vistasLanding} is not null)::int`,
    impresionesConAlcance: sql<number | null>`sum(${gastoPauta.impresiones}) filter (where ${gastoPauta.alcance} is not null)::double precision`,
    alcance: sql<number | null>`sum(${gastoPauta.alcance})::double precision`,
    filasAlcance: sql<number>`count(${gastoPauta.alcance})::int`,
  }).from(gastoPauta).leftJoin(pautaObjetos, eq(pautaObjetos.id, gastoPauta.pautaObjetoId)).where(and(
    esGastoPaid,
    or(...alcances.map(({ args, corte }) => and(
      eq(gastoPauta.programId, args.programId),
      between(gastoPauta.fecha, args.rango.desde, args.rango.hasta),
      corte?.condicionDelGasto,
    ))),
  )).groupBy(
    gastoPauta.programId,
    semanaDelGasto,
    gastoPauta.fecha,
    gastoPauta.moneda,
    cuentaDelGasto,
  ) as Array<GastoAgrupado & { programId: string }>;
  return alcances.map(({ args }) => filas.filter((fila) => fila.programId === args.programId));
}

/** Las agendas por día de cada alcance: las de Paid en una lectura por conjunto; con corte, las del corte. */
async function leerAgendas(db: Db, alcances: readonly Plan[]): Promise<Array<Array<{ dia: string; agendas: number }>>> {
  const sinCorte = alcances.filter((plan) => !plan.corte);
  const dePauta = agenda.agendasDePautaDeProgramas(db, {
    programas: sinCorte.map(({ args }) => ({ programId: args.programId, rango: args.rango, cohorteId: args.cohorteId })),
  });
  return Promise.all(alcances.map(async ({ args, corte }, i) => corte
    ? agenda.agendasPorDiaDelCorte(db, { programId: args.programId, ...args.rango, cohorteId: args.cohorteId, corte: corte.corte })
    : (await dePauta)[sinCorte.indexOf(alcances[i])].map((fila) => ({ dia: fila.dia!, agendas: fila.agendas }))));
}

/** Los registros del corte: los envíos de su ROAS del periodo que cuentan como registro, por día. */
function registrosDelRoas(roas: VistaRoasDePauta): Array<{ dia: string; envios: number }> {
  const porDia = new Map<string, number>();
  for (const envio of roas.envios) {
    if (envio.cuentaComoRegistro) porDia.set(envio.diaEnvio, (porDia.get(envio.diaEnvio) ?? 0) + 1);
  }
  return [...porDia].map(([dia, envios]) => ({ dia, envios }));
}

/** Los registros (envíos completos de Paid) por día de cada alcance, en una lectura por conjunto; con corte, los del ROAS. */
async function leerRegistros(db: Db, alcances: readonly Plan[]): Promise<Array<Array<{ dia: string; envios: number }>>> {
  const sinCorte = alcances.filter((plan) => !plan.corte);
  const dePauta = envio.agruparDeProgramas<"dia" | "semana" | "area">(db, {
    programas: sinCorte.map(({ args }) => ({ programId: args.programId, rango: args.rango, filtros: { area: ["paid"] } })),
    agruparPor: ["dia", "semana"],
    universo: "completos",
  });
  return Promise.all(alcances.map(async ({ corte }, i) => corte
    ? registrosDelRoas(await corte.roasDelPeriodo)
    : (await dePauta)[sinCorte.indexOf(alcances[i])].map((fila) => ({ dia: fila.dia!, envios: fila.envios }))));
}

interface LecturaDelLote {
  gastos: GastoAgrupado[];
  agendas: Array<{ dia: string; agendas: number }>;
  ventas: VentaSinValor[];
  registros: Array<{ dia: string; envios: number }>;
  /** Uno por rango del plan, en el orden de `rangos`. */
  shows: ShowPorCita[];
}

/** Las lecturas de un lote que se reparten por programa, cada una con una consulta para todo el lote. */
async function leerLote(db: Db, lote: readonly Plan[]): Promise<LecturaDelLote[]> {
  // Un alcance por programa (lo garantiza `lotesDeLectura`): las entradas de un mismo programa comparten sus filas.
  const alcances = [...new Map(lote.map((plan) => [plan.args.programId, plan])).values()];
  const [gastos, agendas, ventas, registros, shows] = await Promise.all([
    leerGastosAgrupados(db, alcances),
    leerAgendas(db, alcances),
    leerVentasDeAlcances(db, alcances),
    leerRegistros(db, alcances),
    // Todas las entradas del lote comparten `hoy`, así que también el instante en que maduran las citas.
    showPorCitaDeRangos(lote.flatMap(({ args, rangos, corte }) => rangos.map((rango) => ({
      programId: args.programId,
      rango,
      cohorteId: args.cohorteId,
      claveCloser: null,
      soloDealsDe: corte ? { ids: corte.idsDelCorte } : { area: "paid" },
    }))), lote[0].ahora, db),
  ]);
  const showsPorPlan = enTrozos(shows, lote.map((plan) => plan.rangos.length));
  return lote.map((plan, i) => {
    const j = alcances.findIndex((alcance) => alcance.args.programId === plan.args.programId);
    return { gastos: gastos[j], agendas: agendas[j], ventas: ventas[j], registros: registros[j], shows: showsPorPlan[i] };
  });
}

/**
 * Fase 1: las lecturas por conjunto de todas las entradas (las que se reparten por programa, por lote; las demás, una vez
 * para todas), y el costo por agenda y el ROAS de todas las columnas. Fase 2: el armado de siempre de cada entrada, puro.
 */
async function leerPautasSemanales(db: Db, entradas: readonly EntradaPautaSemanal[]): Promise<VistaPautaSemanal[]> {
  const planes = await Promise.all(entradas.map((args) => planDe(db, args)));
  const lotes = lotesDeLectura(planes);
  const conCuentas = [...new Set(planes.filter((plan) => plan.args.porCuenta).map((plan) => plan.args.programId))];
  const [leidasPorLote, tasas, cuentas, gastosUsd, tramos] = await Promise.all([
    Promise.all(lotes.map((lote) => leerLote(db, lote))),
    // La TRM de todos los rangos en una lectura; cada rango queda en la memoria para quien la pida suelta.
    tasasDeRangos(db, planes.flatMap((plan) => plan.rangos)),
    cuentasDeProgramas(db, conCuentas),
    gastoConvertidoDeRangos(db, planes.filter((plan) => !plan.corte)
      .flatMap((plan) => plan.rangos.map((rango) => ({ programId: plan.args.programId, rango })))),
    // El plan de inversión (417) de todas las entradas en una lectura: el periodo de cada una cubre sus columnas.
    tramosDePlanDeProgramas(db, planes.map((plan) => ({ programId: plan.args.programId, rango: plan.args.rango }))),
  ]);
  const cuentasPorPrograma = new Map(conCuentas.map((programId, i) => [programId, cuentas[i]]));
  const leidas = new Map<Plan, LecturaDelLote>();
  lotes.forEach((lote, i) => lote.forEach((plan, j) => leidas.set(plan, leidasPorLote[i][j])));
  const porPlan = planes.map((plan) => leidas.get(plan)!);
  const [valores, dinero] = await Promise.all([
    valoresVendidosDeDeals(db, [...new Set(porPlan.flatMap((leida) => leida.ventas.map((fila) => fila.dealId)))]),
    dineroDeConjuntosDeVentas(db, planes.flatMap((plan, p) => plan.rangos.map((rango) =>
      porPlan[p].ventas.filter((fila) => enRango(fila.dia, rango)).map((fila) => fila.dealId)))),
  ]);
  // Costo por agenda y ROAS de todas las columnas de todas las entradas, cada uno en una tanda (438, corte 3).
  const columnasDeTodas = planes.flatMap((plan, p) => plan.rangos.map((rango) => {
    // El denominador del costo es la MISMA cifra que pinta la celda "Agendadas" de ese rango (412 F); la ventana
    // la recibe en vez de volver a contarla, y el costo del CRM reusa su gasto en vez de leerla otra vez (503c).
    const agendasCrm = porPlan[p].agendas.filter((fila) => enRango(fila.dia, rango)).reduce((n, fila) => n + fila.agendas, 0);
    const sinDetalleDeAgenda = plan.args.corte?.nivel === "conjunto" || plan.args.corte?.nivel === "anuncio";
    return { plan, rango, agendasCrm, sinDetalleDeAgenda };
  }));
  const conCosto = columnasDeTodas.filter((columna) => !columna.sinDetalleDeAgenda);
  // El corte solo existe en la página de UN programa: con corte, el ROAS sigue por columna y el del periodo sale del corte.
  const conCorte = columnasDeTodas.filter((columna) => columna.plan.args.corte);
  const sinCorte = columnasDeTodas.filter((columna) => !columna.plan.args.corte);
  const [costos, roasSinCorte, roasConCorte] = await Promise.all([
    costoPorAgendaDeVentanas(db, conCosto.map(({ plan: { args }, rango, agendasCrm }) => ({
      programId: args.programId, desde: rango.desde, hasta: rango.hasta, corte: args.corte, cohorteId: args.cohorteId, agendasCrm,
    }))),
    cargarRoasDeRangos(db, sinCorte.map(({ plan, rango }) => ({
      programId: plan.args.programId, rango, hoy: plan.args.hoy, ahora: plan.ahora, cohorteId: plan.args.cohorteId,
    }))),
    porColumnas(conCorte, ({ plan: { args, corte, ahora }, rango }) => corte && rango === args.rango && args.cohorteId === null
      ? corte.roasDelPeriodo
      : cargarRoasDePauta(db, args.programId, rango, args.hoy, ahora, args.cohorteId, args.corte)),
  ]);
  const costoDe = new Map(conCosto.map((columna, i) => [columna, costos[i]]));
  const roasDe = new Map([...sinCorte.map((columna, i) => [columna, roasSinCorte[i]] as const),
    ...conCorte.map((columna, i) => [columna, roasConCorte[i]] as const)]);
  const porColumna = columnasDeTodas.map((columna) => {
    const costoMeta = costoDe.get(columna) ?? null;
    return { costoMeta, costoCrm: costoMeta ? costoPorAgendaDelCrm(costoMeta, columna.agendasCrm) : null, roas: roasDe.get(columna)! };
  });
  // Fase 2: el armado de siempre, por entrada, con lo leído.
  const tamanos = planes.map((plan) => plan.rangos.length);
  const tasasPorPlan = enTrozos(tasas, tamanos);
  const gastosUsdPorPlan = enTrozos(gastosUsd, planes.map((plan) => plan.corte ? 0 : plan.rangos.length));
  const dineroPorPlan = enTrozos(dinero, tamanos);
  const columnasPorPlan = enTrozos(porColumna, tamanos);
  return planes.map((plan, p) => armarVista(plan, {
    ...porPlan[p],
    ventas: porPlan[p].ventas.map((fila) => ({ ...fila, valor: valores.get(fila.dealId) ?? null })),
    cuentas: cuentasPorPrograma.get(plan.args.programId) ?? [],
    tramos: tramos[p],
    tasas: tasasPorPlan[p],
    gastosUsd: plan.corte ? plan.rangos.map(() => null) : gastosUsdPorPlan[p],
    dinero: dineroPorPlan[p],
    columnas: columnasPorPlan[p],
  }));
}

interface LecturaDeLaEntrada {
  gastos: GastoAgrupado[];
  agendas: Array<{ dia: string; agendas: number }>;
  ventas: VentaLeida[];
  registros: Array<{ dia: string; envios: number }>;
  cuentas: Array<{ id: string; nombre: string }>;
  /** Los tramos activos del plan de inversión del programa que tocan el periodo (417). */
  tramos: TramoDePlan[];
  /** Desde aquí, uno por rango del plan, en el orden de `rangos`. */
  shows: ShowPorCita[];
  tasas: TasasDelRango[];
  gastosUsd: Array<VistaGasto | null>;
  dinero: DineroDeVentas[];
  columnas: Array<{ costoMeta: CostoPorAgenda | null; costoCrm: CostoPorAgendaDelCrm | null; roas: VistaRoasDePauta }>;
}

function armarVista(plan: Plan, leida: LecturaDeLaEntrada): VistaPautaSemanal {
  const { args, paso, columnas, rangos } = plan;
  const { gastos, agendas, ventas, registros } = leida;
  const celdas = rangos.map((rango, i) => marcarEnCurso(celdasDelRango(
    leida.tasas[i].porDia,
    rango,
    gastos.filter((fila) => enRango(fila.fecha, rango)),
    conteosDelRango({ rango, agendas, ventas, registros, dinero: leida.dinero[i] }),
    leida.gastosUsd[i],
    leida.columnas[i].costoMeta,
    leida.columnas[i].costoCrm,
    leida.shows[i],
    leida.columnas[i].roas?.total ?? null,
    args.corte,
    planDeLaColumna(rango, args.hoy, leida.tramos, gastos.filter((fila) => enRango(fila.fecha, rango)), leida.tasas[i].porDia, args.corte),
  ), rango, args.hoy, paso, i === 0));
  const subfilas = !args.porCuenta ? null : subfilasPorCuenta({
    rangos, celdas, gastos, cuentas: leida.cuentas, tasas: leida.tasas[0].porDia,
    costos: leida.columnas.map((columna) => columna.costoMeta),
    tramos: leida.tramos, hoy: args.hoy, paso, corte: args.corte,
  });
  const filas: FilaPautaSemanal[] = DEFINICION_FILAS.map((definicion) => {
    const sub = subfilas?.get(definicion.clave);
    return {
      ...definicion,
      celdas: { total: celdas[0][definicion.clave], porColumna: celdas.slice(1).map((grupo) => grupo[definicion.clave]) },
      ...(sub ? { subfilas: sub } : {}),
    };
  });
  // La TRM del periodo cubre cada uno de sus días: da lo mismo que leer la de cada día solo.
  const dias = diasDelRango(args.rango.desde, args.rango.hasta).map((dia) => {
    const inversion = convertirFilas(gastos.filter((fila) => fila.fecha === dia), leida.tasas[0].porDia, "monto", "COP");
    const delDia = ventas.filter((fila) => fila.dia === dia);
    return {
      dia,
      inversionCop: inversion.valor,
      agendas: agendas.find((fila) => fila.dia === dia)?.agendas ?? 0,
      ventas: delDia.length,
      vendidoUsd: delDia.reduce((n, fila) => n + (fila.valor ?? 0), 0),
      ventasSinValor: delDia.filter((fila) => fila.valor === null).length,
    };
  });
  return { paso, columnas, filas, dias };
}
