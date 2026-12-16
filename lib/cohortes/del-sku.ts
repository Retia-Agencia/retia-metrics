import { and, eq, exists, inArray, min, not, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { QueryBuilder, type PgColumn } from "drizzle-orm/pg-core";
import { cohorts, dealLineas, deals, programs, skus } from "@/lib/db/schema";
import { cohortesDelFiltro, type FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";
import { vigente } from "@/lib/queries/vigente";

/**
 * Lo que dejó de ser del ciclo (ADR 0151, ticket 525 fase 2b): la meta de cupos y el inicio de clases son de cada SKU,
 * y la meta de leads por día es del programa. Este módulo es la ÚNICA respuesta a «¿cuál es la meta de cupos del
 * ciclo?», «¿cuándo arranca clases el ciclo?», «¿cuándo arranca clases este deal?» y «¿cuál es la meta de leads?».
 * La fila del ciclo ya no guarda esas tres columnas (525 fase 5, migración 0176).
 *
 * Cada definición sale como expresión SQL correlacionada, para meterla en la MISMA consulta que antes leía la
 * columna del ciclo (sin consultas nuevas por página). Se arman con el `QueryBuilder` de drizzle y no con una plantilla
 * `sql` que interpole tablas: así las columnas salen calificadas (`"skus"."cohort_id" = "cohorts"."id"`) y la
 * correlación no se confunde de tabla (docs/agents/convenciones.md, plantilla `sql`). No necesita la base: la expresión
 * se arma sin conexión, por eso sirve también en `columnasCohorteConEstado`.
 */
const qb = new QueryBuilder();

/** Una columna o expresión de la consulta de afuera con la que se correlaciona. */
type Correlacion = SQLWrapper | PgColumn;

/**
 * Meta de cupos del ciclo de la fila (ADR 0151 punto 4): la suma de `skus.meta_cupos` de sus SKUs que cuentan como
 * cupo, en cualquier estado (activo o inactivo, igual que el periodo de `espejoDeSkus`), y 0 si no tiene ninguno. Un SKU sin
 * cupo (el 1:1) no suma: sus ventas no ocupan un cupo. La meta sigue sin repartirse entre closers (ADR 0023).
 */
export function metaCuposDelCicloSql(cicloId: Correlacion = cohorts.id): SQL<number> {
  const suma = qb.select({ meta: sql`coalesce(sum(${skus.metaCupos}), 0)` }).from(skus)
    .where(skusConCupoDelCiclo(cicloId));
  return sql`(${suma})`.mapWith(Number) as SQL<number>;
}

/**
 * Los SKUs que suman a la meta de cupos del ciclo: los suyos que cuentan como cupo, en cualquier estado. Es la MISMA
 * condición de `metaCuposDelCicloSql` y del desglose por SKU del Hub (`leerDesglosePorSku`, ADR 0151 punto 4): por eso
 * la suma de las metas del desglose es la meta del total sin cuadrarla a mano. Recibe el id del ciclo o una columna
 * con la que correlacionarse.
 */
export function skusConCupoDelCiclo(cicloId: Correlacion | string): SQL {
  return and(eq(skus.cohortId, typeof cicloId === "string" ? cicloId : sql`${cicloId}`), eq(skus.cuentaComoCupo, true))!;
}

/**
 * Inicio de clases del ciclo de la fila: el más temprano de sus SKUs (en cualquier estado), o nulo si ninguno lo
 * declara. Es el que ordena y rotula los ciclos («Ventas por cohorte», el selector del Hub, la cohorte anterior).
 */
export function inicioClasesDelCicloSql(cicloId: Correlacion = cohorts.id): SQL<string | null> {
  const minimo = qb.select({ inicio: min(skus.fechaInicioClases) }).from(skus)
    .where(eq(skus.cohortId, sql`${cicloId}`));
  return sql`(${minimo})`.mapWith(skus.fechaInicioClases) as SQL<string | null>;
}

/**
 * Meta de leads por día del programa de la fila (ADR 0151 punto 5): una sola, la del programa, para todo periodo
 * (también el pasado). Un lead entra al programa antes de tener SKU: repartirla por ciclo o por SKU sería inventar.
 * Puede faltar (un programa pausado no tiene meta): entonces es `null` y la pantalla dice «—», nunca 0.
 */
export function metaLeadsDiaDelProgramaSql(programId: Correlacion | string = cohorts.programId): SQL<number | null> {
  const meta = qb.select({ meta: programs.metaLeadsDia }).from(programs)
    .where(eq(programs.id, typeof programId === "string" ? programId : sql`${programId}`));
  // Drizzle no decodifica un null: `mapWith(Number)` solo convierte la meta que existe.
  return sql`(${meta})`.mapWith(Number) as SQL<number | null>;
}

/** El deal de la fila con el que se correlaciona: su id y su cohorte derivada (`deals.cohort_id`). */
export interface DealDeLaFilaParaClases {
  id: Correlacion;
  cohorteDerivada: Correlacion;
}

const DEAL_DE_LA_TABLA: DealDeLaFilaParaClases = { id: deals.id, cohorteDerivada: deals.cohortId };

/**
 * Inicio de clases del deal de la fila (ADR 0151 punto 1): el más temprano de los SKUs de sus líneas VIGENTES. Es el
 * tope y la sugerencia de su fecha límite de pago (`fechaLimiteMaxima`) y la fecha de la cartera.
 *
 * Un deal sin ninguna línea vigente (legado, o al que le quitaron la última) usa el inicio del ciclo de su cohorte
 * derivada, que es la única pista que tiene.
 *
 * `cicloId` acota la respuesta a las líneas de ESE ciclo, o de cualquiera de varios (la cartera filtrada por cohorte): un
 * deal con Virtual C3 y Virtual C4 mira C4 solo con su línea C4. `nombreDeSku` y `skuId` acotan igual, por el SKU de la línea.
 */
export function inicioClasesDelDealSql(
  deal: DealDeLaFilaParaClases = DEAL_DE_LA_TABLA,
  opciones: { cicloId?: FiltroDeCohorte; nombreDeSku?: string | null; skuId?: string | null } = {},
): SQL<string | null> {
  const ciclos = [...cohortesDelFiltro(opciones.cicloId)];
  const deSusLineas = qb.select({ inicio: min(skus.fechaInicioClases) })
    .from(dealLineas)
    .innerJoin(skus, and(eq(skus.id, dealLineas.skuId), eq(skus.programId, dealLineas.programId)))
    .where(and(
      eq(dealLineas.dealId, sql`${deal.id}`),
      vigente(dealLineas),
      ciclos.length > 0 ? inArray(skus.cohortId, ciclos) : undefined,
      opciones.nombreDeSku ? eq(skus.slug, opciones.nombreDeSku) : undefined,
      opciones.skuId ? eq(skus.id, opciones.skuId) : undefined,
    ));
  const tieneLineas = exists(qb.select({ uno: sql`1` }).from(dealLineas)
    .where(and(eq(dealLineas.dealId, sql`${deal.id}`), vigente(dealLineas))));
  const deSuDerivada = ciclos.length > 0
    ? sql`case when ${deal.cohorteDerivada} in (${sql.join(ciclos.map((ciclo) => sql`${ciclo}`), sql`, `)}) then ${inicioClasesDelCicloSql(deal.cohorteDerivada)} end`
    : inicioClasesDelCicloSql(deal.cohorteDerivada);
  return sql`coalesce((${deSusLineas}), case when ${not(tieneLineas)} then ${deSuDerivada} end)`
    .mapWith(skus.fechaInicioClases) as SQL<string | null>;
}
