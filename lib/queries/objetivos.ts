import { db as dbDeLaApp } from "@/lib/db";
import type { Db } from "@/lib/db/tipos";
import { diaDeCalendario, diaDeLaSemana, diaHabilDe, sumarDias } from "@/lib/dias-habiles";
import { agrupar as agruparEnvios } from "@/lib/queries/hechos/envio";
import { leerProyeccion, metaDeLeads, type VentanaRitmo } from "@/lib/queries/proyeccion";
import { armarVistaDelDashboard, type ContextoDeVista, type VistaDelDashboard } from "@/lib/queries/vista-dashboard";

/**
 * Los datos de la pestaña Objetivos (505): el programa entero, hoy en Bogotá, sin filtros del Hub. No
 * calcula ninguna métrica nueva: toma de `armarVistaDelDashboard` (periodo Hoy) las ventas contra sus
 * metas, de `leerProyeccion` lo que falta y suma los leads de la semana.
 */

/** La semana (lunes a viernes) del día consultado, hasta ese día. */
export function rangoDeLaSemana(dia: string): { desde: string; hasta: string } {
  const numeroDeDia = diaDeLaSemana(dia);
  return { desde: sumarDias(dia, numeroDeDia === 0 ? -6 : 1 - numeroDeDia), hasta: dia };
}

/**
 * "Día X de N hábiles de la semana": X es el conteo de hábiles hasta `hoy`, inclusive (`diaHabilDe`).
 * Solo se excluyen sábado y domingo: un sábado o un domingo cuentan como el viernes de su semana.
 */
export function diaHabilDeLaSemana(hoy: string): { dia: number; total: number } {
  const dia = diaDeCalendario(hoy);
  const { desde: lunes } = rangoDeLaSemana(dia);
  return diaHabilDe(dia, lunes, sumarDias(lunes, 4));
}

export interface CuposContraMeta {
  /** Cupos vendidos. */
  real: number;
  /** Cupos esperados; `null` cuando no hay meta declarada (nunca cero inventado). */
  meta: number | null;
}

/**
 * Las ventas del día y de la semana contra su meta, tal cual vienen de la vista (no se recuentan): el día
 * contra la meta dinámica de la cohorte (020: faltan ÷ hábiles que quedan), la semana contra la
 * compensación semanal de las metas del mes (146).
 */
export function cuposContraMeta(vista: Pick<VistaDelDashboard, "cohorte" | "embudo" | "metasDelMes">): { dia: CuposContraMeta; semana: CuposContraMeta } {
  const semana = vista.metasDelMes.compensacionSemanal;
  return {
    dia: { real: vista.embudo.cierres, meta: vista.cohorte?.ventana?.metaDinamica ?? null },
    semana: { real: semana?.vendidos ?? 0, meta: semana?.meta ?? null },
  };
}

/** Lo que Objetivos necesita del programa completo, hoy en Bogotá. */
export async function armarDatosDeObjetivos(
  { programId, hoy, ventanaRitmo, contexto }: {
    programId: string;
    hoy: string;
    ventanaRitmo?: VentanaRitmo;
    /** El contexto de la vista de hoy, si quien llama ya lo resolvió (la cabecera del Hub): no se repite. */
    contexto?: ContextoDeVista | Promise<ContextoDeVista>;
  },
  db: Db = dbDeLaApp,
) {
  const corte = new Date();
  const [vista, proyeccion, enviosDeLaSemana] = await Promise.all([
    armarVistaDelDashboard({ programId, hoy, periodo: { preset: "hoy" }, preset: "hoy", claveCloser: null, ahora: corte }, db, contexto),
    leerProyeccion({ programId, hoy, ahora: corte, ventanaDiasHabiles: ventanaRitmo }, db),
    agruparEnvios(db, { programId, rango: rangoDeLaSemana(hoy), agruparPor: [], universo: "completos" }),
  ]);
  return {
    corte,
    cupos: cuposContraMeta(vista),
    semana: diaHabilDeLaSemana(hoy),
    proyeccion,
    leadsDeHoy: vista.leads?.leads ?? null,
    // El del programa, no el de la cohorte activa: sin cohorte vendiendo hoy el objetivo sigue existiendo.
    objetivoDeLeads: metaDeLeads(vista.leads ?? null),
    leadsDeLaSemana: enviosDeLaSemana.reduce((total, fila) => total + fila.envios, 0),
  };
}

export type DatosDeObjetivos = Awaited<ReturnType<typeof armarDatosDeObjetivos>>;
