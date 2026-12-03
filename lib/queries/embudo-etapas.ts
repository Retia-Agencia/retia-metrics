import { and, asc, eq } from "drizzle-orm";
import { cohorts, deals, dealEtapaHistorial, motivos, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { ETAPAS_EN_ORDEN, esEtapaVendida, type EtapaDeal } from "@/lib/deals/etapas";
import { diaDeCalendario, diasHabilesEntre, esDiaHabil } from "@/lib/dias-habiles";
import { cerradosEn, esReversaDeVenta } from "@/lib/queries/metricas-filtros";
import { tasa, type Rango } from "@/lib/queries/dashboard";
import { vigente } from "@/lib/queries/vigente";
import { etiquetaDeCloser } from "@/lib/closers/identidad";
import { preciosDeReferenciaDeCiclos } from "@/lib/cohortes/precio-de-referencia";
import { dealEnCiclo } from "@/lib/queries/deal-en-ciclo";

/**
 * Lecturas del embudo por etapas (ticket 065).
 *
 * El programa es frontera obligatoria y el loader solo carga deals vigentes. Los
 * rangos se aplican en memoria sobre dias de calendario de Bogota; los abiertos y
 * la antiguedad sin dueno son fotos de `ahora`, por lo que el rango no los filtra.
 * Cada cifra conserva sus ids para abrir exactamente la lista que la produjo.
 */

export const REGLA_TIEMPO_EN_ETAPA = "Suma todas las veces que el deal estuvo en esta etapa.";

export const PASOS_DE_CONVERSION = [
  "en_gestion",
  "contactado",
  "calificado",
  "agendado",
  "atendido",
  "compromiso_verbal",
  "vendido",
  "ganado_completo",
] as const;

export type PasoConversion = (typeof PASOS_DE_CONVERSION)[number];
export type BucketAntiguedad = "0-7" | "8-30" | "31-90" | ">90";

export interface DealParaEmbudo {
  id: string;
  etapa: EtapaDeal;
  ownerUserId: string | null;
  ownerNombre: string | null;
  createdAt: Date;
  precioUsd: number | null;
  motivoNombre: string | null;
  /** Una cortesía no es una venta (ADR 0071 punto 10): nunca llega a los pasos vendidos. */
  cortesia: boolean;
}

export interface HistorialParaEmbudo {
  id: string;
  dealId: string;
  de: EtapaDeal | null;
  a: EtapaDeal;
  fecha: Date;
}

export interface PasoDeConversion {
  paso: PasoConversion;
  llegaron: number;
  dealIds: string[];
  tasaDesdeAnterior: number | null;
  tasaDesdeEntrada: number | null;
  pasaron: number;
  pasaronDealIds: string[];
  siguenAqui: number;
  siguenAquiDealIds: string[];
  perdidosAqui: number;
  perdidosAquiDealIds: string[];
  otros: number;
  otrosDealIds: string[];
}

export interface LecturaDeConversion {
  entraron: number;
  dealIds: string[];
  pasos: PasoDeConversion[];
}

export type CaminoDelEmbudo = "setter" | "llamada";
export type EtapaDelCamino = "en_gestion" | "contactado" | "calificado" | "agendado" | "atendido" | "compromiso_verbal" | "ganado";

export interface PasoDeCamino {
  camino: CaminoDelEmbudo;
  etapa: EtapaDelCamino;
  llegaron: number;
  dealIds: string[];
  pasaron: number;
  pasaronDealIds: string[];
  siguenAqui: number;
  siguenAquiDealIds: string[];
  perdidosAqui: number;
  perdidosAquiDealIds: string[];
}

export interface LecturaPorCamino {
  camino: CaminoDelEmbudo;
  pasos: PasoDeCamino[];
}

export interface ConversionPorPuerta {
  puerta: EtapaDeal;
  deals: number;
  dealIds: string[];
}

export interface ConversionEmbudo {
  /**
   * "Setteo No Calificado" ya no es etapa; con el ADR 0069 los no calificados
   * entran por Potencial (parcial) y Registrado (completo sin High), y el ticket
   * 065 pide leer la conversion con y sin ellos, diciendo cual es cual.
   */
  todas: LecturaDeConversion;
  sinNoCalificados: LecturaDeConversion;
  porPuerta: ConversionPorPuerta[];
  /** Lectura exhaustiva en los dos recorridos comerciales (381, D3.5). */
  porCamino: LecturaPorCamino[];
}

export interface TiempoEnEtapa {
  etapa: EtapaDeal;
  deals: number;
  dealIds: string[];
  promedioDias: number | null;
  medianaDiasHabiles: number | null;
  dealsConVariosTramos: number;
}

export interface AbiertosPorEtapaYOwner {
  etapa: EtapaDeal;
  ownerUserId: string | null;
  ownerNombre: string | null;
  deals: number;
  dealIds: string[];
}

export interface SinDuenoPorAntiguedad {
  bucket: BucketAntiguedad;
  deals: number;
  dealIds: string[];
}

export interface MotivoDePerdida {
  motivo: string;
  deals: number;
  dealIds: string[];
  ticketPerdidoUsd: number;
  dealsSinTicket: number;
  moneda: "USD";
}

export interface ResultadoEmbudoEtapas {
  conversion: ConversionEmbudo;
  tiempoEnEtapa: TiempoEnEtapa[];
  abiertos: AbiertosPorEtapaYOwner[];
  sinDuenoPorAntiguedad: SinDuenoPorAntiguedad[];
  motivosDePerdida: MotivoDePerdida[];
}

export interface EntradaCalculoEmbudo {
  deals: readonly DealParaEmbudo[];
  historial: readonly HistorialParaEmbudo[];
  idsCerrados: readonly string[];
  rango: Rango;
  ahora: Date;
}

interface EntradaDeal {
  puerta: EtapaDeal;
  instante: Date;
}

const MS_POR_DIA = 86_400_000;
const ETAPAS_ABIERTAS: readonly EtapaDeal[] = ETAPAS_EN_ORDEN.filter(
  (etapa) => etapa !== "ganado_completo" && etapa !== "cierre_perdido",
);
const ETAPAS_DE_TIEMPO = ETAPAS_ABIERTAS;
const BUCKETS: readonly BucketAntiguedad[] = ["0-7", "8-30", "31-90", ">90"];
const indiceEtapa: ReadonlyMap<EtapaDeal, number> = new Map<EtapaDeal, number>(
  ETAPAS_EN_ORDEN
    .filter((etapa) => etapa !== "cierre_perdido" && etapa !== "a_futuro")
    .map((etapa, indice) => [etapa, indice]),
);

/** Calcula todas las lecturas sin acceder a la base. */
export function calcularEmbudoEtapas({
  deals: filasDeal,
  historial: filasHistorial,
  idsCerrados,
  rango,
  ahora,
}: EntradaCalculoEmbudo): ResultadoEmbudoEtapas {
  const historialPorDeal = agruparHistorial(filasHistorial);
  const entradaPorDeal = new Map<string, EntradaDeal>();
  for (const deal of filasDeal) {
    const primera = historialPorDeal.get(deal.id)?.[0];
    entradaPorDeal.set(deal.id, primera
      ? { puerta: primera.a, instante: primera.fecha }
      : { puerta: deal.etapa, instante: deal.createdAt });
  }

  const cohorte = filasDeal.filter((deal) => {
    const dia = diaDeCalendario(entradaPorDeal.get(deal.id)!.instante);
    return dia >= rango.desde && dia <= rango.hasta;
  });
  const sinNoCalificados = cohorte.filter((deal) => {
    const puerta = entradaPorDeal.get(deal.id)!.puerta;
    return puerta !== "potencial" && puerta !== "registrado";
  });

  const porPuerta = [...agrupar(cohorte, (deal) => entradaPorDeal.get(deal.id)!.puerta)]
    .map(([puerta, grupo]) => ({ puerta, deals: grupo.length, dealIds: ids(grupo) }))
    .sort((a, b) => posicion(a.puerta) - posicion(b.puerta));

  const abiertosBase = filasDeal.filter((deal) => ETAPAS_ABIERTAS.includes(deal.etapa));
  const abiertos = [...agrupar(abiertosBase, (deal) => `${deal.etapa}\u0000${deal.ownerUserId ?? ""}`)]
    .map(([, grupo]) => ({
      etapa: grupo[0]!.etapa,
      ownerUserId: grupo[0]!.ownerUserId,
      ownerNombre: grupo[0]!.ownerNombre,
      deals: grupo.length,
      dealIds: ids(grupo),
    }))
    .sort((a, b) => posicion(a.etapa) - posicion(b.etapa) || compararOwner(a, b));

  const sinDueno = abiertosBase.filter((deal) => deal.ownerUserId === null);
  // Días de calendario de Bogotá, la misma regla que la antigüedad de toda lista (ticket 188):
  // en horas, un deal de las 18:00 seguía en "0-7" a la mañana del octavo día y su lista decía 8.
  const hoyBogota = diaComoNumero(diaDeCalendario(ahora));
  const porAntiguedad = agrupar(sinDueno, (deal) => bucketDeAntiguedad(
    Math.max(0, hoyBogota - diaComoNumero(diaDeCalendario(entradaPorDeal.get(deal.id)!.instante))),
  ));
  const sinDuenoPorAntiguedad = BUCKETS.map((bucket) => {
    const grupo = porAntiguedad.get(bucket) ?? [];
    return { bucket, deals: grupo.length, dealIds: ids(grupo) };
  });

  const cerrados = new Set(idsCerrados);
  const perdidos = filasDeal.filter((deal) => deal.etapa === "cierre_perdido" && cerrados.has(deal.id));
  const motivosDePerdida = [...agrupar(perdidos, (deal) => deal.motivoNombre ?? "Sin motivo")]
    .map(([motivo, grupo]) => ({
      motivo,
      deals: grupo.length,
      dealIds: ids(grupo),
      ticketPerdidoUsd: grupo.reduce((total, deal) => total + (deal.precioUsd ?? 0), 0),
      dealsSinTicket: grupo.filter((deal) => deal.precioUsd === null).length,
      moneda: "USD" as const,
    }))
    .sort((a, b) => b.deals - a.deals || a.motivo.localeCompare(b.motivo, "es"));

  return {
    conversion: {
      todas: lecturaConversion(cohorte, historialPorDeal),
      sinNoCalificados: lecturaConversion(sinNoCalificados, historialPorDeal),
      porPuerta,
      porCamino: lecturasPorCamino(cohorte, historialPorDeal),
    },
    tiempoEnEtapa: calcularTiempos(filasDeal, historialPorDeal, rango),
    abiertos,
    sinDuenoPorAntiguedad,
    motivosDePerdida,
  };
}

const ETAPAS_POR_CAMINO: Readonly<Record<CaminoDelEmbudo, readonly EtapaDelCamino[]>> = {
  setter: ["en_gestion", "contactado", "calificado"],
  llamada: ["agendado", "atendido", "compromiso_verbal", "ganado"],
};

function lecturasPorCamino(
  cohorte: readonly DealParaEmbudo[],
  historial: ReadonlyMap<string, readonly HistorialParaEmbudo[]>,
): LecturaPorCamino[] {
  return (["setter", "llamada"] as const).map((camino) => {
    const etapas = ETAPAS_POR_CAMINO[camino];
    const llegados = etapas.map((etapa) => {
      const objetivo: EtapaDeal = etapa === "ganado" ? "ganado_parcial" : etapa;
      return cohorte.filter((deal) => camino === "setter"
        ? alcanzoEtapaSetter(deal, historial.get(deal.id) ?? [], etapa)
        : etapaMasLejana(deal, historial.get(deal.id) ?? []) >= posicion(objetivo));
    });
    return {
      camino,
      pasos: etapas.map((etapa, indice) => {
        const llegaron = llegados[indice]!;
        const objetivo: EtapaDeal = etapa === "ganado" ? "ganado_parcial" : etapa;
        const pasaron = etapa === "ganado"
          ? []
          : llegaron.filter((deal) => etapaMasLejana(deal, historial.get(deal.id) ?? []) > posicion(objetivo));
        const pasaronIds = new Set(pasaron.map((deal) => deal.id));
        const restantes = llegaron.filter((deal) => !pasaronIds.has(deal.id));
        // Lo que llegó y no pasó: perdido si hoy está en Cierre Perdido; si no, sigue en el camino,
        // aunque haya vuelto a una etapa anterior (un deal abierto no es una pérdida).
        const perdidosAqui = restantes.filter((deal) => deal.etapa === "cierre_perdido");
        const perdidosIds = new Set(perdidosAqui.map((deal) => deal.id));
        const siguenAqui = restantes.filter((deal) => !perdidosIds.has(deal.id));
        return {
          camino,
          etapa,
          llegaron: llegaron.length,
          dealIds: ids(llegaron),
          pasaron: pasaron.length,
          pasaronDealIds: ids(pasaron),
          siguenAqui: siguenAqui.length,
          siguenAquiDealIds: ids(siguenAqui),
          perdidosAqui: perdidosAqui.length,
          perdidosAquiDealIds: ids(perdidosAqui),
        };
      }),
    };
  });
}

function alcanzoEtapaSetter(
  deal: DealParaEmbudo,
  historial: readonly HistorialParaEmbudo[],
  objetivo: EtapaDelCamino,
): boolean {
  const etapasSetter = ETAPAS_POR_CAMINO.setter;
  const indiceObjetivo = etapasSetter.indexOf(objetivo);
  return [deal.etapa, ...historial.flatMap((fila) => fila.de === null ? [fila.a] : [fila.de, fila.a])]
    .some((etapa) => {
      const indice = etapasSetter.indexOf(etapa as EtapaDelCamino);
      return indice >= indiceObjetivo;
    });
}

function lecturaConversion(
  cohorte: readonly DealParaEmbudo[],
  historial: ReadonlyMap<string, readonly HistorialParaEmbudo[]>,
): LecturaDeConversion {
  let denominadorAnterior = cohorte.length;
  const llegadosPorPaso = PASOS_DE_CONVERSION.map((paso) => {
    const objetivo: EtapaDeal = paso === "vendido" ? "ganado_parcial" : paso;
    return cohorte.filter((deal) => etapaMasLejana(deal, historial.get(deal.id) ?? []) >= posicion(objetivo));
  });
  const pasos = PASOS_DE_CONVERSION.map((paso, indice) => {
    const objetivo: EtapaDeal = paso === "vendido" ? "ganado_parcial" : paso;
    const llegaron = llegadosPorPaso[indice]!;
    const pasaron = llegadosPorPaso[indice + 1] ?? [];
    const pasaronIds = new Set(pasaron.map((deal) => deal.id));
    const restantes = llegaron.filter((deal) => !pasaronIds.has(deal.id));
    const siguenAqui = restantes.filter((deal) => deal.etapa === objetivo && ETAPAS_ABIERTAS.includes(deal.etapa));
    const perdidosAqui = restantes.filter((deal) => deal.etapa === "cierre_perdido"
      && (historial.get(deal.id) ?? []).findLast((fila) => fila.a === "cierre_perdido")?.de === objetivo);
    const clasificados = new Set([...siguenAqui, ...perdidosAqui].map((deal) => deal.id));
    const otros = restantes.filter((deal) => !clasificados.has(deal.id));
    const fila = {
      paso,
      llegaron: llegaron.length,
      dealIds: ids(llegaron),
      tasaDesdeAnterior: tasa(llegaron.length, denominadorAnterior),
      tasaDesdeEntrada: tasa(llegaron.length, cohorte.length),
      pasaron: pasaron.length,
      pasaronDealIds: ids(pasaron),
      siguenAqui: siguenAqui.length,
      siguenAquiDealIds: ids(siguenAqui),
      perdidosAqui: perdidosAqui.length,
      perdidosAquiDealIds: ids(perdidosAqui),
      otros: otros.length,
      otrosDealIds: ids(otros),
    };
    denominadorAnterior = llegaron.length;
    return fila;
  });
  return { entraron: cohorte.length, dealIds: ids(cohorte), pasos };
}

/**
 * La etapa mas lejana a la que llego el deal. Es la gemela en memoria de `ventasConDiaEn` (392): usa
 * `esEtapaVendida` y `esReversaDeVenta`, las mismas listas que `etapaVendida()` y `esMovimientoDeVenta`. Una entrada a Abonado o Completo que una reversa
 * posterior deshizo (anular su abono, ticket 200) no cuenta, y una cortesia no pasa de
 * Compromiso Verbal: los pasos vendidos dicen lo mismo que `ventasConDiaEn`
 * (352: tampoco cuenta una venta que hoy esta en Cierre Perdido).
 */
function etapaMasLejana(deal: DealParaEmbudo, historial: readonly HistorialParaEmbudo[]): number {
  const ultimaReversa = historial.reduce(
    (ultima, fila) => (esReversaDeVenta(fila.de, fila.a) ? Math.max(ultima, fila.fecha.getTime()) : ultima),
    -Infinity,
  );
  const alcanzadas = [
    deal.etapa,
    ...historial
      // Misma regla que el SQL de `esMovimientoDeVenta`: solo una reversa ESTRICTAMENTE posterior
      // deshace la venta, asi que en un empate de instante la venta se conserva en los dos lados.
      // Y un deal que hoy esta en Cierre Perdido ya no es venta (352, DA-1): sus entradas a una etapa
      // vendida no cuentan, igual que en `etapaVendida()` del SQL.
      .filter((fila) => !esEtapaVendida(fila.a) || (deal.etapa !== "cierre_perdido" && fila.fecha.getTime() >= ultimaReversa))
      .map((fila) => fila.a),
  ];
  const maximo = alcanzadas.reduce((max, etapa) => Math.max(max, posicion(etapa)), -1);
  return deal.cortesia ? Math.min(maximo, posicion("compromiso_verbal")) : maximo;
}

function calcularTiempos(
  filasDeal: readonly DealParaEmbudo[],
  historial: ReadonlyMap<string, readonly HistorialParaEmbudo[]>,
  rango: Rango,
): TiempoEnEtapa[] {
  const acumulados = new Map<EtapaDeal, { dealId: string; ms: number; diasHabiles: number; tramos: number }[]>();
  for (const deal of filasDeal) {
    const filas = historial.get(deal.id) ?? [];
    if (filas.length === 0) continue;

    const porEtapa = new Map<EtapaDeal, { ms: number; diasHabiles: number; tramos: number; ultimaSalida: Date | null; abierto: boolean }>();
    let etapaAbierta = filas[0]!.a;
    let inicio = filas[0]!.fecha;
    for (const fila of filas.slice(1)) {
      if (fila.a === etapaAbierta) continue;
      const valor = porEtapa.get(etapaAbierta) ?? { ms: 0, diasHabiles: 0, tramos: 0, ultimaSalida: null, abierto: false };
      valor.ms += fila.fecha.getTime() - inicio.getTime();
      valor.diasHabiles += Math.max(0, diasHabilesEntre(inicio, fila.fecha) - (esDiaHabil(inicio) ? 1 : 0));
      valor.tramos += 1;
      valor.ultimaSalida = fila.fecha;
      porEtapa.set(etapaAbierta, valor);
      etapaAbierta = fila.a;
      inicio = fila.fecha;
    }
    if (deal.etapa === etapaAbierta) {
      const valor = porEtapa.get(etapaAbierta) ?? { ms: 0, diasHabiles: 0, tramos: 0, ultimaSalida: null, abierto: false };
      valor.abierto = true;
      porEtapa.set(etapaAbierta, valor);
    }

    for (const [etapa, valor] of porEtapa) {
      if (valor.abierto || !valor.ultimaSalida) continue;
      const diaSalida = diaDeCalendario(valor.ultimaSalida);
      if (diaSalida < rango.desde || diaSalida > rango.hasta) continue;
      const grupo = acumulados.get(etapa) ?? [];
      grupo.push({ dealId: deal.id, ms: valor.ms, diasHabiles: valor.diasHabiles, tramos: valor.tramos });
      acumulados.set(etapa, grupo);
    }
  }

  return ETAPAS_DE_TIEMPO.map((etapa) => {
    const grupo = acumulados.get(etapa) ?? [];
    return {
      etapa,
      deals: grupo.length,
      dealIds: grupo.map((fila) => fila.dealId),
      promedioDias: grupo.length === 0
        ? null
        : grupo.reduce((total, fila) => total + fila.ms, 0) / grupo.length / MS_POR_DIA,
      medianaDiasHabiles: grupo.length < 5 ? null : mediana(grupo.map((fila) => fila.diasHabiles)),
      dealsConVariosTramos: grupo.filter((fila) => fila.tramos > 1).length,
    };
  });
}

function mediana(valores: readonly number[]): number {
  const ordenados = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 === 0
    ? (ordenados[medio - 1]! + ordenados[medio]!) / 2
    : ordenados[medio]!;
}

/** Carga las filas del programa y delega todas las reglas al nucleo puro. */
export async function embudoPorEtapas(
  db: Db,
  { programId, rango, cohorteId }: { programId: string; rango: Rango; cohorteId?: string | null },
  ahora: Date = new Date(),
): Promise<ResultadoEmbudoEtapas> {
  return calcularEmbudoEtapas(await cargarEntradaDelEmbudo(db, { programId, rango, cohorteId }, ahora));
}

/**
 * Las filas que el nucleo puro necesita, tal como las lee la cifra del dashboard. La lista de
 * cada cifra (ticket 188) carga LO MISMO y recalcula, asi que no puede discrepar de la cifra.
 */
export function cargarEntradaDelEmbudo(
  db: Db,
  alcance: { programId: string; rango: Rango; cohorteId?: string | null },
  ahora: Date = new Date(),
): Promise<EntradaCalculoEmbudo> {
  return unaVezPorSolicitud(db, claveDe("cargarEntradaDelEmbudo", alcance.programId, alcance.rango.desde,
    alcance.rango.hasta, alcance.cohorteId ?? null, ahora), () => leerEntradaDelEmbudo(db, alcance, ahora));
}

async function leerEntradaDelEmbudo(
  db: Db,
  { programId, rango, cohorteId }: { programId: string; rango: Rango; cohorteId?: string | null },
  ahora: Date,
): Promise<EntradaCalculoEmbudo> {
  const [filasDeal, filasHistorial, idsCerrados] = await Promise.all([
    dealsParaEntradaDelEmbudo(db, programId, cohorteId ?? null),
    historialParaEntradaDelEmbudo(db, programId, cohorteId ?? null),
    cerradosEn(db, programId, rango, cohorteId),
  ]);
  const precios = await preciosDeReferenciaDeCiclos(
    db,
    filasDeal.flatMap((deal) => deal.cohortId ? [deal.cohortId] : []),
  );

  return {
    deals: filasDeal.map((deal) => ({
      id: deal.id,
      etapa: deal.etapa,
      ownerUserId: deal.ownerUserId,
      // La misma etiqueta que el comparativo y las listas (ticket 188).
      ownerNombre: deal.ownerUserId === null
        ? null
        : etiquetaDeCloser({ closerId: deal.ownerCloserId, nombre: deal.ownerNombre, email: deal.ownerEmail }),
      createdAt: deal.createdAt,
      precioUsd: deal.cohortId === null ? null : precios.get(deal.cohortId) ?? null,
      motivoNombre: deal.motivoNombre,
      cortesia: deal.cortesia,
    })),
    historial: filasHistorial,
    idsCerrados,
    rango,
    ahora,
  };
}

async function dealsParaEntradaDelEmbudo(db: Db, programId: string, cohorteId: string | null) {
  return unaVezPorSolicitud(db, claveDe("dealsParaEntradaDelEmbudo", programId, cohorteId), () => db.select({
    id: deals.id,
    etapa: deals.etapa,
    ownerUserId: deals.ownerUserId,
    ownerCloserId: users.closerId,
    ownerNombre: users.nombre,
    ownerEmail: users.email,
    createdAt: deals.createdAt,
    cohortId: deals.cohortId,
    motivoNombre: motivos.nombre,
    cortesia: deals.cortesia,
  })
    .from(deals)
    .leftJoin(users, eq(users.id, deals.ownerUserId))
    .leftJoin(cohorts, eq(cohorts.id, deals.cohortId))
    .leftJoin(motivos, eq(motivos.id, deals.motivoId))
    .where(and(eq(deals.programId, programId), cohorteId ? dealEnCiclo(db, cohorteId) : undefined, vigente(deals))));
}

async function historialParaEntradaDelEmbudo(db: Db, programId: string, cohorteId: string | null) {
  return unaVezPorSolicitud(db, claveDe("historialParaEntradaDelEmbudo", programId, cohorteId), () => db.select({
    id: dealEtapaHistorial.id,
    dealId: dealEtapaHistorial.dealId,
    de: dealEtapaHistorial.de,
    a: dealEtapaHistorial.a,
    fecha: dealEtapaHistorial.fecha,
  })
    .from(dealEtapaHistorial)
    .innerJoin(deals, and(
      eq(deals.id, dealEtapaHistorial.dealId),
      eq(deals.programId, programId),
      cohorteId ? dealEnCiclo(db, cohorteId) : undefined,
      vigente(deals),
    ))
    .orderBy(asc(dealEtapaHistorial.fecha), asc(dealEtapaHistorial.id)));
}

/**
 * El instante en que cada deal entro al embudo: su primer movimiento o, sin historial, su
 * creacion. Es la misma regla que usa `calcularEmbudoEtapas` para la cohorte y la antiguedad.
 */
export function entradasAlEmbudo(
  filasDeal: readonly DealParaEmbudo[],
  filasHistorial: readonly HistorialParaEmbudo[],
): Map<string, Date> {
  const historialPorDeal = agruparHistorial(filasHistorial);
  return new Map(filasDeal.map((deal) => [deal.id, historialPorDeal.get(deal.id)?.[0]?.fecha ?? deal.createdAt]));
}

function agrupar<T, K>(filas: readonly T[], clave: (fila: T) => K): Map<K, T[]> {
  const grupos = new Map<K, T[]>();
  for (const fila of filas) {
    const key = clave(fila);
    const grupo = grupos.get(key) ?? [];
    grupo.push(fila);
    grupos.set(key, grupo);
  }
  return grupos;
}

function agruparHistorial(filas: readonly HistorialParaEmbudo[]): Map<string, HistorialParaEmbudo[]> {
  const grupos = agrupar(filas, (fila) => fila.dealId);
  for (const grupo of grupos.values()) {
    grupo.sort((a, b) => a.fecha.getTime() - b.fecha.getTime() || a.id.localeCompare(b.id));
  }
  return grupos;
}

function ids(filas: readonly DealParaEmbudo[]): string[] {
  return filas.map((deal) => deal.id);
}

function posicion(etapa: EtapaDeal): number {
  return indiceEtapa.get(etapa) ?? -1;
}

function compararOwner(a: AbiertosPorEtapaYOwner, b: AbiertosPorEtapaYOwner): number {
  if (a.ownerUserId === null) return b.ownerUserId === null ? 0 : 1;
  if (b.ownerUserId === null) return -1;
  return (a.ownerNombre ?? "").localeCompare(b.ownerNombre ?? "", "es");
}

/** Un día `YYYY-MM-DD` como número de días, para restar días de calendario sin zona. */
function diaComoNumero(dia: string): number {
  const [a, m, d] = dia.split("-").map(Number);
  return Math.floor(Date.UTC(a, m - 1, d) / MS_POR_DIA);
}

function bucketDeAntiguedad(dias: number): BucketAntiguedad {
  if (dias <= 7) return "0-7";
  if (dias <= 30) return "8-30";
  if (dias <= 90) return "31-90";
  return ">90";
}
