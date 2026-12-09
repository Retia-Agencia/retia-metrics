import { and, asc, eq, inArray, isNull, min, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import { dealLineas, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";

export const FILTROS_DE_SKU = ["nombre_del_sku", "sku"] as const;
export type FiltroDeSku = (typeof FILTROS_DE_SKU)[number];

export const PARAMETROS_DE_FILTROS_DE_SKU = {
  nombre_del_sku: "sku_nombre",
  sku: "sku",
} as const satisfies Record<FiltroDeSku, "sku_nombre" | "sku">;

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

/** Traduce el nombre público del MCP al campo de Alcance, exhaustivamente. */
export function campoDeAlcanceParaFiltroDeSku(filtro: FiltroDeSku): keyof FiltrosDeSku {
  switch (filtro) {
    case "nombre_del_sku": return "nombreDeSku";
    case "sku": return "skuId";
  }
}

/** Predicado SQL de hechos por deal; los dos filtros casan sobre la misma línea vigente. */
export function condicionDeSkuParaDeal(
  db: Db,
  programId: string,
  dealId: PgColumn,
  filtros: FiltrosDeSkuMultiples | undefined,
) {
  const nombres = filtros?.nombresDeSku?.filter(Boolean) ?? [];
  const ids = filtros?.skuIds?.filter(Boolean) ?? [];
  if (nombres.length === 0 && ids.length === 0) return undefined;
  const coincidentes = db.select({ dealId: dealLineas.dealId }).from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(
      eq(dealLineas.programId, programId),
      isNull(dealLineas.anuladaEn),
      nombres.length ? inArray(skus.slug, nombres) : undefined,
      ids.length ? inArray(skus.id, ids) : undefined,
    ));
  return inArray(dealId, coincidentes);
}

/**
 * El SKU como dimensión de AGRUPAR de un hecho por deal (528): la tabla que se une al deal del hecho con UNA fila por cada
 * SKU (o nombre de SKU) de sus líneas vigentes. Es la misma regla de `condicionDeSkuParaDeal`: el hecho entra en el grupo
 * de un SKU si su deal tiene una línea vigente de ese SKU, así que un deal con dos SKUs cuenta en los dos grupos y las
 * filas pueden sumar más que el total. Antes se leía un SKU por consulta y se cortaba la página en memoria.
 *
 * Con `filtros`, solo abre los grupos que el filtro deja: el filtro del deal y el del grupo son el mismo. Agrupar solo por
 * nombre junta los SKUs de ese nombre en una fila por deal (un deal con Virtual C3 y Virtual C4 cuenta una vez en Virtual).
 * `null` si no se agrupa por SKU: la consulta no se une a nada.
 */
export function agrupacionPorSku(
  db: Db,
  programId: string,
  filtros: FiltrosDeSkuMultiples | undefined,
  agruparPor: readonly string[],
) {
  const porId = agruparPor.includes("sku");
  if (!porId && !agruparPor.includes("nombre_del_sku")) return null;
  const nombres = filtros?.nombresDeSku?.filter(Boolean) ?? [];
  const ids = filtros?.skuIds?.filter(Boolean) ?? [];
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
      nombres.length ? inArray(skus.slug, nombres) : undefined,
      ids.length ? inArray(skus.id, ids) : undefined,
    ))
    .as("sku_del_hecho");
  return {
    tabla,
    dimensiones: { nombre_del_sku: tabla.nombre, sku: tabla.id } satisfies Record<FiltroDeSku, SQLWrapper>,
    // Nombre y código dependen del SKU; entran al GROUP BY solo para poder ordenar por ellos.
    grupoExtra: porId ? [tabla.nombre, tabla.codigo] : [],
    // El orden de las opciones del programa (nombre y código), y el id para que una página nunca salte ni repita filas.
    orden: [asc(tabla.nombre), ...(porId ? [asc(tabla.codigo), asc(tabla.id)] : [])] as SQL[],
  };
}
