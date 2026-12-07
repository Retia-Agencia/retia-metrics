import { and, asc, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { deals, sources, submissions } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import type { Area } from "@/lib/atribucion/canal";
import { columnasUtmDelEnvio } from "@/lib/atribucion/utm-del-envio";
import { arbolDePauta } from "@/lib/pauta/arbol";
import { areaDeLosEnvios, atribuirEnviosDePauta, atribucionPorDeal, completoDelParcial, perteneceAlCorte, type AtribucionDePauta, type CortePauta, type EnvioParaAtribucion } from "@/lib/queries/atribucion-de-pauta";
import { objetosParaAtribucionDePauta } from "@/lib/queries/objetos-para-atribucion";
import { vigente } from "@/lib/queries/vigente";

type DealConOrigen = { id: string; submissionOrigenId: string | null };

const TAMANO_LOTE = 500;

export async function filtrarDealsDelCorte(db: Db, programId: string, corte: CortePauta, filas: readonly DealConOrigen[]) {
  const unicos = [...new Map(filas.map((fila) => [fila.id, fila])).values()];
  const ids = new Set<string>();
  for (let i = 0; i < unicos.length; i += TAMANO_LOTE) {
    for (const id of await atribuirLote(db, programId, corte, unicos.slice(i, i + TAMANO_LOTE))) ids.add(id);
  }
  return ids;
}

async function atribuirLote(db: Db, programId: string, corte: CortePauta, filas: readonly DealConOrigen[]) {
  if (corte.nivel === "canal") {
    const areas = await areaDeOrigenPorDeal(db, programId, filas);
    return new Set([...areas].filter(([, area]) => area === corte.id).map(([id]) => id));
  }
  const porDeal = await atribucionDePautaPorDeal(db, programId, filas);
  return new Set([...porDeal].filter(([, envio]) => perteneceAlCorte(envio, corte)).map(([id]) => id));
}

/**
 * La atribución de pauta de cada deal del lote: su envío de origen, con campaña, conjunto y anuncio del árbol de Meta.
 * ÚNICA lectura de la atribución por deal; la reusan `atribuirLote` (que filtra por corte) y la tabla por campaña y
 * anuncio del embudo comercial (458), que agrupa por el objeto atribuido.
 */
export async function atribucionDePautaPorDeal(
  db: Db, programId: string, filas: readonly DealConOrigen[],
): Promise<Map<string, AtribucionDePauta>> {
  const { crudos, parejas } = await leerEnviosDeOrigen(db, programId, filas);
  if (crudos.length === 0) return new Map<string, AtribucionDePauta>();
  const [arbol, objetos] = await Promise.all([arbolDePauta(db, programId), objetosParaAtribucionDePauta(db, programId)]);
  const porEnvio = atribuirEnviosDePauta(crudos, parejas, objetos, arbol,
    { desde: "0000-01-01", hasta: "9999-12-31" }).filaPorEnvioId;
  return atribucionPorDeal(porEnvio, filas);
}

/** El área (plataforma de origen) del envío de origen de cada deal, de TODAS las áreas; un deal sin envío de origen no entra. */
async function areaDeOrigenPorDeal(db: Db, programId: string, filas: readonly DealConOrigen[]): Promise<Map<string, Area>> {
  const { crudos, parejas } = await leerEnviosDeOrigen(db, programId, filas);
  if (crudos.length === 0) return new Map<string, Area>();
  const porEnvio = areaDeLosEnvios(crudos, parejas, await arbolDePauta(db, programId));
  const porDeal = new Map<string, Area>();
  for (const deal of filas) {
    const area = deal.submissionOrigenId === null ? undefined : porEnvio.get(deal.submissionOrigenId);
    if (area !== undefined) porDeal.set(deal.id, area);
  }
  return porDeal;
}

/** Los envíos de origen de los deals, más los completos que emparejan a sus parciales: la lectura que comparten las dos atribuciones. */
async function leerEnviosDeOrigen(db: Db, programId: string, filas: readonly DealConOrigen[]) {
  const ids = [...new Set(filas.flatMap((d) => d.submissionOrigenId ? [d.submissionOrigenId] : []))];
  if (ids.length === 0) return { crudos: [] as EnvioParaAtribucion[], parejas: [] as { parcialId: string; completoId: string }[] };
  const columnas = { id: submissions.id, sourceId: submissions.sourceId, token: submissions.token,
    esParcial: submissions.esParcial, leadId: submissions.leadId, nombre: sql<null>`null`,
    fechaEnvio: submissions.fechaEnvio, createdAt: submissions.createdAt, ...columnasUtmDelEnvio };
  const originales = await db.select(columnas).from(submissions)
    .innerJoin(sources, eq(sources.id, submissions.sourceId))
    .where(and(eq(sources.programId, programId), inArray(submissions.id, ids)));
  const idsParciales = originales.filter((e) => e.esParcial).map((e) => e.id);
  const parcial = alias(submissions, "submission_parcial_corte");
  const completo = alias(submissions, "submission_completo_corte");
  const parejas = idsParciales.length === 0 ? [] : await db.select({ parcialId: parcial.id, completoId: completo.id })
    .from(parcial).innerJoin(completo, completoDelParcial(parcial, completo))
    .where(inArray(parcial.id, idsParciales));
  const completos = parejas.length === 0 ? [] : await db.select(columnas).from(submissions)
    .innerJoin(sources, eq(sources.id, submissions.sourceId))
    .where(and(eq(sources.programId, programId), inArray(submissions.id, parejas.map((p) => p.completoId))));
  return { crudos: [...originales, ...completos], parejas };
}

/** El origen puede preceder al rango operativo de la cita o la venta. */
export async function idsDeDealsDelCorte(db: Db, programId: string, corte: CortePauta): Promise<string[]> {
  return unaVezPorSolicitud(db, claveDe("idsDeDealsDelCorte", programId, corte.nivel, corte.id), async () => {
    const ids: string[] = [];
    let cursor: string | undefined;
    for (;;) {
      const filas: DealConOrigen[] = await db.select({ id: deals.id, submissionOrigenId: deals.submissionOrigenId })
        .from(deals).where(and(eq(deals.programId, programId), vigente(deals), isNotNull(deals.submissionOrigenId),
          cursor ? gt(deals.id, cursor) : undefined)).orderBy(asc(deals.id)).limit(TAMANO_LOTE);
      ids.push(...await atribuirLote(db, programId, corte, filas));
      if (filas.length < TAMANO_LOTE) return ids;
      cursor = filas.at(-1)!.id;
    }
  });
}
