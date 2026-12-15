import { and, desc, eq, inArray, min, sql } from "drizzle-orm";
import { z } from "zod";
import { cohorts, leads } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { diaDeCalendario } from "@/lib/dias-habiles";
import type { CohorteVieja } from "@/lib/periodo";
import { ventanasAnterioresEn } from "@/lib/queries/ventanas-de-cohortes";
import { ventasDelFiltro, type VentaDeLaCohorte } from "@/lib/queries/ventas-de-la-cohorte";
import { columnasCohorteConEstado, type CohorteConEstado } from "@/lib/cohortes/estado";
import { inicioClasesDelCicloSql } from "@/lib/cohortes/del-sku";
import { hoyEnBogota } from "@/lib/format";
import { cohortesDelFiltro, filtroDeCohortes, type FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";

/**
 * El filtro de COHORTE del Hub (377, G-1): independiente del periodo. `?cohorte=<id>,<id>` elige una o varias,
 * `?cohorte=todas` toda la vida del programa. Sin él NO se filtra (ADR 0155): la activa solo pone las fechas de
 * "Desde el inicio" y los objetivos, porque una cita de otra cohorte también pasó ayer. Un id que no es de ESTE
 * programa se ignora y no filtra (el programa es frontera, como el de closer). Es la UNICA respuesta a
 * "¿qué cohorte mira el Hub?": la página, la lista detrás de cada cifra y el recorrido de enlaces
 * viejos la importan de aquí.
 */
export const TODAS_LAS_COHORTES = "todas";

const idDeCohorte = z.string().uuid();

/** El filtro ya resuelto que una acción del servidor recibe de vuelta del cliente. */
export const esquemaDeFiltroDeCohorte = z.union([idDeCohorte, z.array(idDeCohorte).min(1).max(100).readonly()]).nullable();

/** Las cohortes que pide `?cohorte=<id>,<id>`, validadas en el borde; `null` si no pide ninguna (`todas` incluido). */
export function cohortesDeLaUrl(valor: unknown): FiltroDeCohorte {
  return filtroDeCohortes(typeof valor === "string" ? valor.split(",").filter((id) => idDeCohorte.safeParse(id).success) : []);
}

/** El valor de `?cohorte=` que pide ese filtro: el inverso de `cohortesDeLaUrl`. */
export function parametroDeCohortes(filtro: FiltroDeCohorte | undefined): string | null {
  return cohortesDelFiltro(filtro).join(",") || null;
}

/** El mismo parámetro en su forma canónica, para quien distingue `todas` (la historia del programa) de no pedir nada. */
export function cohorteDeLaUrl(valor: unknown): string | undefined {
  return valor === TODAS_LAS_COHORTES ? TODAS_LAS_COHORTES : parametroDeCohortes(cohortesDeLaUrl(valor)) ?? undefined;
}

export interface OpcionDeCohorte {
  id: string;
  codigo: string;
  activa: boolean;
}

export interface CohorteDelHub {
  /**
   * Las que ponen las fechas, la más reciente primero: las elegidas, la activa si nadie eligió, o ninguna con "Todas" (y en
   * un programa sin cohortes).
   */
  cohortes: CohorteConEstado[];
  /** La más reciente de `cohortes`: la que pone los objetivos y los rótulos que hablan de UNA cohorte. */
  cohorte: CohorteConEstado | null;
  /** El filtro de los hechos: solo las cohortes que alguien PIDIÓ. */
  filtro: FiltroDeCohorte;
  /** La activa del programa. */
  activa: CohorteConEstado | null;
  /** Todas las del programa, la más reciente primero: las opciones del selector. */
  opciones: OpcionDeCohorte[];
}

/**
 * Las cohortes de varios programas en UNA lectura (438), la más reciente primero. Cada programa queda en memoria con
 * la clave de siempre, que usa el hoy REAL (no el de la entrada): el estado de las opciones es el de hoy.
 */
export function cohortesDelHubDeProgramas(db: Db, programIds: readonly string[]): Promise<CohorteConEstado[][]> {
  const hoy = hoyEnBogota();
  return unaVezPorElemento(db, programIds, (programId) => claveDe("cohortesDelHub", programId, hoy), async (faltantes) => {
    const filas = await db.select(columnasCohorteConEstado(hoy)).from(cohorts)
      .where(inArray(cohorts.programId, faltantes))
      // El inicio de clases del ciclo sale de sus SKUs (ADR 0151): la misma expresion que la columna leida.
      .orderBy(desc(inicioClasesDelCicloSql()), desc(cohorts.id));
    // Repartir por programa conserva el orden de la consulta dentro de cada uno.
    const porPrograma = new Map(faltantes.map((programId) => [programId, [] as CohorteConEstado[]]));
    for (const fila of filas) porPrograma.get(fila.programId)!.push(fila);
    return faltantes.map((programId) => porPrograma.get(programId)!);
  });
}

async function cohortesDelHub(db: Db, programId: string) {
  const [cohortes] = await cohortesDelHubDeProgramas(db, [programId]);
  return cohortes;
}

/** La cohorte inmediatamente anterior a `cohorte` por inicio de clases (el orden de `ventanasAnterioresEn`). */
function anteriorDe(todas: CohorteConEstado[], cohorte: CohorteConEstado): CohorteConEstado | null {
  if (!cohorte.fechaInicioClases) return null;
  const inicio = cohorte.fechaInicioClases;
  return todas
    .filter((c) => c.fechaInicioClases !== null && c.fechaInicioClases < inicio)
    .sort((a, b) => (b.fechaInicioClases! < a.fechaInicioClases! ? -1 : b.fechaInicioClases! > a.fechaInicioClases! ? 1 : b.id.localeCompare(a.id)))[0] ?? null;
}

interface PedidoDeCohorteDelHub {
  parametro?: string;
  cohorteVieja?: CohorteVieja;
}

/**
 * La regla del filtro sobre las cohortes ya leídas de UN programa (`cohortesDelHubDeProgramas`): pura, así la versión
 * de varios programas la aplica a cada uno sin volver a la base. Solo elige entre las del programa: un id ajeno no está.
 */
export function elegirCohorteDelHub(todas: CohorteConEstado[], pedido: PedidoDeCohorteDelHub): CohorteDelHub {
  const activa = todas.find((c) => c.estado === "activo") ?? null;
  const opciones = todas.map((c) => ({ id: c.id, codigo: c.codigo, activa: c.id === activa?.id }));

  const resuelto = (cohortes: CohorteConEstado[], pedidas: boolean): CohorteDelHub =>
    ({ cohortes, cohorte: cohortes[0] ?? null, filtro: pedidas ? filtroDeCohortes(cohortes.map((c) => c.id)) : null, activa, opciones });
  const una = (cohorte: CohorteConEstado | null) => (cohorte ? [cohorte] : []);

  if (pedido.parametro === TODAS_LAS_COHORTES) return resuelto([], false);
  const pedidas = cohortesDelFiltro(cohortesDeLaUrl(pedido.parametro));
  const elegidas = todas.filter((c) => pedidas.includes(c.id));
  if (elegidas.length > 0) return resuelto(elegidas, true);
  // Un enlace viejo con "Cohorte actual/anterior" (periodo) se lee como la cohorte que pedía.
  if (pedido.cohorteVieja === "anterior" && activa) return resuelto(una(anteriorDe(todas, activa)), true);
  return resuelto(una(activa), pedido.cohorteVieja !== undefined);
}

export async function cohorteDelHub(
  db: Db,
  programId: string,
  pedido: PedidoDeCohorteDelHub,
): Promise<CohorteDelHub> {
  return unaVezPorSolicitud(db, claveDe("cohorteDelHub", programId, pedido), async () =>
    elegirCohorteDelHub(await cohortesDelHub(db, programId), pedido));
}

export interface ContextoDelFiltro {
  /** El día en que arranca "Desde el inicio": lo primero que pasó en la cohorte (o el programa). */
  inicio: string | null;
  /** La ventana de venta de la cohorte anterior a la elegida; `null` con "Todas" y con varias (no hay UNA anterior). */
  anterior: { id: string; inicio: string; cierre: string } | null;
  ventas: { dealId: string; dia: string }[];
}

export interface InicioDeLaVida {
  /** El primer inicio de ventas de sus cohortes. */
  inicio: string | null;
  /** La primera aplicación por formulario. */
  primero: Date | null;
}

/**
 * El primer inicio de ventas y el primer envío de cada programa: no dependen de `hoy` ni del periodo, así que se
 * comparten dentro de una solicitud (Hoy los pide la vista de todos y el reporte diario por programa, 447). Varios
 * programas en dos lecturas agrupadas por programa (438); uno sin filas da `null`, como el `min` sin grupo.
 */
export function iniciosDeLaVidaDeProgramas(db: Db, programIds: readonly string[]): Promise<InicioDeLaVida[]> {
  return unaVezPorElemento(db, programIds, (programId) => claveDe("inicioDeLaVidaDelPrograma", programId), async (faltantes) => {
    const [inicios, envios] = await Promise.all([
      db.select({ programId: cohorts.programId, inicio: min(cohorts.fechaInicioVentas) }).from(cohorts)
        .where(inArray(cohorts.programId, faltantes))
        .groupBy(cohorts.programId),
      db.select({ programId: leads.programId, primero: sql<Date | null>`min(${leads.fechaPrimeraAplicacion})` }).from(leads)
        .where(and(inArray(leads.programId, faltantes), eq(leads.entrada, "formulario")))
        .groupBy(leads.programId),
    ]);
    const inicioPorPrograma = new Map(inicios.map((fila) => [fila.programId, fila.inicio]));
    const primeroPorPrograma = new Map(envios.map((fila) => [fila.programId, fila.primero]));
    return faltantes.map((programId) => ({
      inicio: inicioPorPrograma.get(programId) ?? null,
      primero: primeroPorPrograma.get(programId) ?? null,
    }));
  });
}

/**
 * "Desde el inicio" arranca en lo MÁS TEMPRANO entre el inicio de ventas de las cohortes elegidas y su primera venta
 * real: una venta anterior al inicio (C-08, medido el 3-nov) no puede quedar fuera del periodo.
 * Con "Todas", lo más temprano entre las cohortes del programa, su primera venta y su primer envío.
 * Puro sobre lo ya leído: la versión de varios programas lo arma con sus lecturas por conjunto (438).
 */
export function armarContextoDelFiltro(leido: {
  /** Las que ponen las fechas (`CohorteDelHub.cohortes`). */
  cohortes: readonly CohorteConEstado[];
  /** Todas las del programa, en el orden de `cohortesDelHub`: de ahí sale la anterior a la elegida. */
  delPrograma: readonly CohorteConEstado[];
  ventas: VentaDeLaCohorte[];
  /** Solo sin cohorte que ponga las fechas. */
  deLaVidaDelPrograma: InicioDeLaVida | null;
}): ContextoDelFiltro {
  const { cohortes, delPrograma, ventas, deLaVidaDelPrograma } = leido;
  const anterior = cohortes.length === 1 ? ventanasAnterioresEn(delPrograma, cohortes[0].id).anterior : null;
  const primeraVenta = ventas.map((v) => v.dia).sort()[0] ?? null;
  const candidatas: (string | null)[] = [primeraVenta];
  if (cohortes.length > 0) {
    candidatas.push(...cohortes.map((cohorte) => cohorte.fechaInicioVentas));
  } else if (deLaVidaDelPrograma) {
    candidatas.push(deLaVidaDelPrograma.inicio, deLaVidaDelPrograma.primero ? diaDeCalendario(deLaVidaDelPrograma.primero) : null);
  }
  const inicio = candidatas.filter((d): d is string => d !== null).sort()[0] ?? null;
  return { inicio, anterior, ventas };
}

/** El contexto del filtro de UN programa (la lista detrás de cada cifra): las mismas lecturas y el mismo armado. */
export async function contextoDelFiltro(
  db: Db,
  programId: string,
  cohortes: readonly CohorteConEstado[],
  hoy: string,
): Promise<ContextoDelFiltro> {
  // Las consultas son independientes entre sí: arrancan juntas (un viaje a la base, no tres en serie).
  const [ventas, delPrograma, deLaVidaDelPrograma] = await Promise.all([
    ventasDelFiltro(db, programId, filtroDeCohortes(cohortes.map((c) => c.id)), hoy),
    cohortes.length === 1 ? cohortesDelHub(db, programId) : Promise.resolve([]),
    cohortes.length > 0
      ? Promise.resolve(null)
      : iniciosDeLaVidaDeProgramas(db, [programId]).then(([deLaVida]) => deLaVida),
  ]);
  return armarContextoDelFiltro({ cohortes, delPrograma, ventas, deLaVidaDelPrograma });
}

/**
 * El día en que arranca "Desde el inicio" en una lista (Leads, tablero): la regla del Hub, con la cohorte que pida
 * el filtro de la lista o, sin pedirla, la activa (`elegirCohorteDelHub` y `contextoDelFiltro`). Solo lee la base
 * cuando se pidió ese atajo; con otro periodo es `null` y la lista no cambia.
 */
export async function inicioDeDesdeElInicio(
  db: Db,
  programId: string,
  url: { periodo?: unknown; cohorte?: unknown },
  hoy: string,
): Promise<string | null> {
  if (url.periodo !== "desde_el_inicio") return null;
  const { cohortes } = await cohorteDelHub(db, programId, { parametro: typeof url.cohorte === "string" ? url.cohorte : undefined });
  return (await contextoDelFiltro(db, programId, cohortes, hoy)).inicio;
}
