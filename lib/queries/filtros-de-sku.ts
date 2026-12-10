import { and, asc, eq, inArray, isNull, min, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import { dealLineas, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { incluyendoAnulados } from "@/lib/queries/vigente";
import { cohortesDelFiltro, type FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";

export const FILTROS_DE_SKU = ["nombre_del_sku", "sku"] as const;
export type FiltroDeSku = (typeof FILTROS_DE_SKU)[number];

export const camposMcpDeFiltrosDeSku = {
  nombre_del_sku: z.string().trim().min(1).max(300).optional(),
  sku: z.string().uuid().optional(),
} as const satisfies Record<FiltroDeSku, z.ZodType>;

export interface FiltrosDeSku {
  nombreDeSku?: string | null;
  skuId?: string | null;
}

export interface FiltrosDeSkuMultiples {
  nombresDeSku?: readonly string[];
  skuIds?: readonly string[];
}

export const CAMPO_MULTIPLE_DE_FILTRO_DE_SKU = {
  nombre_del_sku: "nombresDeSku",
  sku: "skuIds",
} as const satisfies Record<FiltroDeSku, keyof FiltrosDeSkuMultiples>;

export interface OpcionesDeFiltrosDeSku {
  nombres: Array<{ slug: string; nombre: string }>;
  skus: Array<{ id: string; codigo: string; slug: string }>;
}

const nombreDeSku = z.string().trim().min(1).max(300);

/**
 * Valida el filtro de SKU de la URL en el borde; repetido o mal formado no filtra. La pantalla filtra solo por nombre
 * (514): un SKU es nombre + cohorte, así que el SKU puntual se arma con SKU + Cohorte. `?sku=<id>` de un enlace viejo
 * ya no filtra: no habría control para quitarlo. El MCP conserva su propio filtro por id.
 */
export function filtrosDeSkuDeLaUrl(busqueda: Record<string, unknown>): FiltrosDeSku {
  const nombre = nombreDeSku.safeParse(busqueda.sku_nombre);
  return { nombreDeSku: nombre.success ? nombre.data : undefined };
}

/** Opciones reales del programa: un nombre representativo por slug y cada SKU por código. */
export async function opcionesDeFiltrosDeSku(db: Db, programId: string): Promise<OpcionesDeFiltrosDeSku> {
  const [nombres, filasDeSku] = await Promise.all([
    db.select({ slug: skus.slug, nombre: min(skus.nombre) }).from(skus)
      .where(eq(skus.programId, programId)).groupBy(skus.slug).orderBy(asc(skus.slug)),
    db.select({ id: skus.id, codigo: skus.codigo, slug: skus.slug }).from(skus)
      .where(eq(skus.programId, programId)).orderBy(asc(skus.codigo), asc(skus.id)),
  ]);
  return {
    nombres: nombres.map((fila) => ({ slug: fila.slug, nombre: fila.nombre ?? fila.slug })),
    skus: filasDeSku,
  };
}

/**
 * Lo que una línea de deal debe cumplir para un filtro de SKU (512, 514): su SKU por nombre o por id y, con cohorte, ser
 * de un SKU de ese ciclo (con `soloCupo`, que además cuente como cupo). Todos los filtros casan en la MISMA línea: «Virtual
 * + C4» es una venta de Virtual C4, y un deal con Virtual C3 y Presencial C4 no sale. Una sola regla para el Hub (un
 * valor por filtro) y el MCP (varios); `dealsConSku` y `lineasDelFiltro` de `metricas-filtros.ts` la usan.
 */
export interface FiltroDeLinea {
  nombresDeSku?: readonly (string | null | undefined)[];
  skuIds?: readonly (string | null | undefined)[];
  cohorteIds?: readonly (string | null | undefined)[];
  soloCupo?: boolean;
}

function valores(lista: readonly (string | null | undefined)[] | undefined): string[] {
  return (lista ?? []).filter((valor): valor is string => Boolean(valor));
}

/** Si el filtro pide algo de SKU (nombre o id); la cohorte sola no es un filtro de SKU. */
export function filtraPorSku(filtro: FiltroDeLinea | undefined): boolean {
  return valores(filtro?.nombresDeSku).length > 0 || valores(filtro?.skuIds).length > 0;
}

/** El predicado de la línea sobre `skus` (unido a `deal_lineas` por SKU y programa). */
function condicionDeLaLinea(filtro: FiltroDeLinea): SQL | undefined {
  const nombres = valores(filtro.nombresDeSku);
  const ids = valores(filtro.skuIds);
  const cohortes = valores(filtro.cohorteIds);
  return and(
    nombres.length ? inArray(skus.slug, nombres) : undefined,
    ids.length ? inArray(skus.id, ids) : undefined,
    cohortes.length ? inArray(skus.cohortId, cohortes) : undefined,
    cohortes.length && filtro.soloCupo ? eq(skus.cuentaComoCupo, true) : undefined,
  );
}

/** El filtro de cohorte y SKU sobre una línea ya leída. */
export type FiltroDeLineaVendida = FiltrosDeSku & { cohorteId?: FiltroDeCohorte };

/** Gemela en memoria de `condicionDeLaLinea` para una línea ya leída (`saldosDeLineas`): sin filtro, toda línea casa. */
export function lineaDelFiltro(
  linea: { cicloId: string; skuSlug: string; skuId: string },
  filtro: FiltroDeLineaVendida,
): boolean {
  return (!filtro.cohorteId || cohortesDelFiltro(filtro.cohorteId).includes(linea.cicloId))
    && (!filtro.nombreDeSku || linea.skuSlug === filtro.nombreDeSku)
    && (!filtro.skuId || linea.skuId === filtro.skuId);
}

/** Los deals con una línea VIGENTE que cumple el filtro: la regla de un hecho por deal. */
export function dealsConLinea(db: Db, programId: string, filtro: FiltroDeLinea) {
  return db.selectDistinct({ id: dealLineas.dealId }).from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(eq(dealLineas.programId, programId), isNull(dealLineas.anuladaEn), condicionDeLaLinea(filtro)));
}

/**
 * Las líneas que cumplen el filtro, ANULADAS INCLUIDAS: la regla del dinero (512). Un abono es de una línea y cuenta en el
 * SKU de esa línea; si la línea se anuló, la vigencia del dinero la decide el abono (`vigente(abonos)` en cada lector).
 */
export function lineasConFiltro(db: Db, programId: string, filtro: FiltroDeLinea) {
  return db.select({ id: dealLineas.id }).from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(eq(dealLineas.programId, programId), incluyendoAnulados(dealLineas), condicionDeLaLinea(filtro)));
}

/** Las cohortes de un filtro del MCP que restringen la línea: «sin cohorte» (`null`) no es un ciclo de SKU. */
export function cohortesDeLinea(cohortes: readonly (string | null)[] | undefined): string[] | undefined {
  const ids = valores(cohortes);
  return ids.length ? ids : undefined;
}

/**
 * Predicado SQL de un hecho por deal: su deal tiene una línea vigente del SKU pedido (`dealsConLinea`). Con `cohorteIds`
 * (la cohorte filtrada), la línea es además de ese ciclo, igual que el Hub con SKU + Cohorte.
 */
export function condicionDeSkuParaDeal(
  db: Db,
  programId: string,
  dealId: PgColumn,
  filtros: FiltrosDeSkuMultiples | undefined,
  cohorteIds?: readonly string[],
) {
  const filtro = { ...filtros, cohorteIds };
  if (!filtraPorSku(filtro)) return undefined;
  return inArray(dealId, dealsConLinea(db, programId, filtro));
}

/**
 * El SKU como dimensión de AGRUPAR de un hecho por deal (528): la tabla que se une al deal del hecho con UNA fila por cada
 * SKU (o nombre de SKU) de sus líneas vigentes que cumplen el filtro (`condicionDeLaLinea`, la de `condicionDeSkuParaDeal`).
 * El hecho entra en el grupo de cada SKU de su deal, así que un deal con dos SKUs cuenta en los dos grupos y las filas
 * pueden sumar más que el total; el grupo de un SKU da la misma cifra que el filtro por ese SKU. Agrupar solo por nombre
 * junta los SKUs de ese nombre en una fila por deal (un deal con Virtual C3 y Virtual C4 cuenta una vez en Virtual).
 * El abono no usa esta tabla: cuenta en el SKU de SU línea (`hechos/abono.ts`). `null` si no se agrupa por SKU.
 */
export function agrupacionPorSku(
  db: Db,
  programId: string,
  filtros: FiltrosDeSkuMultiples | undefined,
  cohorteIds: readonly string[] | undefined,
  agruparPor: readonly string[],
) {
  const porId = agruparPor.includes("sku");
  if (!porId && !agruparPor.includes("nombre_del_sku")) return null;
  const tabla = db.selectDistinct({
    dealId: dealLineas.dealId,
    nombre: sql<string>`${skus.slug}`.as("nombre_del_sku"),
    id: (porId ? sql<string | null>`${skus.id}::text` : sql<string | null>`null::text`).as("id_del_sku"),
    codigo: (porId ? sql<string | null>`${skus.codigo}` : sql<string | null>`null::text`).as("codigo_del_sku"),
  }).from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(
      eq(dealLineas.programId, programId),
      isNull(dealLineas.anuladaEn),
      condicionDeLaLinea({ ...filtros, cohorteIds }),
    ))
    .as("sku_del_hecho");
  return {
    tabla,
    dimensiones: { nombre_del_sku: tabla.nombre, sku: tabla.id } satisfies Record<FiltroDeSku, SQLWrapper>,
    // Por id, nombre y código entran al GROUP BY antes de las dimensiones (dependen del SKU, no abren grupos): el orden
    // de desempate de `ordenDeGrupos` lista los SKUs como las opciones del programa, por nombre y código.
    grupoPrevio: porId ? [tabla.nombre, tabla.codigo] : [],
  };
}
