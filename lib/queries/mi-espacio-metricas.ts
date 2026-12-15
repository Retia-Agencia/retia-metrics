import { db as dbDeLaApp } from "@/lib/db";
import type { Db } from "@/lib/db/tipos";
import type { EntradaDePeriodo, PeriodoResuelto } from "@/lib/periodo";
import { armarVistaDelDashboard } from "@/lib/queries/vista-dashboard";
import { cajaRecaudada, embudoDelRango, type CajaPorMoneda } from "@/lib/queries/dashboard";
import { comisionDeCloser, comisionesPorCloser, lineasDeComisionPorCloser, type DealDeComision } from "@/lib/queries/comision";
import { resumenDeMetrica } from "@/lib/queries/metricas-con-filas";
import { detalleDeCifra, type DetalleDeCifra } from "@/lib/queries/vista-metrica";
import { razonVacia, type RazonConCobertura } from "@/lib/cobertura";

export interface ProgramaDeMetricas {
  id: string;
  slug: string;
  nombre: string;
}

export interface CifrasDePeriodo {
  agendas: number;
  shows: number;
  noShows: number;
  cierres: number;
  razonShow: RazonConCobertura;
  razonShowSinConfirmar: RazonConCobertura;
  razonCierre: RazonConCobertura;
  pendientesDeResultado: number;
  /** El rango termina hace menos de 30 días: el % de cierre todavía puede subir (ADR 0079). */
  madurando: boolean;
  caja: CajaPorMoneda[];
  comisionUsd: number;
}

interface DetallesDeMisMetricas {
  agendas: DetalleDeCifra;
  shows: DetalleDeCifra;
  noShows: DetalleDeCifra;
  cierres: DetalleDeCifra;
  /** La lista del % de cierre: los deals de su grupo con show que hoy están vendidos (ADR 0079). */
  grupoVendidos: DetalleDeCifra;
  grupoPendientes: DetalleDeCifra;
  caja: DetalleDeCifra;
}

export interface VistaDeMisMetricas {
  programa: ProgramaDeMetricas;
  periodo: PeriodoResuelto;
  anteriorDisponible: boolean;
  a: CifrasDePeriodo;
  b: CifrasDePeriodo | null;
  detalles: DetallesDeMisMetricas;
  /** Las ventas del periodo con sus líneas: de dónde sale `a.comisionUsd`. */
  ventasDeLaComision: DealDeComision[];
}

function comisionDelCloser(
  filas: Awaited<ReturnType<typeof comisionesPorCloser>>,
  closerUserId: string,
): number {
  return filas.find((fila) => fila.userId === closerUserId)?.comisionUsd ?? 0;
}

async function cifrasDelPeriodo(
  programId: string,
  rango: PeriodoResuelto["a"],
  closerUserId: string,
  hoy: string,
  db: Db,
): Promise<CifrasDePeriodo> {
  const alcance = { programId, rango, claveCloser: closerUserId };
  const [embudo, caja, comisiones, [noShows]] = await Promise.all([
    embudoDelRango(alcance, db),
    cajaRecaudada(alcance, db),
    comisionesPorCloser({ programId, rango }, db),
    resumenDeMetrica("no_shows", { ...alcance, hoy }, db),
  ]);
  return {
    agendas: embudo.agendas,
    shows: embudo.llamadasConShow,
    noShows: noShows.subtotal.cantidad,
    cierres: embudo.cierres,
    razonShow: embudo.razonShow,
    razonShowSinConfirmar: embudo.razonShowSinConfirmar,
    razonCierre: embudo.razonCierre,
    pendientesDeResultado: embudo.pendientesDeResultado,
    madurando: embudo.madurando,
    caja,
    comisionUsd: comisionDelCloser(comisiones, closerUserId),
  };
}

/** Read model personal: compone las preguntas existentes; no redefine ninguna métrica. */
export async function armarVistaDeMisMetricas(
  entrada: {
    programa: ProgramaDeMetricas;
    closerUserId: string;
    hoy: string;
    periodo: EntradaDePeriodo;
    origen: string;
  },
  db: Db = dbDeLaApp,
): Promise<VistaDeMisMetricas> {
  const { programa, closerUserId, hoy } = entrada;
  const dashboard = await armarVistaDelDashboard({
    programId: programa.id,
    hoy,
    preset: "hoy",
    periodo: entrada.periodo,
    claveCloser: closerUserId,
  }, db);
  const periodo = dashboard.periodo;
  const [noShowsA, lineasA, b, detalles] = await Promise.all([
    resumenDeMetrica("no_shows", { programId: programa.id, rango: periodo.a, claveCloser: closerUserId, hoy }, db),
    lineasDeComisionPorCloser({ programId: programa.id, rango: periodo.a }, db),
    periodo.b ? cifrasDelPeriodo(programa.id, periodo.b, closerUserId, hoy, db) : null,
    Promise.all([
      detalleDeCifra("agendas", { programId: programa.id, slug: programa.slug, hoy, periodo, claveCloser: closerUserId, origen: entrada.origen }, db),
      detalleDeCifra("shows", { programId: programa.id, slug: programa.slug, hoy, periodo, claveCloser: closerUserId, origen: entrada.origen }, db),
      detalleDeCifra("no_shows", { programId: programa.id, slug: programa.slug, hoy, periodo, claveCloser: closerUserId, origen: entrada.origen }, db),
      detalleDeCifra("cierres", { programId: programa.id, slug: programa.slug, hoy, periodo, claveCloser: closerUserId, origen: entrada.origen }, db),
      detalleDeCifra("caja", { programId: programa.id, slug: programa.slug, hoy, periodo, claveCloser: closerUserId, origen: entrada.origen }, db),
      detalleDeCifra("grupo_vendidos", { programId: programa.id, slug: programa.slug, hoy, periodo, claveCloser: closerUserId, origen: entrada.origen }, db),
      detalleDeCifra("grupo_pendientes", { programId: programa.id, slug: programa.slug, hoy, periodo, claveCloser: closerUserId, origen: entrada.origen }, db),
    ]),
  ]);
  // Mi espacio nunca muestra el texto interno del closer (A-159/167). El código opaco
  // sigue viajando únicamente en el href que construyó `detalleDeCifra`.
  const personal = (detalle: DetalleDeCifra): DetalleDeCifra => ({
    ...detalle,
    desgloses: { ...detalle.desgloses, porCloser: [] },
  });

  const miComision = lineasA.find((closer) => closer.userId === closerUserId);
  return {
    programa,
    periodo,
    anteriorDisponible: dashboard.anteriorDisponible,
    a: {
      agendas: dashboard.embudo.agendas,
      shows: dashboard.embudo.llamadasConShow,
      noShows: noShowsA[0].subtotal.cantidad,
      cierres: dashboard.embudo.cierres,
      razonShow: dashboard.embudo.razonShow,
      razonShowSinConfirmar: dashboard.embudo.razonShowSinConfirmar,
      razonCierre: dashboard.embudo.razonCierre,
      pendientesDeResultado: dashboard.embudo.pendientesDeResultado,
      madurando: dashboard.embudo.madurando,
      caja: dashboard.caja,
      comisionUsd: miComision ? comisionDeCloser(miComision).comisionUsd : 0,
    },
    b,
    detalles: {
      agendas: personal(detalles[0]),
      shows: personal(detalles[1]),
      noShows: personal(detalles[2]),
      cierres: personal(detalles[3]),
      caja: personal(detalles[4]),
      grupoVendidos: personal(detalles[5]),
      grupoPendientes: personal(detalles[6]),
    },
    ventasDeLaComision: miComision?.deals ?? [],
  };
}
