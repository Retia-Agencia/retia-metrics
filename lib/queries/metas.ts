import { eq } from "drizzle-orm";
import { db as dbDeLaApp } from "@/lib/db";
import { cohorts } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { diaDeCalendario, diasHabilesEntre, lunesDe, metaDeHoy, metaLineal, sumarDias, ultimoDiaDelMes } from "@/lib/dias-habiles";
import type { Rango } from "@/lib/queries/dashboard";
import { vistaDeCohorteActiva } from "@/lib/queries/dashboard";
import { dineroDeConjuntosDeLineas } from "@/lib/queries/dinero-de-ventas";
import { leerCuposVendidos, type CupoVendido } from "@/lib/queries/ventas-de-la-cohorte";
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

interface FilaMetaDelMes {
  cohorteId: string;
  codigo: string;
  metaCupos: number;
  metaUsd: number | null;
  vendidos: number;
  esperado: number;
  deuda: number;
  deudaPct: number | null;
  cumplimiento: number | null;
}

interface CompensacionSemanal {
  desde: string;
  hasta: string;
  meta: number;
  vendidos: number;
  /** Los de hoy, del mismo conjunto: lo que se compara con el objetivo del día. */
  vendidosHoy: number;
  faltan: number;
  porDia: number;
  diasHabilesRestantes: number;
}

interface CompensacionDeCohorte {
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
  /** Vendido (USD) de los cupos del mes: solo esas líneas, no el resto de sus deals. */
  contratadoUsd: number;
  compensacionCohorte: CompensacionDeCohorte | null;
}

function rangoDelMes(mes: string): Rango {
  return { desde: `${mes}-01`, hasta: ultimoDiaDelMes(mes) };
}

function rangoDeLaSemana(hoy: string): Rango {
  const desde = lunesDe(diaDeCalendario(hoy));
  return { desde, hasta: sumarDias(desde, 6) };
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

/** Arma la meta mensual sin base, reloj ni I/O. Todas las fechas son días de Bogotá. */
export function armarMetasDelMes(args: {
  cohortes: readonly CohorteParaMetas[];
  cupos: readonly CupoVendido[];
  mes: string;
  hoy: string;
}): MetasDelMesCalculadas {
  const periodoMes = rangoDelMes(args.mes);
  const hoy = diaDeCalendario(args.hoy);
  const cuposEntre = (desde: string, hasta: string) => args.cupos.filter((cupo) => cupo.dia >= desde && cupo.dia <= hasta);
  const cuposDelMes = cuposEntre(periodoMes.desde, periodoMes.hasta);
  const vendidosPorCohorte = new Map<string, number>();
  for (const { cicloId } of cuposDelMes) vendidosPorCohorte.set(cicloId, (vendidosPorCohorte.get(cicloId) ?? 0) + 1);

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

  const metaCupos = filas.reduce((total, fila) => total + fila.metaCupos, 0);
  const metaUsd = filas.some((fila) => fila.metaUsd === null)
    ? null
    : filas.reduce((total, fila) => total + fila.metaUsd!, 0);
  const vendidos = cuposDelMes.length;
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
    const cuposDeLaSemana = cuposEntre(semana.desde, semana.hasta);
    const diasHabilesRestantes = diasHabilesEntre(hoy, semana.hasta);
    const vendidosAntesDeHoy = cuposDeLaSemana.filter((cupo) => cupo.dia < hoy).length;
    compensacionSemanal = {
      ...semana,
      meta: metaSemana,
      vendidos: cuposDeLaSemana.length,
      vendidosHoy: cuposEntre(hoy, hoy).length,
      faltan: Math.max(metaSemana - cuposDeLaSemana.length, 0),
      diasHabilesRestantes,
      // Meta de apertura de hoy, con el mismo borde que la del dia (352, DA-5).
      porDia: metaDeHoy({ meta: metaSemana, vendidosAntesDeHoy, hoy, cierre: semana.hasta }),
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

/** Las cohortes del programa con su precio de referencia: lo que `armarMetasDelMes` necesita sin leer ventas. */
export async function leerCohortesParaMetas(db: Db, programId: string): Promise<CohorteParaMetas[]> {
  const filasCohortes = await cohortesParaMetas(db, programId);
  const precios = await preciosDeReferenciaDeCiclos(db, filasCohortes.map((cohorte) => cohorte.id));
  return filasCohortes.map<CohorteParaMetas>((cohorte) => ({ ...cohorte, precioUsd: precios.get(cohorte.id) ?? null }));
}

/**
 * Las cohortes del programa y sus cupos vendidos en el rango: lo que `armarMetasDelMes` necesita.
 * Lo usan la meta del mes y las alertas por persistencia (147), así que las dos cuentan lo mismo.
 */
export async function leerCohortesYCupos(
  db: Db,
  programId: string,
  rangoLectura: Rango,
): Promise<{ cohortes: CohorteParaMetas[]; cupos: CupoVendido[] }> {
  return unaVezPorSolicitud(db, claveDe("leerCohortesYCupos", programId, rangoLectura.desde, rangoLectura.hasta), async () => {
    const [cohortes, cuposDeTodos] = await Promise.all([
      leerCohortesParaMetas(db, programId),
      leerCuposVendidos(db, rangoLectura),
    ]);
    return { cohortes, cupos: cuposDeTodos.filter((cupo) => cupo.programId === programId) };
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
  const { cohortes, cupos } = await leerCohortesYCupos(db, programId, rangoLectura);
  const cuposHastaHoy = cupos.filter((cupo) => cupo.dia <= hoy);
  const resultado = armarMetasDelMes({ cohortes, cupos: cuposHastaHoy, mes, hoy });
  const delMes = cuposHastaHoy.filter((cupo) => cupo.dia >= resultado.periodoMes.desde && cupo.dia <= resultado.periodoMes.hasta);
  const [[dinero], cohorteActiva] = await Promise.all([
    dineroDeConjuntosDeLineas(db, [delMes]),
    vistaDeCohorteActiva({ programId, claveCloser: null }, hoy, db),
  ]);

  return {
    ...resultado,
    contratadoUsd: dinero.vendido,
    compensacionCohorte: cohorteActiva?.ventana
      ? { codigo: cohorteActiva.codigo, porDia: cohorteActiva.ventana.metaDinamica }
      : null,
  };
}
