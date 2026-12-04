import { and, eq, inArray } from "drizzle-orm";
import { db as dbDeLaApp } from "@/lib/db";
import { calls, motivos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { hoyEnBogota } from "@/lib/format";
import { diaDeLaSemana, sumarDias } from "@/lib/dias-habiles";
import { listaDeMetrica, TAMANO_PAGINA, type FilaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { showPorCitaDelRango } from "@/lib/queries/tasa-show-por-cita";
import { agrupar as agruparEnvios } from "@/lib/queries/hechos/envio";
import { armarVistaDeHoy } from "@/lib/queries/vista-hoy";
import { cajaConMonedaDelPrograma } from "@/lib/queries/dashboard";
import type { ContextoDeVista } from "@/lib/queries/vista-dashboard";
import type { VentanaRitmo } from "@/lib/queries/proyeccion";
import { vigente } from "@/lib/queries/vigente";

/**
 * Hub › Hoy como el reporte diario de Michael (ticket 373, plantilla v5 del 15-sep). Este módulo NO
 * calcula una métrica nueva: arma el día con `armarVistaDeHoy` (las cifras de 252, 299, 352, 367, 369) y
 * agrega lo que la plantilla pedía y no existía junto: qué pasó con cada agenda.
 * El texto interpretativo no se genera.
 */

export interface VentaDelReporte {
  id: string;
  persona: string | null;
  closer: string | null;
  vendido: number | null;
  recaudado: number | null;
  porCobrar: number | null;
}

/** El conteo de agendas por resultado, por closer: "9 agendas: 1 cierre, 2 no-show...". */
export interface ResultadosDeCloser {
  claveCloser: string;
  closer: string | null;
  agendas: number;
  cierre: number;
  show: number;
  noShow: number;
  reagendada: number;
  pendiente: number;
  compromisoDePago: number;
  canceladas: number;
  perdidas: Array<{ motivo: string; cantidad: number }>;
}

export function resultadosPorCloser(
  filas: ReadonlyArray<Pick<FilaDeMetrica, "claveCloser" | "closer" | "resultado"> & { motivo?: string | null }>,
): ResultadosDeCloser[] {
  const porClave = new Map<string, ResultadosDeCloser>();
  for (const f of filas) {
    const r = porClave.get(f.claveCloser) ?? {
      claveCloser: f.claveCloser, closer: f.closer, agendas: 0, cierre: 0, show: 0, noShow: 0, reagendada: 0,
      pendiente: 0, compromisoDePago: 0, canceladas: 0, perdidas: [],
    };
    porClave.set(f.claveCloser, r);
    if (f.resultado === "cancelada") { r.canceladas += 1; continue; }
    r.agendas += 1;
    switch (f.resultado) {
      case "cerrada": r.cierre += 1; break;
      case "show": r.show += 1; break;
      case "no_show": r.noShow += 1; break;
      case "reagendada": r.reagendada += 1; break;
      case "compromiso_pago": r.compromisoDePago += 1; break;
      case "perdida": {
        const motivo = f.motivo?.trim() || "sin motivo";
        const existente = r.perdidas.find((p) => p.motivo === motivo);
        if (existente) existente.cantidad += 1; else r.perdidas.push({ motivo, cantidad: 1 });
        break;
      }
      default: r.pendiente += 1;
    }
  }
  return [...porClave.values()].sort((a, b) => (a.closer ?? "~").localeCompare(b.closer ?? "~", "es"));
}

async function todasLasFilas(metrica: "cierres", programId: string, dia: string, ahora: Date, db: Db): Promise<FilaDeMetrica[]> {
  const filas: FilaDeMetrica[] = [];
  let pagina = 1;
  let total = 0;
  do {
    const [seccion] = await listaDeMetrica(metrica, { programId, rango: { desde: dia, hasta: dia }, hoy: dia, ahora }, pagina, db);
    total = seccion.subtotal.cantidad;
    filas.push(...seccion.filas);
    pagina += 1;
    if (seccion.filas.length < TAMANO_PAGINA) break;
  } while (filas.length < total);
  return filas;
}

async function motivosDeAgendas(db: Db, ids: readonly string[]): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  if (ids.length === 0) return m;
  const filas = await db
    .select({ id: calls.id, motivo: motivos.nombre })
    .from(calls)
    .leftJoin(motivos, eq(motivos.id, calls.motivoId))
    .where(and(inArray(calls.id, [...ids]), eq(calls.resultado, "perdida"), vigente(calls)));
  for (const f of filas) if (f.motivo) m.set(f.id, f.motivo);
  return m;
}

/** La semana (lunes a viernes) del día del reporte, hasta ese día: la misma de la línea de contexto y de sus listas. */
export function rangoDeLaSemanaDelReporte(dia: string): { desde: string; hasta: string } {
  const numeroDeDia = diaDeLaSemana(dia);
  return { desde: sumarDias(dia, numeroDeDia === 0 ? -6 : 1 - numeroDeDia), hasta: dia };
}

/**
 * Un día entero del reporte para UN programa. `dia` es de Bogotá; un día futuro lo rechaza el llamador
 * (`resolverDiaDelReporte`), aquí se asume válido.
 */
export async function armarReporteDiario(
  { programId, dia, ventanaRitmo, contexto }: { programId: string; dia: string; ventanaRitmo?: VentanaRitmo; contexto?: ContextoDeVista | Promise<ContextoDeVista> },
  db: Db = dbDeLaApp,
) {
  const base = await armarVistaDeHoy({ programId, dia, ventanaRitmo, contexto }, db);
  const rangoDeLaSemana = rangoDeLaSemanaDelReporte(dia);
  const [filasDeVentas, motivosPorLlamada, enviosPorArea, enviosDeLaSemana, showDeLaSemana] = await Promise.all([
    todasLasFilas("cierres", programId, dia, base.corte, db),
    motivosDeAgendas(db, base.agendaDeHoy.map((f) => f.id)),
    agruparEnvios(db, { programId, rango: { desde: dia, hasta: dia }, agruparPor: ["area"], universo: "completos" }),
    agruparEnvios(db, { programId, rango: rangoDeLaSemana, agruparPor: [], universo: "completos" }),
    showPorCitaDelRango({ programId, rango: rangoDeLaSemana, claveCloser: null }, base.corte, db),
  ]);
  const ventas: VentaDelReporte[] = filasDeVentas.map((f) => ({
    id: f.id,
    persona: f.persona?.nombre ?? null,
    closer: f.closer,
    vendido: f.monto ?? null,
    recaudado: f.recaudado ?? null,
    porCobrar: f.porCobrar ?? null,
  }));
  return {
    ...base,
    /** Total centralizado de las ventas del día; las filas solo explican el detalle. */
    dinero: base.vista.dinero,
    ventas,
    /** Registros de lunes al día del reporte (la semana de la plantilla). */
    leadsDeLaSemana: enviosDeLaSemana.reduce((t, f) => t + f.envios, 0),
    showDeLaSemana,
    /** Leads del día de pauta (área Paid, `resolverCanal`); el total es `registros`. */
    leadsDePauta: enviosPorArea.filter((f) => f.area === "paid").reduce((t, f) => t + f.envios, 0),
    resultados: resultadosPorCloser(base.agendaDeHoy.map((f) => ({ ...f, motivo: motivosPorLlamada.get(f.id) ?? null }))),
  };
}

export type ReporteDiario = Awaited<ReturnType<typeof armarReporteDiario>>;

/**
 * El día del reporte desde `?fecha=`: ausente = hoy; una fecha válida y no futura se respeta; una
 * futura o malformada devuelve `null` y la página responde "Fecha no válida" en vez de inventar cifras.
 */
export function resolverDiaDelReporte(valor: string | undefined, hoy: string = hoyEnBogota()): string | null {
  if (valor === undefined || valor === "") return hoy;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null;
  const [a, m, d] = valor.split("-").map(Number);
  const real = new Date(Date.UTC(a, m - 1, d));
  if (real.getUTCFullYear() !== a || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) return null;
  return valor > hoy ? null : valor;
}

/**
 * El "Total" de la vista de todos los programas (ADR 0048): SOLO conteos y caja por moneda. El tipo no
 * tiene un campo de tasa, así que un % de show o de cierre sumado entre programas no compila.
 */
export interface TotalDeConteos {
  registros: number;
  agendas: number;
  realizadas: number;
  ventas: number;
  caja: Array<{ moneda: string; total: number }>;
}

export function totalDeConteos(
  reportes: ReadonlyArray<{
    registros: number;
    ventas: readonly unknown[];
    caja: ReadonlyArray<{ moneda: string; total: number }>;
    vista: { embudo: { agendas: number; llamadasConShow: number } };
  }>,
): TotalDeConteos {
  const caja = new Map<string, number>();
  for (const r of reportes) for (const c of r.caja) caja.set(c.moneda, Math.round(((caja.get(c.moneda) ?? 0) + c.total) * 100) / 100);
  return {
    registros: reportes.reduce((t, r) => t + r.registros, 0),
    agendas: reportes.reduce((t, r) => t + r.vista.embudo.agendas, 0),
    realizadas: reportes.reduce((t, r) => t + r.vista.embudo.llamadasConShow, 0),
    ventas: reportes.reduce((t, r) => t + r.ventas.length, 0),
    caja: cajaConMonedaDelPrograma([...caja].map(([moneda, total]) => ({ moneda, total })).sort((a, b) => a.moneda.localeCompare(b.moneda))),
  };
}
