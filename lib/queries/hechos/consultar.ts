import { and, asc, desc, eq, inArray, isNull, or, sql, type SQL, type SQLWrapper } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Db } from "@/lib/db/tipos";
import { cicloDelDeal, type DealDeLaFila } from "@/lib/queries/deal-en-ciclo";
import type { Dimension, Filtros, Orden, Pagina } from "@/lib/queries/hechos/dimensiones";
import { limitesDePagina } from "@/lib/queries/hechos/dimensiones";

export type Expresiones<D extends string> = Record<D, SQLWrapper>;

export function condicionesDeFiltros<D extends Dimension>(
  dimensiones: Expresiones<D>,
  filtros: Filtros<D> | undefined,
  especiales?: Partial<Record<Dimension, (ids: readonly string[]) => SQL | undefined>>,
): SQL | undefined {
  if (!filtros) return undefined;
  const entradas = Object.entries(filtros) as Array<[D, readonly (string | null)[] | undefined]>;
  const condiciones = entradas.flatMap(([nombre, valores]) => {
    if (!valores || valores.length === 0) return [];
    const expresion = dimensiones[nombre];
    const conNull = valores.includes(null);
    const textos = valores.filter((valor): valor is string => valor !== null);
    const especial = especiales?.[nombre];
    const condicionTextos = textos.length > 0
      ? especial ? especial(textos) : inArray(sql`${expresion}`, textos)
      : undefined;
    const condicionNull = conNull ? isNull(sql`${expresion}`) : undefined;
    return [or(condicionTextos, condicionNull)];
  });
  return and(...condiciones);
}

/** La forma efectiva del filtro: SQL ignora propiedades ausentes, `undefined` y arreglos vacios. */
export function filtrosEfectivos<D extends Dimension>(filtros: Filtros<D> | undefined): Filtros<D> | undefined {
  if (!filtros) return undefined;
  const entradas = Object.entries(filtros)
    .filter(([, valores]) => Array.isArray(valores) && valores.length > 0);
  return entradas.length === 0 ? undefined : Object.fromEntries(entradas) as Filtros<D>;
}

export function expresionDeOrden<C extends string>(
  columnas: Expresiones<C>,
  orden: Orden<C> | undefined,
): SQL | undefined {
  if (!orden) return undefined;
  return orden.sentido === "asc" ? asc(columnas[orden.campo]) : desc(columnas[orden.campo]);
}

/**
 * El ORDER BY de una consulta agrupada (528): el orden pedido y después cada expresión del GROUP BY que el pedido no
 * nombra, en el orden del GROUP BY. Así dos grupos empatados en lo pedido (o sin orden pedido) salen siempre en el mismo
 * orden y una página no salta ni repite grupos. `grupo` es la MISMA lista que recibe `groupBy`: se escribe una vez.
 */
export function ordenDeGrupos<C extends string>(
  columnas: Expresiones<C>,
  grupo: readonly SQLWrapper[],
  orden: Orden<C> | undefined,
): SQL[] {
  const pedida = orden ? columnas[orden.campo] : undefined;
  return [
    ...(orden ? [expresionDeOrden(columnas, orden)!] : []),
    ...grupo.filter((expresion) => expresion !== pedida).map((expresion) => asc(expresion)),
  ];
}

export function seleccionarDimensiones<D extends Dimension>(
  dimensiones: Expresiones<D>,
  nombres: readonly D[],
): Record<string, SQLWrapper> {
  return Object.fromEntries(nombres.map((nombre) => [nombre, dimensiones[nombre]]));
}

export function aplicarPagina<T extends { limit: (limite: number) => T; offset: (offset: number) => T }>(
  consulta: T,
  pagina: Pagina | undefined,
): T {
  if (!pagina) return consulta;
  const { limite, offset } = limitesDePagina(pagina);
  return consulta.limit(limite).offset(offset);
}

export async function totalDeConsulta(db: Db, consulta: SQLWrapper): Promise<number> {
  const resultado = await db.execute<{ total: number }>(
    // La consulta recibida ya contiene exactamente el FROM/JOIN/WHERE de la lista.
    // Se envuelve, no se correlaciona con ninguna fila exterior.
    sql`select count(*)::int as total from (${consulta}) as filas`,
  );
  const filas = Array.isArray(resultado) ? resultado : resultado.rows;
  return Number(filas[0]?.total ?? 0);
}

/**
 * Las filas de una lectura por conjunto (438) repartidas por programa, en el orden pedido y sin la columna del programa:
 * lo mismo que leer cada programa solo. Una sola definición para todos los hechos que leen por conjunto.
 */
export function repartirPorPrograma<F extends { programId: string }>(programas: readonly { programId: string }[], filas: readonly F[]) {
  return programas.map((programa) => filas.filter((fila) => fila.programId === programa.programId).map(sinPrograma));
}

/** Una fila sin la columna del programa, que solo sirve para repartir. */
export function sinPrograma<F extends { programId: string }>(fila: F): Omit<F, "programId"> {
  const copia: Partial<F> = { ...fila };
  delete copia.programId;
  return copia as Omit<F, "programId">;
}

/** Un alias de `cohorts` para abrir el hecho en cada ciclo de su deal. */
export interface CicloDelHecho { id: PgColumn; programId: PgColumn }

/**
 * La cohorte como dimensión de AGRUPAR de un hecho por deal (525 fase 1). La fila del hecho se une a cada ciclo al que
 * pertenece su deal (`cicloDelDeal`, la regla de `dealEnCiclo`): un deal C3+C4 cuenta en las dos filas, igual que el
 * filtro de cada una, así que las filas pueden sumar más que el total. La restricción es POR PROGRAMA: un programa que
 * filtra cohortes solo abre esas, y uno sin filtro abre todos sus ciclos (con varios programas, que uno no filtre no
 * suelta el filtro del otro). Sin agrupar por cohorte la unión es `false`: no abre filas y la dimensión sigue siendo la
 * del deal.
 * `ciclo` es un `alias(cohorts, …)` que el llamador declara en su módulo: el guardián de vigencia
 * (`tests/vigencia-centralizada.test.ts`) reconoce el alias por su declaración y sabe que `cohorts` no se anula.
 */
export function agrupacionPorCiclo(
  db: Db,
  ciclo: CicloDelHecho,
  deal: DealDeLaFila,
  programaId: SQLWrapper | PgColumn,
  agrupa: boolean,
  alcances: readonly { programId: string; cohortes?: readonly (string | null)[] }[],
) {
  // Un ciclo se abre si es de un programa pedido y está dentro del filtro de ESE programa (o el programa no filtra).
  const cicloPermitido = or(...alcances.map(({ programId, cohortes }) => {
    if (!cohortes || cohortes.length === 0) return eq(ciclo.programId, programId);
    const ids = cohortes.filter((valor): valor is string => valor !== null);
    return ids.length === 0 ? sql`false` : and(eq(ciclo.programId, programId), inArray(ciclo.id, ids));
  }));
  const union = agrupa
    ? and(
      eq(ciclo.programId, sql`${programaId}`),
      cicloDelDeal(db, ciclo.id, deal),
      cicloPermitido,
    )!
    : sql`false`;
  return { union, columna: ciclo.id };
}
