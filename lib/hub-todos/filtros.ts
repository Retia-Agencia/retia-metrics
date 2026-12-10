import { asc, inArray, min } from "drizzle-orm";
import type { ProgramaVisible } from "@/lib/auth/alcance";
import { estadoDeCohorteSql } from "@/lib/cohortes/estado";
import { cohorts, skus } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { hoyEnBogota } from "@/lib/format";
import { TODAS_LAS_COHORTES } from "@/lib/queries/cohorte-del-hub";
import { filtrosDeSkuDeLaUrl } from "@/lib/queries/filtros-de-sku";

export const COHORTE_ACTIVA = "activa";

export interface FiltrosDeTodos {
  /** Los códigos elegidos («C3») y `activa` (la activa de cada programa); vacío es «Todas». */
  cohortes: readonly string[];
  nombreDeSku?: string;
  opcionesDeCohorte: string[];
  opcionesDeSku: { slug: string; nombre: string }[];
  /** El valor de `?cohorte=` de cada programa: los ids de SUS cohortes elegidas, o `todas`. */
  cohortePorPrograma: Map<string, string>;
  incluidos: ProgramaVisible[];
  excluidos: ProgramaVisible[];
}

/** El filtro para una frase negativa: «Sin cohorte activa ni la cohorte C3». */
export function cohortesEnFrase(cohortes: readonly string[]): string {
  return cohortes.map((cohorte) => cohorte === COHORTE_ACTIVA ? "cohorte activa" : `la cohorte ${cohorte}`).join(" ni ");
}

/**
 * Empareja cada código pedido dentro de cada programa: los códigos se repiten, pero representan ventanas distintas,
 * y el programa es la frontera que impide cruzarlas.
 */
export async function filtrosDeTodos(
  db: Db,
  programas: ProgramaVisible[],
  busqueda: Record<string, string | string[] | undefined>,
  { aplica }: { aplica: boolean },
): Promise<FiltrosDeTodos> {
  const ids = programas.map((programa) => programa.id);
  const [filasDeCohorte, filasDeSku] = await Promise.all([
    db.select({
      id: cohorts.id,
      programId: cohorts.programId,
      codigo: cohorts.codigo,
      estado: estadoDeCohorteSql(hoyEnBogota()),
    }).from(cohorts).where(inArray(cohorts.programId, ids)),
    db.select({ slug: skus.slug, nombre: min(skus.nombre) }).from(skus)
      .where(inArray(skus.programId, ids)).groupBy(skus.slug).orderBy(asc(skus.slug)),
  ]);
  const opcionesDeCohorte = [...new Set(filasDeCohorte.map((fila) => fila.codigo))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const opcionesDeSku = filasDeSku.map((fila) => ({ slug: fila.slug, nombre: fila.nombre ?? fila.slug }));

  if (!aplica) {
    return {
      cohortes: [],
      nombreDeSku: undefined,
      opcionesDeCohorte,
      opcionesDeSku,
      cohortePorPrograma: new Map(programas.map((programa) => [programa.id, TODAS_LAS_COHORTES])),
      incluidos: programas,
      excluidos: [],
    };
  }

  const pedidas = typeof busqueda.cohorte === "string" ? busqueda.cohorte.split(",") : [];
  const cohortes = [COHORTE_ACTIVA, ...opcionesDeCohorte].filter((opcion) => pedidas.includes(opcion));
  const nombrePedido = filtrosDeSkuDeLaUrl(busqueda).nombreDeSku ?? undefined;
  const nombreDeSku = nombrePedido && opcionesDeSku.some((opcion) => opcion.slug === nombrePedido)
    ? nombrePedido
    : undefined;
  const cohortePorPrograma = new Map<string, string>();
  const incluidos: ProgramaVisible[] = [];
  const excluidos: ProgramaVisible[] = [];

  for (const programa of programas) {
    const suyas = filasDeCohorte.filter((fila) => fila.programId === programa.id
      && (cohortes.includes(fila.codigo) || (fila.estado === "activo" && cohortes.includes(COHORTE_ACTIVA))));
    if (cohortes.length > 0 && suyas.length === 0) {
      excluidos.push(programa);
      continue;
    }
    cohortePorPrograma.set(programa.id, suyas.map((fila) => fila.id).join(",") || TODAS_LAS_COHORTES);
    incluidos.push(programa);
  }

  return { cohortes, nombreDeSku, opcionesDeCohorte, opcionesDeSku, cohortePorPrograma, incluidos, excluidos };
}
