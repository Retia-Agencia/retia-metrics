import { describe, expect, it } from "vitest";
import { filasVisiblesDePauta } from "@/lib/pauta/filas-sin-datos";
import type { CeldaPautaSemanal } from "@/lib/queries/hechos/pauta-semanal";

const celda = (valor: number | null): CeldaPautaSemanal => ({ valor, cobertura: { estado: "ok", razon: null } });
const fila = (total: number | null, columnas: Array<number | null>) => ({ celdas: { total: celda(total), porColumna: columnas.map(celda) } });

// 420 (7-dic): «esconder las filas sin datos». Un 0 es un dato; esconderlo borraría de la tabla una métrica que sí se midió.
describe("filas sin datos de la tabla semanal de Pauta", () => {
  it("esconde solo la fila toda en «—»; una con ceros o con dato en una sola semana se queda", () => {
    const vacia = fila(null, [null, null]);
    const conCeros = fila(0, [0, 0]);
    const unaSemana = fila(null, [null, 3]);
    const { visibles, sinDatos } = filasVisiblesDePauta([vacia, conCeros, unaSemana], false);
    expect(visibles).toEqual([conCeros, unaSemana]);
    expect(sinDatos).toBe(1);
    expect(filasVisiblesDePauta([vacia, conCeros, unaSemana], true).visibles).toHaveLength(3);
  });
});
