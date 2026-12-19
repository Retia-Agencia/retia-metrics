import { describe, expect, it } from "vitest";
import { fraseDeAbonos } from "@/lib/mcp/acciones/resumen";

describe("fraseDeAbonos (vistas previas de anular_linea, cambiar_sku y mover_etapa)", () => {
  // Falla si la vista previa vuelve a decir «y sus abonos» sin cuántos son ni cuánto suman con su moneda.
  it("nombra la cantidad y la suma con su moneda, sumando las líneas", () => {
    expect(fraseDeAbonos([{ abonado: 100, devuelto: 0, abonosVigentes: 1, sinSaldoPorque: null }])).toMatch(/^1 abono por USD/);
    expect(fraseDeAbonos([
      { abonado: 100, devuelto: 0, abonosVigentes: 1, sinSaldoPorque: null },
      { abonado: 50, devuelto: 0, abonosVigentes: 2, sinSaldoPorque: null },
    ])).toMatch(/^3 abonos por USD/);
  });

  // Falla si la frase junta lo cobrado con lo que quedó, o esconde la devolución: 3 abonos por 400 con 100 devueltos son 300 netos.
  it("dice las devoluciones aparte y los abonos por lo cobrado", () => {
    expect(fraseDeAbonos([
      { abonado: 250, devuelto: 100, abonosVigentes: 2, sinSaldoPorque: null },
      { abonado: 50, devuelto: 0, abonosVigentes: 1, sinSaldoPorque: null },
    ])).toBe("3 abonos por USD 400,00; devuelto USD 100,00");
  });

  // Falla si un abono en otra moneda se suma como USD.
  it("un abono en otra moneda no se suma", () => {
    expect(fraseDeAbonos([{ abonado: 0, devuelto: 0, abonosVigentes: 2, sinSaldoPorque: "moneda_distinta" }])).toBe("2 abonos (alguno en otra moneda: sin suma)");
  });

  it("sin abonos no inventa nada", () => {
    expect(fraseDeAbonos([])).toBeNull();
  });
});
