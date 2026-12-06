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
  cohorte: string;
  nombreDeSku?: string;
  opcionesDeCohorte: string[];
  opcionesDeSku: { slug: string; nombre: string }[];
  cohortePorPrograma: Map<string, string>;
  incluidos: ProgramaVisible[];
  excluidos: ProgramaVisible[];
}

/**
 * Empareja el código pedido dentro de cada programa: los códigos se repiten, pero representan ventanas distintas,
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
      cohorte: TODAS_LAS_COHORTES,
      nombreDeSku: undefined,
      opcionesDeCohorte,
      opcionesDeSku,
      cohortePorPrograma: new Map(programas.map((programa) => [programa.id, TODAS_LAS_COHORTES])),
      incluidos: programas,
      excluidos: [],
    };
  }

  const parametroDeCohorte = typeof busqueda.cohorte === "string" ? busqueda.cohorte : undefined;
  const cohorte = parametroDeCohorte === COHORTE_ACTIVA
    ? COHORTE_ACTIVA
    : parametroDeCohorte && opcionesDeCohorte.includes(parametroDeCohorte)
      ? parametroDeCohorte
      : TODAS_LAS_COHORTES;
  const nombrePedido = filtrosDeSkuDeLaUrl(busqueda).nombreDeSku ?? undefined;
  const nombreDeSku = nombrePedido && opcionesDeSku.some((opcion) => opcion.slug === nombrePedido)
    ? nombrePedido
    : undefined;
  const cohortePorPrograma = new Map<string, string>();
  const incluidos: ProgramaVisible[] = [];
  const excluidos: ProgramaVisible[] = [];

  for (const programa of programas) {
    const fila = cohorte === TODAS_LAS_COHORTES
      ? null
      : filasDeCohorte.find((candidata) => candidata.programId === programa.id
        && (cohorte === COHORTE_ACTIVA ? candidata.estado === "activo" : candidata.codigo === cohorte));
    if (cohorte !== TODAS_LAS_COHORTES && !fila) {
      excluidos.push(programa);
      continue;
    }
    cohortePorPrograma.set(programa.id, fila?.id ?? TODAS_LAS_COHORTES);
    incluidos.push(programa);
  }

  return { cohorte, nombreDeSku, opcionesDeCohorte, opcionesDeSku, cohortePorPrograma, incluidos, excluidos };
}
