import { describe, expect, it } from "vitest";
import { fraseDeAbonos } from "@/lib/mcp/acciones/resumen";

describe("fraseDeAbonos (vistas previas de anular_linea, cambiar_sku y mover_etapa)", () => {
  // Falla si la vista previa vuelve a decir «y sus abonos» sin cuántos son ni cuánto suman con su moneda.
  it("nombra la cantidad y la suma con su moneda, una por moneda", () => {
    expect(fraseDeAbonos({ cantidad: 1, porMoneda: [{ moneda: "USD", total: 100 }] })).toMatch(/^1 abono por USD/);
    const dos = fraseDeAbonos({ cantidad: 3, porMoneda: [{ moneda: "USD", total: 100 }, { moneda: "COP", total: 400000 }] });
    expect(dos).toMatch(/^3 abonos por USD.* \+ COP/);
  });

  it("sin abonos no inventa nada", () => {
    expect(fraseDeAbonos({ cantidad: 0, porMoneda: [] })).toBeNull();
  });
});
