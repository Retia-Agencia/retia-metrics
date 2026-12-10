import { and, eq, inArray, notExists, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { dealLineas, deals, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { vigente } from "@/lib/queries/vigente";

/**
 * La ÚNICA respuesta a "¿este deal pertenece a este ciclo?" (ADR 0147): su cohorte derivada es esa, o
 * tiene una línea vigente de un SKU de ese ciclo. Un deal con Virtual C3 y Uno a uno C4 está en las dos.
 * La usan el filtro de cohorte del tablero y todas las cifras del Hub filtradas por cohorte; con
 * "Todas" no se filtra y cada deal cuenta una vez. El ciclo es de un solo programa, así que no cruza
 * la frontera de programa.
 *
 * `soloCupo` responde otra pregunta, "¿ocupa un cupo de este ciclo?" (Cupos, Llevamos y Faltan): solo
 * cuentan las líneas de SKUs que cuentan como cupo, porque un SKU que no cuenta como cupo (un 1:1 de C4) no ocupa un cupo de C4.
 * Con `soloCupo` la cohorte derivada solo cuenta si el deal no tiene NINGUNA línea vigente: `escribirDerivados`
 * (`lib/deals/lineas.ts`) conserva el `cohort_id` viejo cuando el deal se queda sin líneas de cupo, así que un deal que
 * cambió Virtual C3 por un 1:1 C3 seguía ocupando un cupo de C3 (revisión de Codex del PR #222). Un deal con líneas lo
 * deciden solo sus líneas; el deal sin líneas conserva la derivada, que es la única pista que tiene.
 *
 * Ese deal no es solo legado: quitar o anular su última línea (pantalla, MCP o deshacer una asignación) llama a
 * `escribirDerivados`, que sin líneas de cupo no toca `cohort_id`. El OR lo mantiene en el ciclo donde se trabajaba en
 * vez de sacarlo de todo filtro mientras su tarjeta sigue diciendo C3. Medido el 8-dic (525 fase 5): 0 de 5.602 deals
 * vigentes están así hoy, pero el camino existe.
 *
 * `deals.cohort_id` es un derivado con UNA sola cohorte: comparar contra él fuera de este archivo deja fuera a
 * los deals multi-SKU (bug de Maru, ADR 0147). La regla de ESLint de `REGLAS_DE_ARQUITECTURA` en `eslint.config.mjs` lo vigila.
 */
function idsDeDealsConLineaEnCiclos(db: Db, cohorteIds: readonly string[], soloCupo = false) {
  return db.select({ dealId: dealLineas.dealId })
    .from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(
      vigente(dealLineas),
      inArray(skus.cohortId, [...cohorteIds]),
      soloCupo ? eq(skus.cuentaComoCupo, true) : undefined,
    ));
}

/**
 * El filtro de cohorte de cualquier lectura: una, varias (pertenece quien está en alguna) o `null` si no se filtra. Se
 * arma con `filtroDeCohortes` (nunca una lista vacía ni de una) y quien compara ids lo abre con `cohortesDelFiltro`.
 */
export type FiltroDeCohorte = string | readonly string[] | null;

export function filtroDeCohortes(ids: readonly string[]): FiltroDeCohorte {
  const unicas = [...new Set(ids)];
  return unicas.length > 1 ? unicas : unicas[0] ?? null;
}

export function cohortesDelFiltro(filtro: FiltroDeCohorte | undefined): readonly string[] {
  if (filtro == null) return [];
  return typeof filtro === "string" ? [filtro] : filtro;
}

export function dealEnCiclo(db: Db, filtro: NonNullable<FiltroDeCohorte>, opciones: { soloCupo?: boolean } = {}) {
  const cohorteIds = [...cohortesDelFiltro(filtro)];
  const conLinea = idsDeDealsConLineaEnCiclos(db, cohorteIds, opciones.soloCupo);
  const porDerivada = opciones.soloCupo
    ? and(inArray(deals.cohortId, cohorteIds), sinLineasVigentes(db, DEAL_DE_LA_TABLA))
    : inArray(deals.cohortId, cohorteIds);
  return or(porDerivada, inArray(deals.id, conLinea))!;
}

/** La pertenencia ADR 0147 aplicada a una columna de deal de una tabla o vista cualquiera. */
export function dealIdEnCiclos(
  db: Db,
  cohorteIds: readonly string[],
  dealId: SQLWrapper | PgColumn,
) {
  const id = sql`${dealId}`;
  const porCohorteDerivada = db.select({ dealId: deals.id }).from(deals)
    .where(and(inArray(deals.cohortId, [...cohorteIds]), vigente(deals)));
  return or(
    inArray(id, porCohorteDerivada),
    inArray(id, idsDeDealsConLineaEnCiclos(db, cohorteIds)),
  );
}

/**
 * El deal de la fila de la consulta que pregunta: su id y su cohorte derivada. Por defecto la tabla `deals`;
 * una vista de definición (`crm_definicion.citas`, `.agendas`) pasa sus columnas. La vigencia del deal la
 * decide la consulta de afuera: la correlación solo lee la fila que ya eligió.
 */
export interface DealDeLaFila {
  id: SQLWrapper | PgColumn;
  cohorteDerivada: SQLWrapper | PgColumn;
}

const DEAL_DE_LA_TABLA: DealDeLaFila = { id: deals.id, cohorteDerivada: deals.cohortId };

/** El deal de la fila no tiene ninguna línea vigente (de ningún SKU): solo entonces su derivada decide un cupo. */
function sinLineasVigentes(db: Db, deal: DealDeLaFila) {
  return notExists(db.select({ uno: sql`1` }).from(dealLineas)
    .where(and(eq(dealLineas.dealId, sql`${deal.id}`), vigente(dealLineas))));
}

/** La cohorte derivada que vale como ciclo del deal: con `soloCupo`, solo la del deal sin líneas vigentes. */
function derivadaQueCuenta(db: Db, deal: DealDeLaFila, soloCupo = false): SQL {
  return soloCupo
    ? sql`case when ${sinLineasVigentes(db, deal)} then ${deal.cohorteDerivada} end`
    : sql`${deal.cohorteDerivada}`;
}

/** Los ciclos de las líneas vigentes del deal de la fila (con `soloCupo`, solo las de SKUs que cuentan como cupo). */
function ciclosDeSusLineas(db: Db, deal: DealDeLaFila, soloCupo = false) {
  return db.select({ cicloId: skus.cohortId })
    .from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(
      eq(dealLineas.dealId, sql`${deal.id}`),
      vigente(dealLineas),
      soloCupo ? eq(skus.cuentaComoCupo, true) : undefined,
    ));
}

/**
 * `dealEnCiclo` correlacionada (525 fase 1): ¿el deal de ESTA fila pertenece al ciclo de la columna `cicloId`?
 * La misma regla, para AGRUPAR por ciclo dentro de la consulta: se une la tabla de ciclos con esta condición y
 * un deal C3+C4 cae en las dos filas, igual que el filtro de cada una lo cuenta. Por eso las filas por ciclo
 * pueden sumar más que el total: el total cuenta cada deal una vez.
 */
export function cicloDelDeal(
  db: Db,
  cicloId: SQLWrapper | PgColumn,
  deal: DealDeLaFila = DEAL_DE_LA_TABLA,
  opciones: { soloCupo?: boolean } = {},
): SQL {
  return or(
    eq(sql`${cicloId}`, derivadaQueCuenta(db, deal, opciones.soloCupo)),
    inArray(sql`${cicloId}`, ciclosDeSusLineas(db, deal, opciones.soloCupo)),
  )!;
}

/**
 * Los ciclos de cada deal vigente de un programa, como lista de ids ordenada (vacía si no tiene ninguno): la misma regla
 * (cohorte derivada más los ciclos de sus líneas vigentes) leída al revés, para filtrar o agrupar en memoria.
 * `tests/lineas-del-deal.test.ts` comprueba que responde lo mismo que `dealEnCiclo`. Se une por `dealId` y se calcula una
 * vez por consulta: correlacionada, recorría los SKUs una vez por deal (2.214 veces por resumen, ticket 528). Viaja como
 * texto y se parte aquí: así no depende de cómo cada driver lee un `uuid[]` (igual que `roas-de-pauta`).
 */
export function ciclosPorDeal(db: Db, programId: string, opciones: { soloCupo?: boolean } = {}) {
  const derivada = opciones.soloCupo
    ? sql`case when count(${dealLineas.id}) = 0 then ${deals.cohortId} end`
    : sql`${deals.cohortId}`;
  // `concat_ws` salta los nulos: un deal sin ningún ciclo da '' y no null, que drizzle no pasaría por `mapWith`.
  const ciclos = sql<string[]>`concat_ws(',', ${derivada}, string_agg(distinct ${skus.cohortId}::text, ','))`
    .mapWith((texto: string) => [...new Set(texto ? String(texto).split(",") : [])].sort());
  return db.select({ dealId: sql<string>`${deals.id}`.as("ciclos_deal_id"), ciclos: ciclos.as("ciclos_del_deal") })
    .from(deals)
    .leftJoin(dealLineas, and(eq(dealLineas.dealId, deals.id), vigente(dealLineas)))
    .leftJoin(skus, and(
      eq(skus.id, dealLineas.skuId),
      eq(skus.programId, dealLineas.programId),
      opciones.soloCupo ? eq(skus.cuentaComoCupo, true) : undefined,
    ))
    .where(and(eq(deals.programId, programId), vigente(deals)))
    .groupBy(deals.id)
    .as("ciclos_por_deal");
}
