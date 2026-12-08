import { eq } from "drizzle-orm";
import { z } from "zod";
import { db as dbDeLaApp } from "@/lib/db";
import { cohorts } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { diaHabilAnterior, diaHabilSiguiente, diasHabilesEntre, esDiaHabil, lunesDe, metaDeHoy } from "@/lib/dias-habiles";
import { ventasDeLaCohorte } from "@/lib/queries/ventas-de-la-cohorte";
import { agrupar as agruparAgendas } from "@/lib/queries/hechos/agenda";
import { agrupar as agruparEnvios } from "@/lib/queries/hechos/envio";
import { grupoDeCitas, type TasasDelGrupo } from "@/lib/queries/tasas-del-grupo";
import { cohorteAnterior } from "@/lib/objetivos/cohorte-anterior";
import { razonVacia, type RazonConCobertura } from "@/lib/cobertura";
import { muestraMinimaDelPrograma } from "@/lib/programas/hechos";
import { metaActivaDeObjetivo } from "@/lib/catalogo/objetivos";
import { estadoDeCohorteSql } from "@/lib/cohortes/estado";
import { metaCuposDelCicloSql, metaLeadsDiaDelProgramaSql } from "@/lib/cohortes/del-sku";

/** Las ventanas que se pueden escoger en pantalla (`?ritmo=`), en días hábiles. */
export const OPCIONES_VENTANA_RITMO = [5, 10, 20] as const;
export type VentanaRitmo = (typeof OPCIONES_VENTANA_RITMO)[number];
export const VENTANA_RITMO_POR_DEFECTO: VentanaRitmo = 10;

/** `?ritmo=` validado: un valor fuera de las opciones vuelve al de por defecto, nunca falla. */
export function ventanaRitmoDeUrl(valor: unknown): VentanaRitmo {
  const n = z.coerce.number().int().catch(VENTANA_RITMO_POR_DEFECTO).parse(Array.isArray(valor) ? valor[0] : valor);
  return (OPCIONES_VENTANA_RITMO as readonly number[]).includes(n) ? (n as VentanaRitmo) : VENTANA_RITMO_POR_DEFECTO;
}

/**
 * Con menos personas con cita que esto, una conversión medida no se usa: con 20, una venta de más
 * o de menos mueve la tasa 5 puntos, y con menos el requerido de agendas salta de un día a otro.
 * Es el valor POR DEFECTO de `programs.muestra_minima_conversion` (352, C-17): cada programa lleva el suyo.
 */
export const MUESTRA_MINIMA_CONVERSION = 20;

export type OrigenConversion = "objetivo_cohorte" | "cohorte_anterior" | "cohorte_en_curso" | "sin_conversion";

export interface ConversionElegida {
  razonShow: RazonConCobertura;
  razonCierre: RazonConCobertura;
  /** Solo existe cuando manda el objetivo declarado agenda → venta. */
  objetivoAgendaAVenta: number | null;
  origen: OrigenConversion;
  /** La cohorte de la que se midió (anterior o en curso); nulo cuando no hubo medición. */
  cohorteCodigo: string | null;
  /** Denominadores y numeradores del único grupo medido (ADR 0079). */
  muestra: { personas: number; shows: number; vendidos: number; pendientes: number } | null;
  /** La medición de la cohorte en curso todavía puede subir: hay citas recientes sin decidir. */
  madurando: boolean;
  motivoShow: string | null;
  motivoCierre: string | null;
}

interface MedicionDeCohorte {
  codigo: string;
  tasas: Pick<TasasDelGrupo, "deals" | "conShow" | "vendidos" | "razonShow" | "razonCierre">;
  pendientes: number;
}

/** ¿Esta medición tiene las dos muestras para encadenar ventas → shows → agendas? */
export const alcanzaMuestra = (m: MedicionDeCohorte | null, muestraMinima: number = MUESTRA_MINIMA_CONVERSION): boolean =>
  !!m && m.tasas.deals >= muestraMinima
    && m.tasas.conShow >= muestraMinima && m.tasas.vendidos >= 1;

/**
 * Elige las dos tasas de UN mismo grupo. El objetivo declarado sigue mandando sobre las agendas;
 * en ese caso una medición suficiente aporta solo el % de show para hacer visible el paso intermedio.
 */
export function elegirConversion(args: {
  objetivo: number | null;
  anterior: MedicionDeCohorte | null;
  enCurso: (MedicionDeCohorte & { madurando: boolean }) | null;
  /** `programs.muestra_minima_conversion`; por defecto 20. */
  muestraMinima?: number;
}): ConversionElegida {
  const muestraMinima = args.muestraMinima ?? MUESTRA_MINIMA_CONVERSION;
  const muestraDe = (m: MedicionDeCohorte) => ({
    personas: m.tasas.deals,
    shows: m.tasas.conShow,
    vendidos: m.tasas.vendidos,
    pendientes: m.pendientes,
  });
  const razonDeShow = (m: MedicionDeCohorte | null) => !m
    ? "Todavía no sabemos qué porcentaje de las agendas llega al show. Se calcula cuando haya citas con resultado."
    : m.tasas.deals < muestraMinima
      ? m.pendientes > 0
        ? `En ${m.codigo} hay ${m.pendientes} ${m.pendientes === 1 ? "cita pasada sin resultado" : "citas pasadas sin resultado"}: cuando se ${m.pendientes === 1 ? "registre" : "registren"} se puede medir el % de show.`
        : `En ${m.codigo} van ${m.tasas.deals} ${m.tasas.deals === 1 ? "persona" : "personas"} con cita con resultado y hacen falta ${muestraMinima} para medir el % de show.`
      : null;
  const razonDeCierre = (m: MedicionDeCohorte | null) => !m
    ? "Todavía no sabemos qué porcentaje de los shows termina en venta. Se calcula cuando haya shows."
    : m.tasas.conShow < muestraMinima
      ? `En ${m.codigo} van ${m.tasas.conShow} shows y hacen falta ${muestraMinima} para medir el % de cierre.`
      : m.tasas.vendidos < 1
        ? `Ninguno de los ${m.tasas.conShow} shows de ${m.codigo} ha comprado todavía, así que no hay con qué medir el % de cierre.`
        : null;
  const medida = (m: MedicionDeCohorte, origen: OrigenConversion, madurando: boolean): ConversionElegida => ({
    razonShow: m.tasas.razonShow,
    razonCierre: m.tasas.razonCierre,
    objetivoAgendaAVenta: null,
    origen,
    cohorteCodigo: m.codigo,
    muestra: muestraDe(m),
    madurando,
    motivoShow: null,
    motivoCierre: null,
  });
  if (args.objetivo !== null && args.objetivo > 0) {
    const medidaShow = [args.anterior, args.enCurso].find((m) => !!m && m.tasas.deals >= muestraMinima) ?? null;
    return {
      razonShow: medidaShow?.tasas.razonShow ?? razonVacia(razonDeShow(args.enCurso ?? args.anterior) ?? "Sin citas en el periodo"),
      razonCierre: razonVacia("El objetivo de la cohorte reemplaza la conversión medida"),
      objetivoAgendaAVenta: args.objetivo,
      origen: "objetivo_cohorte",
      cohorteCodigo: medidaShow?.codigo ?? null,
      muestra: medidaShow ? muestraDe(medidaShow) : null,
      madurando: medidaShow === args.enCurso ? args.enCurso?.madurando ?? false : false,
      motivoShow: medidaShow ? null : razonDeShow(args.enCurso ?? args.anterior),
      motivoCierre: null,
    };
  }
  if (args.anterior && alcanzaMuestra(args.anterior, muestraMinima)) return medida(args.anterior, "cohorte_anterior", false);
  if (args.enCurso && alcanzaMuestra(args.enCurso, muestraMinima)) return medida(args.enCurso, "cohorte_en_curso", args.enCurso.madurando);

  const enCurso = args.enCurso;
  return {
    razonShow: razonVacia(razonDeShow(enCurso) ?? "Sin citas en el periodo"),
    razonCierre: razonVacia(razonDeCierre(enCurso) ?? "Sin shows en el periodo"),
    objetivoAgendaAVenta: null,
    origen: "sin_conversion",
    cohorteCodigo: enCurso?.codigo ?? null,
    muestra: enCurso ? muestraDe(enCurso) : null,
    madurando: false,
    motivoShow: razonDeShow(enCurso),
    motivoCierre: razonDeCierre(enCurso),
  };
}

export interface ValorDeProyeccion {
  valor: number | null;
  razon: string | null;
}

/**
 * El objetivo de leads por día: el del programa (ADR 0151 punto 5), para todo periodo y con o sin cohorte activa. Se
 * toma de los leads del rango (`leadsDelRango`), que lo leen con `metaLeadsDiaDelProgramaSql`, la misma fuente del Hub
 * y de resumen_del_hub. Lo declara una persona: nunca se sustituye por el requerido calculado.
 */
export function metaDeLeads(leads: { metaLeadsDia: number | null } | null): number | null {
  return leads?.metaLeadsDia ?? null;
}

export interface TramoSemanal {
  tipo: "resto_semana" | "semana" | "final";
  desde: string;
  hasta: string;
  diasHabiles: number;
  ventas: number;
}

export interface ProyeccionDeCohorte {
  cohorte: { codigo: string; metaCupos: number; metaLeadsDia: number | null; fechaCierreVentas: string } | null;
  vendidos: number;
  faltan: number;
  diasHabilesRestantes: number;
  ritmo: ValorDeProyeccion;
  proyeccion: ValorDeProyeccion;
  ventasRequeridasDia: ValorDeProyeccion;
  showsRequeridosDia: ValorDeProyeccion;
  agendasRequeridasDia: ValorDeProyeccion;
  leadsRequeridosDia: ValorDeProyeccion;
  repartoSemanal: TramoSemanal[];
  supuestos: {
    /** Muestra mínima configurada para confiar en las tasas del programa. */
    muestraMinima: number;
    /** La ventana escogida, en días hábiles. */
    ventanaDiasHabiles: VentanaRitmo;
    /** Los días hábiles que de verdad cubre: menos si la venta de la cohorte empezó después. */
    diasHabilesVentana: number;
    ventanaDesde: string;
    ventanaHasta: string;
    /** La ventana se recortó al inicio de ventas de la cohorte. */
    ventanaRecortada: boolean;
    ventasVentana: number;
    agendasVentana: number;
    registrosVentana: number;
    /** Agendas ÷ registros de la ventana: de cada lead, cuántas agendas salen. */
    agendasPorRegistro: number | null;
    conversion: ConversionElegida;
  };
}

export interface DatosParaProyeccion {
  hoy: string;
  cohorte: {
    codigo: string;
    metaCupos: number;
    metaLeadsDia: number | null;
    fechaCierreVentas: string;
  } | null;
  vendidos: number;
  /** Las ventas de la cohorte hasta ayer: con ellas se mide lo que faltaba al abrir hoy (352, DA-5). */
  vendidosAntesDeHoy: number;
  ventasVentana: number;
  agendasVentana: number;
  registrosVentana: number;
  diasHabilesVentana: number;
  ventanaDiasHabiles: VentanaRitmo;
  ventanaDesde: string;
  ventanaHasta: string;
  ventanaRecortada?: boolean;
  conversion: ConversionElegida;
  /** Configuración del programa; los cálculos puros conservan el valor por defecto si no la reciben. */
  muestraMinima?: number;
}

const disponible = (valor: number): ValorDeProyeccion => ({ valor, razon: null });
const noDisponible = (razon: string): ValorDeProyeccion => ({ valor: null, razon });

/** Reparte el faltante desde el siguiente día hábil, conservando exactamente el total. */
export function repartirFaltantePorSemana(args: {
  hoy: string;
  cierre: string;
  faltan: number;
}): TramoSemanal[] {
  const primero = diaHabilSiguiente(args.hoy);
  const dias = diasHabilesEntre(primero, args.cierre);
  if (dias === 0 || args.faltan <= 0) return [];

  const grupos = new Map<string, string[]>();
  let fecha = primero;
  while (fecha <= args.cierre) {
    const semana = lunesDe(fecha);
    grupos.set(semana, [...(grupos.get(semana) ?? []), fecha]);
    fecha = diaHabilSiguiente(fecha);
  }
  const semanaActual = lunesDe(args.hoy);
  return [...grupos.entries()].map(([semana, fechas]) => ({
    tipo: semana === semanaActual ? "resto_semana" : fechas.length === 5 ? "semana" : "final",
    desde: fechas[0],
    hasta: fechas.at(-1)!,
    diasHabiles: fechas.length,
    ventas: args.faltan * fechas.length / dias,
  }));
}

/** Cómo se nombra la ventana en una razón: "los últimos 10 días hábiles" o "desde que empezó la venta". */
function nombreDeVentana(
  datos: Pick<DatosParaProyeccion, "ventanaDiasHabiles" | "ventanaRecortada">,
  de: string = "de la cohorte",
): string {
  return datos.ventanaRecortada
    ? `desde que empezó la venta ${de}`
    : `en los últimos ${datos.ventanaDiasHabiles} días hábiles`;
}

/**
 * Ritmo y proyección al cierre de UNA ventana de ventas (§3.4 de `docs/metricas.md`): ritmo = ventas de la ventana del
 * ritmo ÷ sus días hábiles; proyección = vendidos + ritmo × días hábiles desde mañana hasta el cierre. Es la única
 * fórmula: la usa la cohorte (`calcularProyeccion`) y cada SKU del desglose del Hub (`armarDesglosePorSku`, ADR 0151
 * punto 4), cada uno con su meta, su «llevamos» y su ventana. `de` nombra a quién mide la razón ("de la cohorte",
 * "del SKU"). Sin I/O ni redondeos.
 */
export function ritmoYProyeccion(datos: {
  hoy: string;
  cierre: string;
  vendidos: number;
  ventasVentana: number;
  diasHabilesVentana: number;
  ventanaDiasHabiles: VentanaRitmo;
  ventanaRecortada?: boolean;
  de?: string;
}): { ritmo: ValorDeProyeccion; proyeccion: ValorDeProyeccion; diasHabilesRestantes: number } {
  const ventana = nombreDeVentana(datos, datos.de);
  const diasHabilesRestantes = diasHabilesEntre(diaHabilSiguiente(datos.hoy), datos.cierre);
  const ventanaMasLarga = OPCIONES_VENTANA_RITMO.some((n) => n > datos.ventanaDiasHabiles) && !datos.ventanaRecortada;
  const ritmo = datos.ventasVentana > 0 && datos.diasHabilesVentana > 0
    ? disponible(datos.ventasVentana / datos.diasHabilesVentana)
    : noDisponible(`No hubo ventas ${ventana}, así que no hay ritmo con qué proyectar.${ventanaMasLarga ? " Prueba con una ventana más larga." : ""}`);
  const proyeccion = ritmo.valor === null
    ? noDisponible(ritmo.razon!)
    : disponible(datos.vendidos + ritmo.valor * diasHabilesRestantes);
  return { ritmo, proyeccion, diasHabilesRestantes };
}

/**
 * Cuántas de estas ventas caen en la ventana del ritmo (inclusive). El ritmo se mide sobre la MISMA lista que
 * Llevamos (las ventas que ocupan un cupo de la cohorte o del SKU), filtrada por su día: nunca con otra consulta.
 * Cada elemento es una venta, o `cantidad` ventas de un mismo día (el desglose por SKU las trae agregadas por día).
 */
export function ventasEnLaVentana(
  ventas: readonly { dia: string; cantidad?: number }[], ventana: { desde: string; hasta: string },
): number {
  return ventas.reduce((total, venta) =>
    venta.dia >= ventana.desde && venta.dia <= ventana.hasta ? total + (venta.cantidad ?? 1) : total, 0);
}

/**
 * La ventana del ritmo: los últimos `ventanaDiasHabiles` días hábiles hasta hoy (contando desde el último hábil si hoy
 * es fin de semana), recortados al inicio de ventas y al cierre. La comparten la cohorte (`leerProyeccion`) y cada SKU
 * del desglose del Hub con su propia ventana de ventas.
 */
export function ventanaDelRitmo(args: {
  hoy: string;
  ventanaDiasHabiles: VentanaRitmo;
  inicioVentas: string;
  cierreVentas: string;
}): { desde: string; hasta: string; recortada: boolean; diasHabiles: number } {
  const inicial = inicioDeVentana(args.hoy, args.ventanaDiasHabiles);
  const recortada = args.inicioVentas > inicial;
  const desde = recortada ? args.inicioVentas : inicial;
  const hasta = menor(args.cierreVentas, args.hoy);
  return { desde, hasta, recortada, diasHabiles: diasHabilesEntre(desde, hasta) };
}

/** Fórmulas de Planeación de `docs/metricas.md`, sin I/O ni redondeos de presentación. */
export function calcularProyeccion(datos: DatosParaProyeccion): ProyeccionDeCohorte {
  const agendasPorRegistro = datos.registrosVentana > 0 ? datos.agendasVentana / datos.registrosVentana : null;
  const base = {
    cohorte: datos.cohorte && {
      codigo: datos.cohorte.codigo,
      metaCupos: datos.cohorte.metaCupos,
      metaLeadsDia: datos.cohorte.metaLeadsDia,
      fechaCierreVentas: datos.cohorte.fechaCierreVentas,
    },
    supuestos: {
      muestraMinima: datos.muestraMinima ?? MUESTRA_MINIMA_CONVERSION,
      ventanaDiasHabiles: datos.ventanaDiasHabiles,
      diasHabilesVentana: datos.diasHabilesVentana,
      ventanaDesde: datos.ventanaDesde,
      ventanaHasta: datos.ventanaHasta,
      ventanaRecortada: datos.ventanaRecortada ?? false,
      ventasVentana: datos.ventasVentana,
      agendasVentana: datos.agendasVentana,
      registrosVentana: datos.registrosVentana,
      agendasPorRegistro,
      conversion: datos.conversion,
    },
  };
  if (!datos.cohorte) {
    const valor = noDisponible("No hay una cohorte abierta con fechas de venta. Se configura en la pestaña Programa.");
    return {
      ...base,
      vendidos: 0,
      faltan: 0,
      diasHabilesRestantes: 0,
      ritmo: valor,
      proyeccion: valor,
      ventasRequeridasDia: valor,
      showsRequeridosDia: valor,
      agendasRequeridasDia: valor,
      leadsRequeridosDia: valor,
      repartoSemanal: [],
    };
  }

  const ventana = nombreDeVentana(datos);
  const faltan = Math.max(datos.cohorte.metaCupos - datos.vendidos, 0);
  const { ritmo, proyeccion, diasHabilesRestantes } = ritmoYProyeccion({
    hoy: datos.hoy,
    cierre: datos.cohorte.fechaCierreVentas,
    vendidos: datos.vendidos,
    ventasVentana: datos.ventasVentana,
    diasHabilesVentana: datos.diasHabilesVentana,
    ventanaDiasHabiles: datos.ventanaDiasHabiles,
    ventanaRecortada: datos.ventanaRecortada,
  });
  // La MISMA meta de hoy que Cupos (352): lo que faltaba al abrir hoy entre los habiles que quedan contando hoy.
  const habilesDesdeHoy = diasHabilesEntre(datos.hoy, datos.cohorte.fechaCierreVentas);
  const faltabanAlAbrir = Math.max(datos.cohorte.metaCupos - datos.vendidosAntesDeHoy, 0);
  const ventasRequeridasDia = faltabanAlAbrir === 0
    ? disponible(0)
    : habilesDesdeHoy > 0
      ? disponible(metaDeHoy({
        meta: datos.cohorte.metaCupos,
        vendidosAntesDeHoy: datos.vendidosAntesDeHoy,
        hoy: datos.hoy,
        cierre: datos.cohorte.fechaCierreVentas,
      }))
      : noDisponible("La venta de esta cohorte ya cerró: no quedan días hábiles para repartir lo que falta.");
  const objetivo = datos.conversion.objetivoAgendaAVenta;
  const pctShow = datos.conversion.razonShow.valor;
  const pctCierre = datos.conversion.razonCierre.valor;
  const motivoDeCobertura = (razon: RazonConCobertura, respaldo: string) => razon.motivo
    ?? (razon.faltan > 0 ? `Faltan resultados de citas: ${razon.faltan} de ${razon.base + razon.faltan}` : respaldo);
  const agendasRequeridasDia = ventasRequeridasDia.valor === null
    ? noDisponible(ventasRequeridasDia.razon!)
    : ventasRequeridasDia.valor === 0
      ? disponible(0)
      : objetivo !== null && objetivo > 0
        ? disponible(ventasRequeridasDia.valor / objetivo)
        : pctCierre !== null && pctCierre > 0 && pctShow !== null && pctShow > 0
          ? disponible((ventasRequeridasDia.valor / pctCierre) / pctShow)
          : noDisponible(pctShow === null
            ? datos.conversion.motivoShow ?? motivoDeCobertura(datos.conversion.razonShow, "Todavía no sabemos qué porcentaje de las agendas llega al show.")
            : datos.conversion.motivoCierre ?? motivoDeCobertura(datos.conversion.razonCierre, "Todavía no sabemos qué porcentaje de los shows termina en venta."));
  const showsRequeridosDia = ventasRequeridasDia.valor === null
    ? noDisponible(ventasRequeridasDia.razon!)
    : ventasRequeridasDia.valor === 0
      ? disponible(0)
      : objetivo !== null
        ? pctShow !== null
          ? disponible(agendasRequeridasDia.valor! * pctShow)
          : noDisponible(datos.conversion.motivoShow ?? motivoDeCobertura(datos.conversion.razonShow, "Todavía no sabemos qué porcentaje de las agendas llega al show."))
        : pctCierre !== null && pctCierre > 0
          ? disponible(ventasRequeridasDia.valor / pctCierre)
          : noDisponible(datos.conversion.motivoCierre ?? motivoDeCobertura(datos.conversion.razonCierre, "Todavía no sabemos qué porcentaje de los shows termina en venta."));
  const leadsRequeridosDia = agendasRequeridasDia.valor === null
    ? noDisponible(ventasRequeridasDia.valor !== null
      ? "Sale de las agendas por día, que todavía no se pueden calcular."
      : agendasRequeridasDia.razon!)
    : agendasRequeridasDia.valor === 0
      ? disponible(0)
      : agendasPorRegistro !== null && agendasPorRegistro > 0
        ? disponible(agendasRequeridasDia.valor / agendasPorRegistro)
        : noDisponible(datos.registrosVentana === 0
          ? `No entraron leads ${ventana}, así que no sabemos cuántos hacen falta para una agenda.`
          : `Ninguno de los leads que entraron ${ventana} agendó, así que no sabemos cuántos hacen falta para una agenda.`);

  return {
    ...base,
    vendidos: datos.vendidos,
    faltan,
    diasHabilesRestantes,
    ritmo,
    proyeccion,
    ventasRequeridasDia,
    showsRequeridosDia,
    agendasRequeridasDia,
    leadsRequeridosDia,
    repartoSemanal: repartirFaltantePorSemana({
      hoy: datos.hoy,
      cierre: datos.cohorte.fechaCierreVentas,
      faltan,
    }),
  };
}

function inicioDeVentana(hoy: string, diasHabiles: number): string {
  // Un fin de semana no es el primer día de la ventana: se cuenta desde el último hábil.
  let fecha = esDiaHabil(hoy) ? hoy : diaHabilAnterior(hoy);
  for (let i = 1; i < diasHabiles; i++) fecha = diaHabilAnterior(fecha);
  return fecha;
}

const total = <T extends "agendas" | "envios">(
  filas: Array<Record<T, number>>,
  medida: T,
) => filas.reduce((suma, fila) => suma + fila[medida], 0);

const menor = (a: string, b: string) => (a < b ? a : b);

async function cohortesParaProyeccion(db: Db, programId: string, hoy: string) {
  return unaVezPorSolicitud(db, claveDe("cohortesParaProyeccion", programId, hoy), () => db.select({
    id: cohorts.id,
    codigo: cohorts.codigo,
    estado: estadoDeCohorteSql(hoy),
    // La meta de cupos sale de los SKUs del ciclo; la de leads, del programa (ADR 0151 puntos 4 y 5).
    metaCupos: metaCuposDelCicloSql(),
    metaLeadsDia: metaLeadsDiaDelProgramaSql(),
    fechaInicioVentas: cohorts.fechaInicioVentas,
    fechaCierreVentas: cohorts.fechaCierreVentas,
  }).from(cohorts).where(eq(cohorts.programId, programId)));
}

/** Lee una sola frontera de programa y delega todos los conteos a la capa de hechos y al grupo del ADR 0079. */
export async function leerProyeccion(
  { programId, hoy, ahora = new Date(), ventanaDiasHabiles = VENTANA_RITMO_POR_DEFECTO }: {
    programId: string;
    hoy: string;
    ahora?: Date;
    ventanaDiasHabiles?: VentanaRitmo;
  },
  db: Db = dbDeLaApp,
): Promise<ProyeccionDeCohorte> {
  const ventanaInicial = inicioDeVentana(hoy, ventanaDiasHabiles);
  const [programa] = await muestraMinimaDelPrograma(db, programId);
  const muestraMinima = programa?.muestraMinima ?? MUESTRA_MINIMA_CONVERSION;
  const cohortes = await cohortesParaProyeccion(db, programId, hoy);
  const cohorte = cohortes.find((c) => c.estado === "activo");

  if (!cohorte?.fechaInicioVentas || !cohorte.fechaCierreVentas) {
    return calcularProyeccion({
      hoy,
      cohorte: null,
      vendidos: 0,
      vendidosAntesDeHoy: 0,
      ventasVentana: 0,
      agendasVentana: 0,
      registrosVentana: 0,
      diasHabilesVentana: 0,
      ventanaDiasHabiles,
      ventanaDesde: ventanaInicial,
      ventanaHasta: hoy,
      conversion: elegirConversion({ objetivo: null, anterior: null, enCurso: null }),
      muestraMinima,
    });
  }

  const {
    desde: ventanaDesde, hasta: ventanaHasta, recortada: ventanaRecortada, diasHabiles: diasHabilesVentana,
  } = ventanaDelRitmo({
    hoy, ventanaDiasHabiles, inicioVentas: cohorte.fechaInicioVentas, cierreVentas: cohorte.fechaCierreVentas,
  });
  const rangoVentana = { desde: ventanaDesde, hasta: ventanaHasta };
  const [objetivo] = await metaActivaDeObjetivo(db, cohorte.id, "conversion_agenda_venta", null);
  // El ritmo cuenta las MISMAS ventas que Llevamos (las que ocupan un cupo, `ventasDeLaCohorte`): la proyección es de
  // cupos, y un 1:1 vendido en la ventana no puede acelerarla (525 fase 4b; antes contaba toda venta de la cohorte).
  const [ventasDeLaCohorteHoy, agendasVentana, registrosVentana] = await Promise.all([
    ventasDeLaCohorte(db, cohorte.id, hoy),
    // Mismo universo que los registros (C-18): el programa entero, no solo la cohorte.
    agruparAgendas(db, { programId, rango: rangoVentana, agruparPor: [] }),
    agruparEnvios(db, { programId, rango: rangoVentana, agruparPor: [], universo: "completos" }),
  ]);

  const anterior = cohorteAnterior(cohortes, cohorte.id);
  const medir = async (c: { codigo: string; fechaInicioVentas: string | null; fechaCierreVentas: string | null }) => {
    if (!c.fechaInicioVentas || !c.fechaCierreVentas) return null;
    const grupo = await grupoDeCitas(db, {
      programId,
      rango: { desde: c.fechaInicioVentas, hasta: menor(c.fechaCierreVentas, hoy) },
      ahora,
    });
    return { codigo: c.codigo, tasas: grupo.tasas, pendientes: grupo.pendientes.length, madurando: grupo.madurando };
  };
  const medidaAnterior = anterior ? await medir(anterior) : null;
  const necesitaEnCurso = !alcanzaMuestra(medidaAnterior, muestraMinima)
    || (!!objetivo && (medidaAnterior?.tasas.deals ?? 0) < muestraMinima);
  const medidaEnCurso = necesitaEnCurso ? await medir(cohorte) : null;

  return calcularProyeccion({
    hoy,
    cohorte: {
      codigo: cohorte.codigo,
      metaCupos: cohorte.metaCupos,
      metaLeadsDia: cohorte.metaLeadsDia,
      fechaCierreVentas: cohorte.fechaCierreVentas,
    },
    vendidos: ventasDeLaCohorteHoy.length,
    vendidosAntesDeHoy: ventasDeLaCohorteHoy.filter((venta) => venta.dia < hoy).length,
    ventasVentana: ventasEnLaVentana(ventasDeLaCohorteHoy, rangoVentana),
    agendasVentana: total(agendasVentana, "agendas"),
    registrosVentana: total(registrosVentana, "envios"),
    diasHabilesVentana,
    ventanaDiasHabiles,
    ventanaDesde,
    ventanaHasta,
    ventanaRecortada,
    conversion: elegirConversion({
      objetivo: objetivo ? Number(objetivo.meta) / 100 : null,
      anterior: medidaAnterior,
      enCurso: medidaEnCurso,
      muestraMinima,
    }),
    muestraMinima,
  });
}
