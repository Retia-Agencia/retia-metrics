/**
 * La evidencia de una celda de la tabla semanal de Pauta, leída solo cuando alguien abre esa celda (524 paso 2).
 *
 * Antes la tabla leía la lista de cada celda con la página (métrica por columna, unas 234 consultas); ahora la lee la
 * acción `evidenciaDeCeldaSemanalAccion` al abrir el panel. Lo que se muestra no cambia: misma lectura
 * (`leerEvidencia`, área paid y el mismo corte), mismo enlace, mismas cinco filas y la misma evidencia que arma
 * `armarCifra` (`evidenciaDeLista`). Solo servidor: toca la base.
 */
import { and, eq, inArray } from "drizzle-orm";
import { listaDeVentas } from "@/lib/metas/lista-de-ventas";
import { db } from "@/lib/db";
import { cohorts } from "@/lib/db/schema";
import { fechaCorta } from "@/lib/format";
import { leerEvidencia } from "@/lib/metas/cumplimiento-de-cohorte";
import { evidenciaDeLista, type EntradaDeCifra, type EvidenciaDeCifra } from "@/lib/metricas/cifra";
import type { PeriodoResuelto } from "@/lib/periodo";
import type { CorteResuelto } from "@/lib/pauta/corte-de-pauta";
import { explicacionSemanal } from "@/lib/pauta/cifra-de-celda-semanal";
import { EVIDENCIA_DE_CELDA_SEMANAL, type EvidenciaDeCelda } from "@/lib/pauta/evidencia-de-celda-semanal";
import type { ClavePautaSemanal } from "@/lib/queries/hechos/pauta-semanal";
import type { Metrica } from "@/lib/queries/metricas-con-filas";
import { nombreDeEtapa, urlDeLista } from "@/lib/queries/vista-metrica";
import { type FiltroDeCohorte, cohortesDelFiltro } from "@/lib/queries/deal-en-ciclo";

type Lista = NonNullable<EntradaDeCifra["lista"]>;
type Rango = { desde: string; hasta: string };

export interface ArgsDeEvidenciaDeCelda {
  programId: string;
  slug: string;
  clave: ClavePautaSemanal;
  rango: Rango;
  cohorteId: FiltroDeCohorte;
  corte: CorteResuelto | null;
  origen: string;
  hoy: string;
}

function periodoDelRango(rango: Rango): PeriodoResuelto {
  return { preset: "custom", a: rango, b: null, comparaciones: [] };
}

async function listaDelRango(p: Omit<ArgsDeEvidenciaDeCelda, "clave" | "rango">, metrica: Metrica, rango: Rango, pauta?: EvidenciaDeCelda["pauta"]): Promise<Lista> {
  // La lista de Pauta ya es de Paid por construcción (`cargarRoasDePauta`): no lleva el filtro de área, lleva nivel y paso.
  const seccion = await leerEvidencia(metrica, { programId: p.programId, cohorteId: p.cohorteId, desde: rango.desde, hasta: rango.hasta, hoy: p.hoy, corte: p.corte, ...(pauta ? { pauta } : { area: "paid" as const }) });
  const enlace = urlDeLista({
    slug: p.slug,
    metrica,
    periodo: periodoDelRango(rango),
    origen: p.origen,
    cohorteId: p.cohorteId,
    ...(pauta ? { pauta } : { filtrosDeOrigen: { area: "paid" as const } }),
  });
  const href = p.corte ? `${enlace}&${new URLSearchParams({ corte: p.corte.nivel, corte_id: p.corte.uuid })}` : enlace;
  if (metrica === "cierres") return listaDeVentas(seccion, href);
  return {
    href,
    nombre: "",
    total: seccion.subtotal.cantidad,
    filas: seccion.filas.slice(0, 5).map((fila) => [
      fila.persona?.nombre ?? "Sin nombre",
      fila.etapa ? nombreDeEtapa(fila.etapa) : "—",
      fechaCorta(fila.fecha),
    ]),
  };
}

/** ¿Todas las cohortes son de este programa? La acción lo pregunta antes de leer: un id ajeno no se lee ni se ignora, se rechaza. */
export async function cohortesSonDelPrograma(programId: string, filtro: NonNullable<FiltroDeCohorte>): Promise<boolean> {
  const ids = [...cohortesDelFiltro(filtro)];
  return await db.$count(cohorts, and(inArray(cohorts.id, ids), eq(cohorts.programId, programId))) === ids.length;
}

/** La evidencia de una celda; `null` si la fila no abre lista (no está en `EVIDENCIA_DE_CELDA_SEMANAL`). */
export async function leerEvidenciaDeCeldaSemanal(args: ArgsDeEvidenciaDeCelda): Promise<EvidenciaDeCifra | null> {
  const e = EVIDENCIA_DE_CELDA_SEMANAL[args.clave];
  if (!e) return null;
  const { clave, rango, ...contexto } = args;
  const lista = await listaDelRango(contexto, e.metrica, rango, e.pauta);
  return evidenciaDeLista(
    { ...lista, nombre: e.nombre, articulo: e.articulo, ...(e.parte ? { parte: e.parte } : {}) },
    explicacionSemanal(clave),
  );
}
