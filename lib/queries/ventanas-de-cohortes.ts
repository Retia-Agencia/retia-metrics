import type { CohorteConEstado } from "@/lib/cohortes/estado";

type FilaDeCohorte = Pick<CohorteConEstado, "id" | "fechaInicioClases" | "fechaInicioVentas" | "fechaCierreVentas">;

export interface VentanaAnterior {
  id: string;
  inicio: string;
  cierre: string;
}

/**
 * Las dos cohortes previas para comparar tanto la actual como la anterior con
 * su predecesora. El orden sale del inicio de clases, no de un código editable;
 * el id desempata para que dos lecturas no elijan filas distintas.
 *
 * No se salta una cohorte sin inicio de ventas: hacerlo compararía contra otra
 * ventana como si fuera la inmediata anterior y ocultaría el dato que falta (ADR 0022).
 *
 * Recibe las cohortes de UN programa (la frontera la pone quien lee) ya ordenadas por
 * `desc(fechaInicioClases), desc(id)`, el orden de `cohortesDelHub`: filtrar conserva ese
 * orden, así que la previa es la fila que elegía la consulta con `lt` y `limit(2)` (438).
 */
export function ventanasAnterioresEn(
  cohortesDelPrograma: readonly FilaDeCohorte[],
  cohorteId: string,
): { anterior: VentanaAnterior | null; anteAnterior: VentanaAnterior | null } {
  const actual = cohortesDelPrograma.find((cohorte) => cohorte.id === cohorteId);

  // Sin cohorte, o una cohorte "por definir" sin inicio de clases (ticket 227): no hay
  // ancla con que ordenar las previas, asi que no se compara contra ninguna ventana.
  if (!actual || actual.fechaInicioClases == null) {
    return {
      anterior: null,
      anteAnterior: null,
    };
  }

  const inicioActual = actual.fechaInicioClases;
  // El `lt` de SQL: una cohorte sin inicio de clases nunca es previa (null < x no es verdadero).
  const filas = cohortesDelPrograma
    .filter((cohorte) => cohorte.fechaInicioClases !== null && cohorte.fechaInicioClases < inicioActual)
    .slice(0, 2);

  const ventana = (fila: FilaDeCohorte | undefined): VentanaAnterior | null => fila?.fechaInicioVentas && fila.fechaCierreVentas
    ? {
        id: fila.id,
        inicio: fila.fechaInicioVentas,
        cierre: fila.fechaCierreVentas,
      }
    : null;

  return {
    anterior: ventana(filas[0]),
    anteAnterior: ventana(filas[1]),
  };
}
