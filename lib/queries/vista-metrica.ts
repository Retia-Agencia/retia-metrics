import { listaDeTablaAdmiteCorte, listaDelEmbudoComercialAdmiteCorte } from "@/lib/queries/filtros-de-lista";
import { resolverCorteDePauta } from "@/lib/pauta/corte-de-pauta";
import { opcionesDeCorteDePauta } from "@/lib/pauta/opciones-de-corte";
import { createHash } from "node:crypto";
import { noShowPorDeal } from "@/lib/deals/resultados-de-llamada";
import { parsearPeriodoUrl, resolverPeriodo, type PeriodoResuelto } from "@/lib/periodo";
import { cohorteDelHub, contextoDelFiltro } from "@/lib/queries/cohorte-del-hub";
import {
  desglosesDelResumen,
  listaDeMetrica,
  fechasDeMetrica,
  METRICAS_FOTO_DE_HOY,
  resumenDeDeals,
  resumenDeMetrica,
  type DesglosesDelResumen,
  type Metrica,
  type ResumenDeMetrica,
} from "@/lib/queries/metricas-con-filas";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { enlaceConVuelta } from "@/lib/navegacion/volver";
import {
  BUCKETS_DE_ANTIGUEDAD,
  CLAVE_SIN_DUENO,
  METRICAS_DE_EMBUDO_SIN_PERIODO,
  leerEmbudoConMiembros,
  miembrosDeLaCifra,
  type MetricaDeEmbudo,
  type SubconjuntoDelEmbudo,
} from "@/lib/queries/embudo-con-filas";
import { PASOS_DE_CONVERSION } from "@/lib/queries/embudo-etapas";
import { grupoDeCitas, gruposPorSemana, miembrosDe, pendientesDe } from "@/lib/queries/tasas-del-grupo";
import { cajaConMonedaDelPrograma, dineroPorCloserDelRango, type Rango } from "@/lib/queries/dashboard";
import type { DineroDeVentas } from "@/lib/queries/dinero-de-ventas";
import { lunesDe, sumarDias } from "@/lib/dias-habiles";
import { db as dbDeLaApp } from "@/lib/db";
import { users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { veEquipoComercial, type Rol } from "@/lib/auth/roles";
import type { NivelPauta, PasoPauta } from "@/lib/queries/roas-de-pauta";
import type { OrigenEmbudoComercial } from "@/lib/queries/embudo-comercial";
import { gruposDeCajaPorCloser } from "@/lib/queries/hechos/abono";
import type { TipoDeCierre, TipoDeCita } from "@/lib/deals/tipo-de-cita";

/**
 * Codigo opaco estable de una CLAVE de closer (ticket 167): el sha256 de la
 * `claveCloser` (`users.id` o `historico:<texto>`). Viaja en el href de la lista sin
 * exponer el id interno ni el texto. Para un closer historico sin cuenta sigue
 * sirviendo, porque la clave ya trae su texto normalizado.
 */
export function codigoDeCloser(claveCloser: string): string {
  return createHash("sha256").update(claveCloser).digest("hex");
}

export interface DetalleDeCifra {
  resumen: ResumenDeMetrica;
  /** El resumen partido por closer, etapa y antigüedad (ADR 0067 punto 5), ya legible. */
  desgloses: DesglosesDelResumen;
  href: string;
  /** Una foto de hoy que el periodo no acota (las banderas del 191, los abiertos del embudo). */
  fotoDeHoy?: boolean;
}

/** Cómo se lee una etapa en el resumen y en la lista. */
export function nombreDeEtapa(etapa: string): string {
  return NOMBRE_DE_ETAPA[etapa as EtapaDeal] ?? etapa;
}

/** Las cifras de las tarjetas del dashboard; las del 138 viven en su propia vista. */
const METRICAS_DEL_TABLERO = [
  "caja",
  "agendas",
  "canceladas",
  "shows",
  "shows_sin_grain",
  "cierres",
  "cortesias",
  "leads",
  "contratado",
  "sin_resultado",
  "atendidos_sin_valor",
  "atendidos_sin_grain",
  "perdidos_con_pagos",
  "grupo_citas",
  "grupo_shows",
  "grupo_vendidos",
  "grupo_sin_show",
  "grupo_pendientes",
] as const;
export type DetallesDelDashboard = Record<(typeof METRICAS_DEL_TABLERO)[number], DetalleDeCifra>;

export function urlDeLista({
  slug,
  metrica,
  periodo,
  origen,
  claveCloser,
  moneda,
  cohorteId,
  nombreDeSku,
  skuId,
  subconjunto,
  filtrosDeOrigen,
  escalera,
  pauta,
  origenDeal,
  tipoDeCita,
  tipoDeCierre,
}: {
  slug: string;
  metrica: Metrica;
  periodo: PeriodoResuelto;
  origen: string;
  claveCloser?: string | null;
  moneda?: string;
  cohorteId?: string | null;
  nombreDeSku?: string | null;
  skuId?: string | null;
  subconjunto?: SubconjuntoDelEmbudo;
  filtrosDeOrigen?: { source?: string | null; medium?: string | null; campaign?: string | null; resultado?: "show" | "no_show"; categoria?: "con_utm" | "sin_utm" | "macro" | "pieza_desconocida"; tipo?: "completo" | "parcial"; area?: string; canal?: string | null };
  /** Solo la escalera de conversión (ADR 0109): el escalón y la calidad de la cifra. */
  escalera?: { escalon?: string; grupo?: string; calidad?: string; pago?: "completo" | "parcial" };
  pauta?: { nivel: NivelPauta; id?: string; paso: PasoPauta };
  origenDeal?: OrigenEmbudoComercial;
  tipoDeCita?: TipoDeCita;
  tipoDeCierre?: TipoDeCierre;
  area?: string;
}): string {
  const q = new URLSearchParams({ metrica, periodo: "custom", a_desde: periodo.a.desde, a_hasta: periodo.a.hasta });
  if (subconjunto?.etapa) q.set("etapa", subconjunto.etapa);
  if (subconjunto?.antiguedad) q.set("antiguedad", subconjunto.antiguedad);
  if (escalera?.escalon) q.set("escalon", escalera.escalon);
  if (escalera?.grupo) q.set("grupo", escalera.grupo);
  if (escalera?.calidad) q.set("calidad", escalera.calidad);
  if (escalera?.pago) q.set("pago", escalera.pago);
  if (pauta) {
    q.set("nivel", pauta.nivel);
    if (pauta.id) q.set("id", pauta.id);
    q.set("paso", pauta.paso);
  }
  if (periodo.b) {
    q.set("b_desde", periodo.b.desde);
    q.set("b_hasta", periodo.b.hasta);
  } else {
    // Sin comparación en el origen, la lista no inventa una (ticket 188): sin esta marca,
    // `resolverPeriodo` le calcularía un B por hábiles al rango libre.
    q.set("sin_b", "1");
  }
  if (claveCloser) q.set("closer", codigoDeCloser(claveCloser));
  if (moneda) q.set("moneda", moneda);
  if (cohorteId) q.set("cohorte", cohorteId);
  if (nombreDeSku) q.set("sku_nombre", nombreDeSku);
  if (skuId) q.set("sku", skuId);
  if (origenDeal) q.set("origen", origenDeal);
  if (tipoDeCita) q.set("tipo_de_cita", tipoDeCita);
  if (tipoDeCierre) q.set("tipo_de_cierre", tipoDeCierre);
  if (filtrosDeOrigen?.source !== undefined) q.set("source", filtrosDeOrigen.source ?? "__null__");
  if (filtrosDeOrigen?.medium !== undefined) q.set("medium", filtrosDeOrigen.medium ?? "__null__");
  if (filtrosDeOrigen?.campaign !== undefined) q.set("campaign", filtrosDeOrigen.campaign ?? "__null__");
  if (filtrosDeOrigen?.resultado) q.set("resultado", filtrosDeOrigen.resultado);
  if (filtrosDeOrigen?.categoria) q.set("categoria", filtrosDeOrigen.categoria);
  if (filtrosDeOrigen?.tipo) q.set("tipo", filtrosDeOrigen.tipo);
  if (filtrosDeOrigen?.area) q.set("area", filtrosDeOrigen.area);
  if (filtrosDeOrigen?.canal !== undefined) q.set("canal", filtrosDeOrigen.canal ?? "__null__");
  return enlaceConVuelta(`/p/${encodeURIComponent(slug)}/hub/lista?${q}`, origen);
}

export interface EntradaDeDetalles {
  programId: string;
  slug: string;
  hoy: string;
  periodo: PeriodoResuelto;
  /** La clave de identidad del closer (ticket 167): `users.id` o `historico:<texto>`. */
  claveCloser: string | null;
  /** El filtro de cohorte del Hub (377): `null` o ausente = todas. Acota la cifra y viaja a su lista. */
  cohorteId?: string | null;
  nombreDeSku?: string | null;
  skuId?: string | null;
  origenDeal?: OrigenEmbudoComercial;
  tipoDeCita?: TipoDeCita;
  tipoDeCierre?: TipoDeCierre;
  area?: string;
  /**
   * El origen de la pantalla que arma estos detalles (ticket 174, 197): se pega como
   * `?desde=` al href de cada lista para que su "Volver" regrese a la pestaña y el filtro
   * de donde salió. Solo por `enlaceConVuelta`; sin un origen válido el href queda igual.
   */
  origen: string;
  /** El instante que decide qué cita ya pasó (las futuras); por defecto, ahora. */
  ahora?: Date;
}

/** El resumen de UNA cifra del periodo A y el enlace a su lista. Solo agregados SQL. */
export async function detalleDeCifra(metrica: Metrica, entrada: EntradaDeDetalles, db: Db = dbDeLaApp): Promise<DetalleDeCifra> {
  const claveCloser = entrada.claveCloser;
  const [resumen] = await resumenDeMetrica(metrica, { ...entrada, rango: entrada.periodo.a, claveCloser }, db);
  const href = urlDeLista({
    slug: entrada.slug, metrica, periodo: entrada.periodo, origen: entrada.origen, claveCloser,
    cohorteId: entrada.cohorteId, nombreDeSku: entrada.nombreDeSku, skuId: entrada.skuId, origenDeal: entrada.origenDeal,
    filtrosDeOrigen: entrada.area ? { area: entrada.area } : undefined,
  });
  return {
    resumen,
    desgloses: desglosesDelResumen(resumen.grupos, nombreDeEtapa),
    href,
    fotoDeHoy: METRICAS_FOTO_DE_HOY.includes(metrica),
  };
}

/** Solo agregados SQL: abrir el diálogo nunca descarga filas de negocio. */
export async function detallesDelDashboard(entrada: EntradaDeDetalles, db: Db = dbDeLaApp): Promise<DetallesDelDashboard> {

  const entradas = await Promise.all(
    METRICAS_DEL_TABLERO.map(async (metrica) => [metrica, await detalleDeCifra(metrica, entrada, db)] as const),
  );
  return Object.fromEntries(entradas) as DetallesDelDashboard;
}

/**
 * Las celdas del comparativo entre closers que abren su lista (ticket 188). Las tasas abren el
 * grupo del ADR 0079 sobre el que se calculan: el % de show su grupo de citas, el % de cierre
 * los del grupo con show.
 */
export const CELDAS_DEL_COMPARATIVO = ["agendas", "shows", "grupo_citas", "cierres", "grupo_shows", "caja", "grupo_pendientes"] as const;
export type CeldaDelComparativo = (typeof CELDAS_DEL_COMPARATIVO)[number];
/** Por la clave de cada fila del comparativo (`users.id` o `historico:<texto>`). */
export type DetallesDelComparativo = Record<string, Record<CeldaDelComparativo, DetalleDeCifra>>;

/**
 * Cada celda es la lista de ESE closer en esa métrica: el filtro por clave de toda lista, así que
 * la celda y su lista no pueden discrepar. El comparativo sigue sin filtrarse (ADR 0023); lo que se
 * acota es la lista de una celda.
 */
export async function detallesDelComparativo(
  entrada: Omit<EntradaDeDetalles, "claveCloser">,
  claves: readonly string[],
  db: Db = dbDeLaApp,
  ahora: Date = new Date(),
): Promise<DetallesDelComparativo> {
  if (claves.length === 0) {
    // Conserva el costo fijo previo de esta función; no abre las cuatro lecturas por conjunto sin filas.
    await grupoDeCitas(db, { programId: entrada.programId, rango: entrada.periodo.a, ahora });
    return {};
  }
  return detallesDelComparativoConDinero(entrada, claves, db, ahora);
}

async function detallesDelComparativoConDinero(
  entrada: Omit<EntradaDeDetalles, "claveCloser">,
  claves: readonly string[],
  db: Db,
  ahora: Date,
  dineroPendiente?: Promise<Map<string, DineroDeVentas>>,
): Promise<DetallesDelComparativo> {
  // Cada fuente se carga UNA vez sin closer. Sus grupos ya traen `claveCloser`, calculada por la
  // misma expresión central que usa el filtro SQL; las filas del comparativo se acotan en memoria.
  const metricasPorConjunto = ["agendas", "shows", "cierres"] as const;
  const [grupo, resumenes, gruposDeCaja, dineroPorCloser] = await Promise.all([
    grupoDeCitas(db, { programId: entrada.programId, rango: entrada.periodo.a, ahora }),
    Promise.all(metricasPorConjunto.map(async (metrica) => {
      const [resumen] = await resumenDeMetrica(metrica, {
        ...entrada,
        rango: entrada.periodo.a,
        claveCloser: null,
      }, db);
      return [metrica, resumen] as const;
    })),
    gruposDeCajaPorCloser(db, {
      programId: entrada.programId,
      rango: entrada.periodo.a,
      cohorteId: entrada.cohorteId,
      nombreDeSku: entrada.nombreDeSku,
      skuId: entrada.skuId,
      hoy: entrada.hoy,
    }),
    dineroPendiente ?? dineroPorCloserDelRango(
        { programId: entrada.programId, rango: entrada.periodo.a, cohorteId: entrada.cohorteId },
        claves,
        db,
      ),
  ]);
  const resumenPorMetrica = {
    ...Object.fromEntries(resumenes),
    caja: { programId: entrada.programId, disponible: true, subtotal: { cantidad: 0, caja: [] }, grupos: [] },
  } as unknown as Record<"agendas" | "shows" | "cierres" | "caja", ResumenDeMetrica>;
  const deGrupo = (metrica: "grupo_citas" | "grupo_shows" | "grupo_pendientes", clave: string): DetalleDeCifra => {
    const miembros = metrica === "grupo_pendientes"
      ? pendientesDe(grupo, clave)
      : miembrosDe(grupo, clave).filter((m) => metrica === "grupo_citas" || m.conShow);
    return detalleDeDeals(entrada, metrica, resumenDeDeals(entrada.programId, miembros, entrada.hoy), clave);
  };
  const filas = claves.map((clave) => {
    const celdas = CELDAS_DEL_COMPARATIVO.map((metrica) =>
      [
        metrica,
        metrica === "grupo_citas" || metrica === "grupo_shows" || metrica === "grupo_pendientes"
          ? deGrupo(metrica, clave)
          : detalleDelResumen(
              entrada,
              metrica,
              resumenPorMetrica[metrica],
              clave,
              metrica === "cierres" ? dineroPorCloser.get(clave) : undefined,
              metrica === "caja"
                ? gruposDeCaja
                    .filter((grupo) => grupo.claveReparto === clave || grupo.claveCloser === clave)
                    .map(({ claveReparto: _claveReparto, ...grupo }) => grupo)
                : undefined,
            ),
      ] as const);
    return [clave, Object.fromEntries(celdas) as Record<CeldaDelComparativo, DetalleDeCifra>] as const;
  });
  return Object.fromEntries(filas);
}

/** Reparte un resumen agregado por la clave de identidad que produjo su propio SQL. */
function detalleDelResumen(
  entrada: Omit<EntradaDeDetalles, "claveCloser">,
  metrica: "agendas" | "shows" | "cierres" | "caja",
  resumen: ResumenDeMetrica,
  claveCloser: string,
  dinero?: DineroDeVentas,
  gruposYaFiltrados?: ResumenDeMetrica["grupos"],
): DetalleDeCifra {
  const grupos = gruposYaFiltrados ?? resumen.grupos.filter((grupo) => grupo.claveCloser === claveCloser);
  const caja = new Map<string, number>();
  let cantidad = 0;
  for (const grupo of grupos) {
    cantidad += grupo.cantidad;
    if (grupo.moneda !== null && grupo.monto !== null) {
      caja.set(grupo.moneda, (caja.get(grupo.moneda) ?? 0) + grupo.monto);
    }
  }
  const subtotal = {
    cantidad,
    caja: dinero
      ? [{ moneda: "USD", total: dinero.vendido }]
      : metrica === "caja"
        ? cajaConMonedaDelPrograma([...caja].map(([moneda, total]) => ({ moneda, total: Math.round(total * 100) / 100 })))
        : [...caja].map(([moneda, total]) => ({ moneda, total: Math.round(total * 100) / 100 })),
  };
  const resumenDelCloser: ResumenDeMetrica = {
    programId: resumen.programId,
    disponible: resumen.disponible,
    subtotal,
    ...(dinero ? { dinero } : {}),
    grupos,
  };
  return {
    resumen: resumenDelCloser,
    desgloses: desglosesDelResumen(grupos, nombreDeEtapa),
    href: urlDeLista({
      slug: entrada.slug,
      metrica,
      periodo: entrada.periodo,
      origen: entrada.origen,
      claveCloser,
      cohorteId: entrada.cohorteId,
      origenDeal: entrada.origenDeal,
    }),
    fotoDeHoy: METRICAS_FOTO_DE_HOY.includes(metrica),
  };
}

/** El detalle de una cifra cuyo resumen ya se armó en memoria: su desglose y su enlace a la lista. */
function detalleDeDeals(
  entrada: Omit<EntradaDeDetalles, "claveCloser">,
  metrica: Metrica,
  resumen: ResumenDeMetrica,
  claveCloser: string | null,
  subconjunto?: SubconjuntoDelEmbudo,
): DetalleDeCifra {
  const href = urlDeLista({ slug: entrada.slug, metrica, periodo: entrada.periodo, origen: entrada.origen, claveCloser, cohorteId: entrada.cohorteId, nombreDeSku: entrada.nombreDeSku, skuId: entrada.skuId, subconjunto });
  return {
    resumen,
    desgloses: desglosesDelResumen(resumen.grupos, nombreDeEtapa),
    href,
    fotoDeHoy: (METRICAS_DE_EMBUDO_SIN_PERIODO as readonly Metrica[]).includes(metrica),
  };
}

/** Las cifras del embudo por etapas que abren su lista (ticket 188). */
export interface DetallesDelEmbudo {
  entraron: DetalleDeCifra;
  pasos: Record<string, DetalleDeCifra>;
  siguen: Record<string, DetalleDeCifra>;
  perdidos: Record<string, DetalleDeCifra>;
  otros: Record<string, DetalleDeCifra>;
  tiempo: Record<string, DetalleDeCifra>;
  /** Por `etapa` + `\u0000` + `users.id` del dueño (vacío sin dueño), como las filas de la tabla. */
  abiertos: Record<string, DetalleDeCifra>;
  sinDueno: Record<string, DetalleDeCifra>;
}

export function claveDeAbiertos(etapa: string, ownerUserId: string | null): string {
  return `${etapa}\u0000${ownerUserId ?? ""}`;
}

/**
 * Todas las cifras del embudo por etapas con su resumen y su enlace, desde UNA carga del embudo:
 * el mismo cálculo que la lista vuelve a hacer con la métrica, la etapa y el rango.
 */
export async function detallesDelEmbudo(
  entrada: Omit<EntradaDeDetalles, "claveCloser">,
  db: Db = dbDeLaApp,
  ahora: Date = new Date(),
): Promise<DetallesDelEmbudo> {
  const embudo = await leerEmbudoConMiembros(db, { programId: entrada.programId, rango: entrada.periodo.a, cohorteId: entrada.cohorteId }, ahora);
  const detalle = (metrica: MetricaDeEmbudo, subconjunto: SubconjuntoDelEmbudo, claveCloser: string | null = null) =>
    detalleDeDeals(
      entrada,
      metrica,
      resumenDeDeals(entrada.programId, miembrosDeLaCifra(embudo, metrica, subconjunto, claveCloser), entrada.hoy),
      claveCloser,
      subconjunto,
    );
  const { resultado } = embudo;
  const etapasDeLosCaminos = resultado.conversion.porCamino.flatMap((camino) => camino.pasos.map((paso) => paso.etapa));
  const etapasConDetalle = [...new Set<string>([...PASOS_DE_CONVERSION, ...etapasDeLosCaminos])];
  return {
    entraron: detalle("etapa_entraron", {}),
    pasos: Object.fromEntries(etapasConDetalle.map((paso) => [paso, detalle("etapa_paso", { etapa: paso })])),
    siguen: Object.fromEntries(etapasConDetalle.map((paso) => [paso, detalle("etapa_siguen", { etapa: paso })])),
    perdidos: Object.fromEntries(etapasConDetalle.map((paso) => [paso, detalle("etapa_perdidos", { etapa: paso })])),
    otros: Object.fromEntries(PASOS_DE_CONVERSION.map((paso) => [paso, detalle("etapa_otros", { etapa: paso })])),
    tiempo: Object.fromEntries(resultado.tiempoEnEtapa.map((fila) => [fila.etapa, detalle("etapa_tiempo", { etapa: fila.etapa })])),
    abiertos: Object.fromEntries(resultado.abiertos.map((fila) => [
      claveDeAbiertos(fila.etapa, fila.ownerUserId),
      detalle("etapa_abiertos", { etapa: fila.etapa }, fila.ownerUserId ?? CLAVE_SIN_DUENO),
    ])),
    sinDueno: Object.fromEntries(BUCKETS_DE_ANTIGUEDAD.map((bucket) => [bucket, detalle("etapa_sin_dueno", { antiguedad: bucket })])),
  };
}

/**
 * Una semana de agendas (ticket 189): las creadas en ella y las ocurridas (su grupo de citas del ADR
 * 0079) con su show y su no-show. Las futuras van aparte (`ProximaSemana`).
 */
export interface SemanaDeAgendas {
  semana: Rango;
  creadas: DetalleDeCifra;
  ocurridas: DetalleDeCifra;
  shows: DetalleDeCifra;
  noShows: DetalleDeCifra;
  pendientes: DetalleDeCifra;
  /** No-show ÷ ocurridas, sobre las mismas personas; `null` sin ocurridas. */
  pctNoShow: number | null;
}

/** Una semana con agendas que todavía no llegan: agenda, no resultado. */
export interface ProximaSemana {
  semana: Rango;
  futuras: DetalleDeCifra;
}

/**
 * Las agendas futuras DESDE HOY, por la semana de la cita (ticket 189). No dependen del periodo A:
 * "este mes" llega hasta hoy, así que dentro del rango casi nunca habría una. Solo las semanas que
 * tienen alguna; cada una abre su lista con el rango de esa semana.
 */
export async function proximasPorSemana(
  entrada: Omit<EntradaDeDetalles, "claveCloser" | "periodo">,
  db: Db = dbDeLaApp,
  ahora: Date = new Date(),
): Promise<ProximaSemana[]> {
  ahora = entrada.ahora ?? ahora;
  const fechas = await fechasDeMetrica(
    "agendas_futuras",
    { programId: entrada.programId, hoy: entrada.hoy, rango: { desde: entrada.hoy, hasta: HASTA_SIEMPRE }, cohorteId: entrada.cohorteId, ahora },
    db,
  );
  if (fechas.length === 0) return [];
  // Solo las semanas con alguna cita, enteras de lunes a domingo; la primera empieza hoy. Se arman
  // desde las fechas y no recorriendo el calendario: una cita tecleada en 2099 no cuesta mil semanas.
  const semanas = [...new Set(fechas.map((f) => lunesDe(f)))].sort().map((lunes) => ({
    desde: lunes < entrada.hoy ? entrada.hoy : lunes,
    hasta: sumarDias(lunes, 6),
  }));
  return Promise.all(semanas.map(async (semana) => ({
    semana,
    futuras: await detalleDeCifra(
      "agendas_futuras",
      { ...entrada, periodo: { preset: "custom", a: semana, b: null }, claveCloser: null, ahora },
      db,
    ),
  })));
}

/** El techo de "desde hoy en adelante": una fecha que ninguna cita alcanza. */
const HASTA_SIEMPRE = "9999-12-31";

/**
 * Las semanas del periodo A, del programa entero (no se filtran por closer: crear agendas es del
 * programa, ticket 138). Creadas y futuras son el resumen SQL de su lista con el rango de la semana;
 * el grupo sale de UNA lectura de citas (`gruposPorSemana`).
 */
export async function detallesPorSemana(
  entrada: Omit<EntradaDeDetalles, "claveCloser">,
  db: Db = dbDeLaApp,
  ahora: Date = new Date(),
): Promise<SemanaDeAgendas[]> {
  ahora = entrada.ahora ?? ahora;
  const grupos = await gruposPorSemana(db, { programId: entrada.programId, rango: entrada.periodo.a, ahora, cohorteId: entrada.cohorteId });
  return Promise.all(grupos.map(async ({ semana, grupo }) => {
    const deLaSemana = { ...entrada, periodo: { preset: "custom" as const, a: semana, b: null }, claveCloser: null };
    const delGrupo = (metrica: "grupo_citas" | "grupo_shows" | "grupo_sin_show" | "grupo_pendientes") => detalleDeDeals(
      deLaSemana,
      metrica,
      resumenDeDeals(
        entrada.programId,
        metrica === "grupo_pendientes"
          ? grupo.pendientes
          : grupo.miembros.filter((m) => (metrica === "grupo_citas" ? true : metrica === "grupo_shows" ? m.conShow : !m.conShow)),
        entrada.hoy,
      ),
      null,
    );
    const creadas = await detalleDeCifra("agendas_creadas", deLaSemana, db);
    const ocurridas = delGrupo("grupo_citas");
    const noShows = delGrupo("grupo_sin_show");
    return {
      semana,
      creadas,
      ocurridas,
      shows: delGrupo("grupo_shows"),
      noShows,
      pendientes: delGrupo("grupo_pendientes"),
      pctNoShow: noShowPorDeal(noShows.resumen.subtotal.cantidad, ocurridas.resumen.subtotal.cantidad),
    };
  }));
}

/** Lo que Operación comercial necesita además de las tarjetas: el comparativo, el embudo por etapas y las semanas. */
export interface DetallesDeOperacion {
  comparativo: DetallesDelComparativo;
  embudo: DetallesDelEmbudo;
  semanas: SemanaDeAgendas[];
  proximas: ProximaSemana[];
}

export async function detallesDeOperacion(
  entrada: Omit<EntradaDeDetalles, "claveCloser">,
  clavesDelComparativo: readonly string[],
  db: Db = dbDeLaApp,
  dineroPendiente?: Promise<Map<string, DineroDeVentas>>,
): Promise<DetallesDeOperacion> {
  const [comparativo, embudo, semanas, proximas] = await Promise.all([
    clavesDelComparativo.length === 0
      ? detallesDelComparativo(entrada, clavesDelComparativo, db)
      : detallesDelComparativoConDinero(entrada, clavesDelComparativo, db, new Date(), dineroPendiente),
    detallesDelEmbudo(entrada, db),
    detallesPorSemana(entrada, db),
    proximasPorSemana(entrada, db),
  ]);
  return { comparativo, embudo, semanas, proximas };
}

export interface EntradaDeLista {
  programId: string;
  metrica: Metrica;
  busqueda: Record<string, unknown>;
  hoy: string;
  codigoCloser?: string;
  moneda?: string;
  cohorteId?: string | null;
  nombreDeSku?: string | null;
  skuId?: string | null;
  origenDeal?: OrigenEmbudoComercial;
  tipoDeCita?: TipoDeCita;
  tipoDeCierre?: TipoDeCierre;
  /** Solo el embudo por etapas (ticket 188). */
  etapa?: string;
  antiguedad?: string;
  source?: string | null;
  medium?: string | null;
  campaign?: string | null;
  resultado?: "show" | "no_show";
  categoria?: "con_utm" | "sin_utm" | "macro" | "pieza_desconocida";
  tipo?: "completo" | "parcial";
  area?: string;
  canal?: string | null;
  orden?: "envio" | "actividad";
  /** Solo la escalera de conversión (ADR 0109). */
  escalon?: string;
  grupo?: string;
  calidad?: string;
  pago?: "completo" | "parcial";
  nivel?: NivelPauta;
  idMeta?: string;
  paso?: PasoPauta;
  pagina: number;
  /** El instante que decide qué cita ya pasó y la antigüedad sin dueño; por defecto, ahora. */
  ahora?: Date;
}

/** Resuelve el mismo periodo del dashboard, sin cargar el resto de sus métricas. */
export async function vistaDeLista(entrada: EntradaDeLista, db: Db = dbDeLaApp) {
  const { programId, hoy, metrica, codigoCloser, moneda, cohorteId, nombreDeSku, skuId, origenDeal, tipoDeCita, tipoDeCierre, etapa, antiguedad, source, medium, campaign, resultado, categoria, tipo, area, canal, orden, escalon, grupo, calidad, pago, nivel, idMeta, paso, pagina } = entrada;
  const seleccion = parsearPeriodoUrl(entrada.busqueda);
  // Un id de cohorte que no es de este programa se ignora: la lista no se filtra (el programa es frontera).
  const delHub = await cohorteDelHub(db, programId, { parametro: cohorteId ?? undefined, cohorteVieja: seleccion.cohorteVieja });
  const cohorteAplicada = cohorteId && delHub.cohorte?.id === cohorteId ? cohorteId : null;
  const contexto = seleccion.preset === "desde_el_inicio" || seleccion.comparaciones?.length
    ? await contextoDelFiltro(db, programId, delHub.cohorte, hoy)
    : { inicio: null, anterior: null };
  const resuelto = resolverPeriodo(seleccion, { hoy, inicio: contexto.inicio, anterior: contexto.anterior });
  // `sin_b=1`: el origen no comparaba. Se calla también el aviso de "elige B", que aquí no aplica.
  const periodo = entrada.busqueda.sin_b === "1" && !seleccion.b
    ? { ...resuelto, b: null, aviso: seleccion.aviso }
    : resuelto;
  const corte = (metrica === "pauta_meta" || listaDeTablaAdmiteCorte(metrica, area) || listaDelEmbudoComercialAdmiteCorte(metrica)) && typeof entrada.busqueda.corte === "string" && typeof entrada.busqueda.corte_id === "string"
    ? resolverCorteDePauta(await opcionesDeCorteDePauta(db, programId), entrada.busqueda.corte, entrada.busqueda.corte_id) : null;
  const filtros = { ...(corte ? { corte } : {}), programId, hoy, rango: periodo.a, moneda, cohorteId: cohorteAplicada, nombreDeSku, skuId, origenDeal, tipoDeCita, tipoDeCierre, etapa, antiguedad, source, medium, campaign, resultado, categoria, tipo, area, canal, orden, escalon, grupo, calidad, pago, nivel, idMeta, paso, ahora: entrada.ahora ?? new Date() };
  let claveCloser: string | null = null;
  if (codigoCloser) {
    const [sinFiltro] = await resumenDeMetrica(metrica, filtros, db);
    claveCloser = sinFiltro.grupos.map((g) => g.claveCloser).find((c) => codigoDeCloser(c) === codigoCloser) ?? null;
    // El comparativo junta bajo el `users.id` las filas históricas sin FK que traen el texto de
    // esa cuenta (ticket 188); si TODAS sus filas son así, la clave no aparece en los grupos de la
    // lista y se busca entre las cuentas. Filtrar por una cuenta nunca trae filas de otro programa.
    if (claveCloser === null) {
      const cuentas = await db.select({ id: users.id }).from(users);
      claveCloser = cuentas.map((u) => u.id).find((id) => codigoDeCloser(id) === codigoCloser) ?? null;
    }
    // Un código desconocido nunca ensancha el alcance al programa entero.
    if (claveCloser === null) return null;
  }
  const [lista] = await listaDeMetrica(metrica, { ...filtros, claveCloser }, pagina, db);
  return { lista, periodo, claveCloser };
}

function esDetalleDeCifra(valor: unknown): valor is DetalleDeCifra {
  return typeof valor === "object" && valor !== null && "resumen" in valor && "desgloses" in valor && "href" in valor;
}

/**
 * Las cifras sin su lista, para quien no ve el trabajo del equipo comercial (`veEquipoComercial`,
 * ticket 102): cada `DetalleDeCifra`, donde esté anidado, queda no disponible, sin grupos ni
 * desgloses (que nombran a cada closer) y sin enlace. Se proyecta en el SERVIDOR: el desglose por
 * closer nunca viaja al navegador. El número se conserva; `CifraConLista` lo pinta sin abrir nada.
 */
export function sinListas<T>(valor: T): T {
  if (esDetalleDeCifra(valor)) {
    return {
      ...valor,
      resumen: { ...valor.resumen, disponible: false, grupos: [] },
      desgloses: { porCloser: [], porEtapa: [], porAntiguedad: [] },
      href: "",
    } as T;
  }
  if (Array.isArray(valor)) return valor.map(sinListas) as T;
  // Solo objetos planos: un `Date` u otra clase se deja tal cual.
  if (typeof valor === "object" && valor !== null && Object.getPrototypeOf(valor) === Object.prototype) {
    return Object.fromEntries(Object.entries(valor).map(([clave, v]) => [clave, sinListas(v)])) as T;
  }
  return valor;
}

export function proyectarDashboardSegunRol<T>(
  valor: T,
  rol: Rol | null | undefined,
): T {
  return veEquipoComercial(rol) ? valor : sinListas(valor);
}
