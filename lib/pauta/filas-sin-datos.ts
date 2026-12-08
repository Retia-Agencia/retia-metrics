import type { CeldasPautaSemanal, FilaPautaSemanal } from "@/lib/queries/hechos/pauta-semanal";

/**
 * Una fila de la tabla semanal de Pauta está «sin datos» cuando NINGUNA celda tiene valor: ni el Total ni una columna
 * (todas se pintan «—»). Un 0 es un dato: la fila con ceros se muestra. Las subfilas por cuenta no se evalúan aparte:
 * van o se esconden con su fila (decisión de Mani, 7-dic, ticket 420).
 */
const tieneValor = (celdas: CeldasPautaSemanal): boolean =>
  celdas.total.valor !== null || celdas.porColumna.some((celda) => celda.valor !== null);

export const filaSinDatos = (fila: Pick<FilaPautaSemanal, "celdas">): boolean => !tieneValor(fila.celdas);

/** Las filas que se pintan y cuántas quedaron escondidas; con `mostrarVacias` todas se pintan y ninguna cuenta como escondida. */
export function filasVisiblesDePauta<F extends Pick<FilaPautaSemanal, "celdas">>(
  filas: readonly F[],
  mostrarVacias: boolean,
): { visibles: F[]; sinDatos: number } {
  const sinDatos = filas.filter(filaSinDatos).length;
  return { visibles: mostrarVacias ? [...filas] : filas.filter((fila) => !filaSinDatos(fila)), sinDatos };
}
