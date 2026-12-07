import { lineaVendidaCasaFiltro, type FiltroSkuStudents } from "@/lib/queries/estudiantes";
import type { PagosDeStudent } from "@/lib/queries/pagos-de-students";

type Linea = PagosDeStudent["lineas"][number];

/**
 * Las líneas vendidas que Students pinta, en el orden en que las pinta (ticket 518): una fila
 * por línea vendida que casa el filtro de SKU/ciclo, agrupadas por SKU. La pantalla y la
 * descarga CSV la llaman las dos: es la única definición de "qué filas hay", así que el
 * archivo no puede traer filas distintas a las de la tabla (#definicion-unica).
 */
export function lineasDeStudents<TStudent extends { dealId: string }>(
  filas: readonly TStudent[],
  pagos: ReadonlyMap<string, Pick<PagosDeStudent, "lineas">>,
  filtro: FiltroSkuStudents,
) {
  const gruposPorSku = new Map<string, { nombre: string; filas: Array<{ student: TStudent; linea: Linea }> }>();
  for (const student of filas) {
    const lineas = (pagos.get(student.dealId)?.lineas ?? []).filter((linea) => lineaVendidaCasaFiltro(linea, filtro));
    for (const linea of lineas) {
      const grupo = gruposPorSku.get(linea.skuSlug) ?? { nombre: linea.skuNombre, filas: [] };
      grupo.filas.push({ student, linea });
      gruposPorSku.set(linea.skuSlug, grupo);
    }
  }
  return [...gruposPorSku.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "es"))
    .flatMap(([, grupo]) => grupo.filas.map((fila, indice) => ({ ...fila, grupo: grupo.nombre, iniciaGrupo: indice === 0 })));
}
