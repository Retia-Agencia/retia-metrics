import { and, eq, inArray } from "drizzle-orm";
import { db as dbDeLaApp } from "@/lib/db";
import { cohorts, deals } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { diaDeCalendario, diaDeLaSemana, diasHabilesEntre, metaDeHoy, metaLineal } from "@/lib/dias-habiles";
import type { Rango } from "@/lib/queries/dashboard";
import { leerVentasConDiaEn } from "@/lib/queries/metricas-filtros";
import { vistaDeCohorteActiva } from "@/lib/queries/dashboard";
import { dineroDeVentas } from "@/lib/queries/dinero-de-ventas";
import { vigente } from "@/lib/queries/vigente";
import { ciclosDelDeal } from "@/lib/queries/deal-en-ciclo";
import { preciosDeReferenciaDeCiclos } from "@/lib/cohortes/precio-de-referencia";
import { metaCuposDelCicloSql } from "@/lib/cohortes/del-sku";

export interface CohorteParaMetas {
  id: string;
  codigo: string;
  metaCupos: number;
  precioUsd: number | null;
  fechaInicioVentas: string | null;
  /** Nula cuando la cohorte futura esta "por definir" (ticket 227): no vende, no tiene ventana. */
  fechaCierreVentas: string | null;
}

export interface VentaParaMetas {
  dealId: string;
  /**
   * Los ciclos en los que la venta ocupa cupo (`dealEnCiclo` con `soloCupo`, 525): una venta C3+C4 suma a la
   * fila de cada uno; vacío = "Sin cohorte". El total del mes cuenta la venta una vez.
   */
  ciclosIds: readonly string[];
  dia: string;
}

export interface FilaMetaDelMes {
  cohorteId: string | null;
  codigo: string;
  metaCupos: number;
  metaUsd: number | null;
  vendidos: number;
  esperado: number;
  deuda: number;
  deudaPct: number | null;
  cumplimiento: number | null;
}

export interface CompensacionSemanal {
  desde: string;
  hasta: string;
  meta: number;
  vendidos: number;
  faltan: number;
  porDia: number;
  diasHabilesRestantes: number;
}

export interface CompensacionDeCohorte {
  codigo: string;
  porDia: number;
}

export interface MetasDelMesCalculadas {
  mes: string;
  periodoMes: Rango;
  filas: FilaMetaDelMes[];
  cohortesSinVentana: { id: string; codigo: string }[];
  mesSinVentana: boolean;
  metaCupos: number;
  metaUsd: number | null;
  vendidos: number;
  esperado: number;
  deuda: number;
  deudaPct: number | null;
  avancePct: number | null;
  cumplimiento: number | null;
  compensacionSemanal: CompensacionSemanal | null;
}

export interface MetasDelMes extends MetasDelMesCalculadas {
  contratadoUsd: number;
  ventasSinValorVendido: number;
  compensacionCohorte: CompensacionDeCohorte | null;
}

function fechaDeNumero(numero: number): string {
  const fecha = new Date(numero * 86_400_000);
  const anio = fecha.getUTCFullYear();
  const mes = String(fecha.getUTCMonth() + 1).padStart(2, "0");
  const dia = String(fecha.getUTCDate()).padStart(2, "0");
  return `${anio}-${mes}-${dia}`;
}

function numeroDeFecha(fecha: string): number {
  const [anio, mes, dia] = diaDeCalendario(fecha).split("-").map(Number);
  return Math.floor(Date.UTC(anio, mes - 1, dia) / 86_400_000);
}

function rangoDelMes(mes: string): Rango {
  const [anio, numeroMes] = mes.split("-").map(Number);
  const primeroSiguiente = Math.floor(Date.UTC(anio, numeroMes, 1) / 86_400_000);
  return { desde: `${mes}-01`, hasta: fechaDeNumero(primeroSiguiente - 1) };
}

function rangoDeLaSemana(hoy: string): Rango {
  const numero = numeroDeFecha(hoy);
  const dia = diaDeLaSemana(fechaDeNumero(numero));
  const desde = numero - (dia === 0 ? 6 : dia - 1);
  return { desde: fechaDeNumero(desde), hasta: fechaDeNumero(desde + 6) };
}

function maxFecha(...fechas: string[]): string {
  return fechas.reduce((mayor, fecha) => (fecha > mayor ? fecha : mayor));
}

function minFecha(...fechas: string[]): string {
  return fechas.reduce((menor, fecha) => (fecha < menor ? fecha : menor));
}

function habilesDeInterseccion(inicio: string, cierre: string, rango: Rango): number {
  return diasHabilesEntre(maxFecha(inicio, rango.desde), minFecha(cierre, rango.hasta));
}

const NOMBRES_DE_MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
] as const;

export function nombreDelMes(mes: string): string {
  const [anio, numeroMes] = mes.split("-").map(Number);
  return `${NOMBRES_DE_MESES[numeroMes - 1]} ${anio}`;
}

export function moverMes(mes: string, delta: number): string {
  const [anio, numeroMes] = mes.split("-").map(Number);
  const indice = anio * 12 + numeroMes - 1 + delta;
  const nuevoAnio = Math.floor(indice / 12);
  const nuevoMes = indice - nuevoAnio * 12 + 1;
  return `${nuevoAnio}-${String(nuevoMes).padStart(2, "0")}`;
}

/** Arma la meta mensual sin base, reloj ni I/O. Todas las fechas son días de Bogotá. */
export function armarMetasDelMes(args: {
  cohortes: readonly CohorteParaMetas[];
  ventas: readonly VentaParaMetas[];
  mes: string;
  hoy: string;
}): MetasDelMesCalculadas {
  const periodoMes = rangoDelMes(args.mes);
  const hoy = diaDeCalendario(args.hoy);
  const ventasDelMes = args.ventas.filter((venta) => venta.dia >= periodoMes.desde && venta.dia <= periodoMes.hasta);
  const vendidosPorCohorte = new Map<string, number>();
  for (const venta of ventasDelMes) {
    for (const ciclo of venta.ciclosIds) vendidosPorCohorte.set(ciclo, (vendidosPorCohorte.get(ciclo) ?? 0) + 1);
  }

  // Una cohorte "por definir" (sin inicio o sin cierre de ventas, ticket 227) NO tiene
  // ventana: no se le cuentan dias habiles ni meta dinamica, nunca se inventa una fecha.
  // El tipo de retorno narra el inicio y el cierre a `string` para el resto del calculo.
  const ventana = (
    c: CohorteParaMetas,
  ): { inicio: string; cierre: string } | null =>
    c.fechaInicioVentas !== null && c.fechaCierreVentas !== null
      ? { inicio: c.fechaInicioVentas, cierre: c.fechaCierreVentas }
      : null;

  const filas = args.cohortes.filter((cohorte) => {
    const v = ventana(cohorte);
    const ventanaTocaElMes = v !== null
      && v.inicio <= periodoMes.hasta
      && v.cierre >= periodoMes.desde;
    return ventanaTocaElMes || (vendidosPorCohorte.get(cohorte.id) ?? 0) > 0;
  }).map<FilaMetaDelMes>((cohorte) => {
    const vendidos = vendidosPorCohorte.get(cohorte.id) ?? 0;
    const v = ventana(cohorte);
    if (!v) {
      return { cohorteId: cohorte.id, codigo: cohorte.codigo, metaCupos: 0, metaUsd: cohorte.precioUsd === null ? null : 0, vendidos, esperado: 0, deuda: 0, deudaPct: null, cumplimiento: null };
    }
    const habilesTotales = diasHabilesEntre(v.inicio, v.cierre);
    const ritmo = metaLineal({ meta: cohorte.metaCupos, diasHabilesTotales: habilesTotales });
    const metaCupos = ritmo * habilesDeInterseccion(v.inicio, v.cierre, periodoMes);
    const hastaHoy = minFecha(periodoMes.hasta, hoy);
    const esperado = ritmo * habilesDeInterseccion(
      v.inicio,
      v.cierre,
      { desde: periodoMes.desde, hasta: hastaHoy },
    );
    const deuda = Math.max(esperado - vendidos, 0);
    return {
      cohorteId: cohorte.id,
      codigo: cohorte.codigo,
      metaCupos,
      metaUsd: cohorte.precioUsd === null ? null : metaCupos * cohorte.precioUsd,
      vendidos,
      esperado,
      deuda,
      deudaPct: esperado === 0 ? null : deuda / esperado,
      cumplimiento: esperado === 0 ? null : vendidos / esperado,
    };
  });

  const vendidosSinCohorte = ventasDelMes.filter((venta) => venta.ciclosIds.length === 0).length;
  if (vendidosSinCohorte > 0) {
    filas.push({
      cohorteId: null,
      codigo: "Sin cohorte",
      metaCupos: 0,
      metaUsd: 0,
      vendidos: vendidosSinCohorte,
      esperado: 0,
      deuda: 0,
      deudaPct: null,
      cumplimiento: null,
    });
  }

  const metaCupos = filas.reduce((total, fila) => total + fila.metaCupos, 0);
  const metaUsd = filas.some((fila) => fila.metaUsd === null)
    ? null
    : filas.reduce((total, fila) => total + fila.metaUsd!, 0);
  const vendidos = ventasDelMes.length;
  const esperado = filas.reduce((total, fila) => total + fila.esperado, 0);
  const deuda = Math.max(esperado - vendidos, 0);
  const semana = rangoDeLaSemana(hoy);
  let compensacionSemanal: CompensacionSemanal | null = null;

  if (args.mes === hoy.slice(0, 7)) {
    const metaSemana = args.cohortes.reduce((total, cohorte) => {
      const v = ventana(cohorte);
      if (!v) return total;
      const ritmo = metaLineal({
        meta: cohorte.metaCupos,
        diasHabilesTotales: diasHabilesEntre(v.inicio, v.cierre),
      });
      return total + ritmo * habilesDeInterseccion(v.inicio, v.cierre, semana);
    }, 0);
    const ventasSemana = args.ventas.filter((venta) => venta.dia >= semana.desde && venta.dia <= semana.hasta).length;
    const diasHabilesRestantes = diasHabilesEntre(hoy, semana.hasta);
    const ventasAntesDeHoy = args.ventas.filter((venta) => venta.dia >= semana.desde && venta.dia < hoy).length;
    compensacionSemanal = {
      ...semana,
      meta: metaSemana,
      vendidos: ventasSemana,
      faltan: Math.max(metaSemana - ventasSemana, 0),
      diasHabilesRestantes,
      // Meta de apertura de hoy, con el mismo borde que la del dia (352, DA-5).
      porDia: metaDeHoy({ meta: metaSemana, vendidosAntesDeHoy: ventasAntesDeHoy, hoy, cierre: semana.hasta }),
    };
  }

  return {
    mes: args.mes,
    periodoMes,
    filas,
    cohortesSinVentana: args.cohortes
      .filter((cohorte) => ventana(cohorte) === null)
      .map(({ id, codigo }) => ({ id, codigo })),
    mesSinVentana: !args.cohortes.some((cohorte) => {
      const v = ventana(cohorte);
      return v !== null && v.inicio <= periodoMes.hasta && v.cierre >= periodoMes.desde;
    }),
    metaCupos,
    metaUsd,
    vendidos,
    esperado,
    deuda,
    deudaPct: esperado === 0 ? null : deuda / esperado,
    avancePct: metaCupos === 0 ? null : vendidos / metaCupos,
    cumplimiento: esperado === 0 ? null : vendidos / esperado,
    compensacionSemanal,
  };
}

/**
 * Las cohortes del programa y sus ventas con día en el rango: lo que `armarMetasDelMes` necesita.
 * Lo usan la meta del mes y las alertas por persistencia (147), así que las dos cuentan lo mismo.
 */
export async function leerCohortesYVentas(
  db: Db,
  programId: string,
  rangoLectura: Rango,
): Promise<{ cohortes: CohorteParaMetas[]; ventas: VentaParaMetas[] }> {
  return unaVezPorSolicitud(db, claveDe("leerCohortesYVentas", programId, rangoLectura.desde, rangoLectura.hasta), async () => {
    const [filasCohortes, ventasConDia] = await Promise.all([
      cohortesParaMetas(db, programId),
      leerVentasConDiaEn(db, rangoLectura),
    ]);
    const idsVendidos = ventasConDia.map((venta) => venta.dealId);
    const dealsVendidos = idsVendidos.length === 0
      ? []
      : await cohortesDeDealsVendidos(db, programId, idsVendidos);

    const precios = await preciosDeReferenciaDeCiclos(db, filasCohortes.map((cohorte) => cohorte.id));
    const cohortes = filasCohortes.map<CohorteParaMetas>((cohorte) => ({
      ...cohorte,
      precioUsd: precios.get(cohorte.id) ?? null,
    }));
    const diaPorDeal = new Map(ventasConDia.map((venta) => [venta.dealId, diaDeCalendario(venta.dia)]));
    const ventas = dealsVendidos.map<VentaParaMetas>((venta) => ({
      ...venta,
      dia: diaPorDeal.get(venta.dealId)!,
    }));
    return { cohortes, ventas };
  });
}

async function cohortesParaMetas(db: Db, programId: string) {
  return unaVezPorSolicitud(db, claveDe("cohortesParaMetas", programId), () => db
    .select({
      id: cohorts.id,
      codigo: cohorts.codigo,
      // La meta del ciclo es la suma de sus SKUs con cupo (ADR 0151 punto 4).
      metaCupos: metaCuposDelCicloSql(),
      fechaInicioVentas: cohorts.fechaInicioVentas,
      fechaCierreVentas: cohorts.fechaCierreVentas,
    })
    .from(cohorts)
    .where(eq(cohorts.programId, programId)));
}

/** Los ciclos de cupo de cada deal vendido: la meta del mes compara cupos (`soloCupo`), como Llevamos. */
async function cohortesDeDealsVendidos(db: Db, programId: string, dealIds: readonly string[]) {
  return unaVezPorSolicitud(db, claveDe("cohortesDeDealsVendidos", programId, dealIds), () => db
    .select({ dealId: deals.id, ciclosIds: ciclosDelDeal(db, undefined, { soloCupo: true }) })
    .from(deals)
    .where(and(inArray(deals.id, [...dealIds]), eq(deals.programId, programId), vigente(deals))));
}

export async function leerMetasDelMes(
  programId: string,
  mes: string,
  hoy: string,
  db: Db = dbDeLaApp,
): Promise<MetasDelMes> {
  const periodoMes = rangoDelMes(mes);
  const semana = rangoDeLaSemana(hoy);
  const rangoLectura = mes === hoy.slice(0, 7)
    ? { desde: minFecha(periodoMes.desde, semana.desde), hasta: maxFecha(periodoMes.hasta, semana.hasta) }
    : periodoMes;
  const { cohortes, ventas } = await leerCohortesYVentas(db, programId, rangoLectura);
  const ventasHastaHoy = ventas.filter((venta) => venta.dia <= hoy);
  const resultado = armarMetasDelMes({ cohortes, ventas: ventasHastaHoy, mes, hoy });
  const idsDelMes = ventasHastaHoy
    .filter((venta) => venta.dia >= resultado.periodoMes.desde && venta.dia <= resultado.periodoMes.hasta)
    .map((venta) => venta.dealId);
  const [dinero, cohorteActiva] = await Promise.all([
    dineroDeVentas(db, idsDelMes),
    vistaDeCohorteActiva({ programId, claveCloser: null }, hoy, db),
  ]);

  return {
    ...resultado,
    contratadoUsd: dinero.vendido,
    ventasSinValorVendido: dinero.sinValorVendido,
    compensacionCohorte: cohorteActiva?.ventana
      ? { codigo: cohorteActiva.codigo, porDia: cohorteActiva.ventana.metaDinamica }
      : null,
  };
}
