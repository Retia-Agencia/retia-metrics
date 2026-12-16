import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { abonos, archivos, calls, changeLog, dealActividades, dealLineas, deals, reversiones, skus } from "@/lib/db/schema";
import { textoDeBitacora } from "@/lib/db/texto-de-bitacora";
import type { Db } from "@/lib/db/tipos";
import { incluyendoAnulados } from "@/lib/queries/vigente";
import { IDENTIDAD_DE_ALTA, type TablaDeshacible } from "./registro";

/** La bitácora guarda una fila por campo: un evento es el grupo de filas que una persona escribió de una vez en un registro. */
export type FilaCambio = typeof changeLog.$inferSelect;

const compararTexto = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

export function idDelGrupo(filas: readonly Pick<FilaCambio, "id">[]): string {
  const id = filas.map((fila) => fila.id).sort(compararTexto)[0];
  if (!id) throw new Error("Un grupo de cambios no puede estar vacío.");
  return id;
}

function claveDeGrupo(fila: Pick<FilaCambio, "tabla" | "registroId" | "detectadoEn" | "userId">): string {
  return [fila.tabla, fila.registroId ?? "", fila.detectadoEn.toISOString(), fila.userId ?? ""].join("\u0000");
}

export function agrupar(filas: readonly FilaCambio[]): FilaCambio[][] {
  const grupos = new Map<string, FilaCambio[]>();
  for (const fila of filas) {
    const clave = claveDeGrupo(fila);
    const grupo = grupos.get(clave) ?? [];
    grupo.push(fila);
    grupos.set(clave, grupo);
  }
  return [...grupos.values()].map((grupo) => grupo.sort((a, b) => compararTexto(a.id, b.id)));
}

/**
 * ¿Este grupo es el alta del registro? Lo dice su identidad, no que todo estuviera vacío antes: un alta puede traer en la
 * misma transacción una fila con valor anterior (el sobrepago confirmado), y llenar un campo vacío de un registro que creó
 * el sistema es una edición.
 */
export function esAlta(filas: readonly Pick<FilaCambio, "tabla" | "campo" | "valorAnterior">[]): boolean {
  return filas.some((fila) => fila.tabla in IDENTIDAD_DE_ALTA
    && fila.campo === IDENTIDAD_DE_ALTA[fila.tabla as TablaDeshacible] && fila.valorAnterior === null);
}

interface RegistroDelDeal {
  id: string;
  anuladoEn: Date | null;
}

type LineaDelDeal = RegistroDelDeal & Pick<typeof dealLineas.$inferSelect, "skuId" | "valorVendidoUsd"> & { codigoSku: string; createdAt: Date };
export type AbonoDelDeal = RegistroDelDeal & Pick<typeof abonos.$inferSelect, "lineaId" | "monto" | "moneda" | "fecha" | "createdAt" | "comprobanteUrl"> & { sha256DelComprobante: string | null };

/** El deal con todos sus registros, anulados o no, y los eventos de su bitácora, del más reciente al más antiguo. */
export interface EventosDelDeal {
  deal: typeof deals.$inferSelect;
  registros: ReadonlyMap<string, RegistroDelDeal>;
  llamadas: readonly (RegistroDelDeal & Pick<typeof calls.$inferSelect, "fechaAgenda">)[];
  lineas: readonly LineaDelDeal[];
  abonos: readonly AbonoDelDeal[];
  grupos: readonly FilaCambio[][];
  reversiones: ReadonlyMap<string, typeof reversiones.$inferSelect>;
  /** Por id, el código de cada SKU que una línea tuvo antes del que tiene hoy. */
  skusAnteriores: ReadonlyMap<string, string>;
}

/** Los cambios de SKU de una línea que siguió siendo la misma (`pasarAlSkuQueVende`): «Cambiar SKU» crea otra. */
export const esCambioDeSku = (fila: FilaCambio) => fila.tabla === "deal_lineas" && fila.campo === "skuId" && fila.valorAnterior !== null;

/** La única lectura de la que salen lo que se ofrece deshacer y lo que se deshace. `bloquear` toma el deal antes de leer lo demás. */
export async function leerEventosDelDeal(db: Db, dealId: string, opciones: { bloquear?: true } = {}): Promise<EventosDelDeal | null> {
  const consulta = db.select().from(deals).where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  const [deal] = opciones.bloquear ? await consulta.for("update") : await consulta;
  if (!deal) return null;
  const [llamadas, lineas, pagos, actividades] = await Promise.all([
    db.select({ id: calls.id, anuladoEn: calls.anuladoEn, fechaAgenda: calls.fechaAgenda }).from(calls).where(and(eq(calls.dealId, dealId), incluyendoAnulados(calls))),
    db.select({ id: dealLineas.id, anuladoEn: dealLineas.anuladaEn, skuId: dealLineas.skuId, valorVendidoUsd: dealLineas.valorVendidoUsd, codigoSku: skus.codigo, createdAt: dealLineas.asignadaEn })
      .from(dealLineas).innerJoin(skus, eq(skus.id, dealLineas.skuId)).where(and(eq(dealLineas.dealId, dealId), incluyendoAnulados(dealLineas))),
    db.select({
      id: abonos.id, anuladoEn: abonos.anuladoEn, lineaId: abonos.lineaId, monto: abonos.monto, moneda: abonos.moneda, fecha: abonos.fecha, createdAt: abonos.createdAt,
      comprobanteUrl: abonos.comprobanteUrl, sha256DelComprobante: archivos.sha256,
    }).from(abonos).leftJoin(archivos, eq(archivos.id, abonos.comprobanteArchivoId)).where(and(eq(abonos.dealId, dealId), incluyendoAnulados(abonos))).orderBy(asc(abonos.createdAt)),
    db.select({ id: dealActividades.id, anuladoEn: dealActividades.anuladoEn }).from(dealActividades).where(and(eq(dealActividades.dealId, dealId), incluyendoAnulados(dealActividades))),
  ]);
  const registros = new Map<string, RegistroDelDeal>(
    [deal, ...llamadas, ...lineas, ...pagos, ...actividades].map((registro) => [registro.id, registro]),
  );
  const filas = await db.select().from(changeLog)
    .where(inArray(changeLog.registroId, [...registros.keys()])).orderBy(desc(changeLog.detectadoEn));
  const grupos = agrupar(filas);
  const idsDeSkusAnteriores = filas.filter(esCambioDeSku).map((fila) => fila.valorAnterior!);
  const [deshechos, skusAnteriores] = await Promise.all([
    grupos.length > 0
      ? db.select().from(reversiones).where(and(eq(reversiones.eventoTipo, "cambio"), inArray(reversiones.eventoId, grupos.map(idDelGrupo))))
      : [],
    idsDeSkusAnteriores.length > 0
      ? db.select({ id: skus.id, codigo: skus.codigo }).from(skus).where(inArray(skus.id, idsDeSkusAnteriores))
      : [],
  ]);
  return {
    deal, registros, llamadas, lineas, abonos: pagos, grupos,
    reversiones: new Map(deshechos.map((fila) => [fila.eventoId!, fila])),
    skusAnteriores: new Map(skusAnteriores.map((sku) => [sku.id, sku.codigo])),
  };
}

/** Un evento: las filas que una persona escribió de una vez en un registro. */
export type Grupo = readonly FilaCambio[];

const SIN_MARCA = { anuladoEn: null, anuladoPor: null, motivoAnulacion: null } as const;
export const MARCAS = {
  deals: { tabla: deals, campo: "anuladoEn", sinMarca: SIN_MARCA },
  deal_lineas: { tabla: dealLineas, campo: "anuladaEn", sinMarca: { anuladaEn: null, anuladaPor: null } },
  calls: { tabla: calls, campo: "anuladoEn", sinMarca: SIN_MARCA },
  abonos: { tabla: abonos, campo: "anuladoEn", sinMarca: SIN_MARCA },
  deal_actividades: { tabla: dealActividades, campo: "anuladoEn", sinMarca: SIN_MARCA },
} as const satisfies Record<TablaDeshacible, object>;

export const tablaDe = (grupo: Grupo) => grupo[0].tabla as TablaDeshacible;
const filaDeLaMarca = (filas: readonly Pick<FilaCambio, "tabla" | "campo" | "valorAnterior" | "valorNuevo">[]) =>
  filas.find((fila) => fila.tabla in MARCAS && fila.campo === MARCAS[fila.tabla as TablaDeshacible].campo);

/** El grupo que puso la marca de anulado. */
export function esAnulacion(filas: Parameters<typeof filaDeLaMarca>[0]): boolean {
  const marca = filaDeLaMarca(filas);
  return marca != null && marca.valorAnterior === null && marca.valorNuevo !== null;
}

/** El grupo que la quitó. */
export function esRecuperacion(filas: Parameters<typeof filaDeLaMarca>[0]): boolean {
  const marca = filaDeLaMarca(filas);
  return marca != null && marca.valorAnterior !== null && marca.valorNuevo === null;
}

/** ¿Esa anulación le quitó la marca de cortesía al deal? Anular la línea de una cortesía la saca de Completo (ADR 0117). */
export const quitoLaCortesia = (eventos: EventosDelDeal, grupo: Grupo): boolean => grupo[0].operacionId != null
  && eventos.grupos.flat().some((fila) => fila.operacionId === grupo[0].operacionId
    && fila.tabla === "deals" && fila.campo === "cortesia" && fila.valorAnterior === "true");

/** La anulación es la que el registro tiene hoy: no la recuperaron ni la reemplazó otra posterior. */
export function sigueEnPie(eventos: EventosDelDeal, grupo: Grupo): boolean {
  const registro = eventos.registros.get(grupo[0].registroId ?? "");
  return registro?.anuladoEn != null && filaDeLaMarca(grupo)?.valorNuevo === textoDeBitacora(registro.anuladoEn);
}

/** Lo que esa anulación tocó y sigue anulado por ella. Sin `operacion_id` (anulaciones viejas) solo se sabe del registro mismo. */
export function gruposQueVuelven(eventos: EventosDelDeal, grupo: Grupo): Grupo[] {
  const { operacionId } = grupo[0];
  return operacionId == null
    ? [grupo]
    : eventos.grupos.filter((otro) => otro[0].operacionId === operacionId && esAnulacion(otro) && sigueEnPie(eventos, otro));
}

export const queVuelven = <T extends { id: string }>(filas: readonly T[], eventos: EventosDelDeal, grupo: Grupo): T[] => {
  const ids = new Set(gruposQueVuelven(eventos, grupo).map((otro) => otro[0].registroId));
  return filas.filter((fila) => ids.has(fila.id));
};
