import { describe, expect, it } from "vitest";
import { conteo, dinero, sumarDinero, tasa } from "@/lib/queries/agregado-programas";

describe("agregado entre programas", () => {
  it("agrupa dinero por moneda, sin convertirlo, y ordena las monedas", () => {
    expect(sumarDinero([])).toEqual([]);
    expect(sumarDinero([
      [dinero("USD", 10), dinero("COP", 2_000)],
      [dinero("USD", 7.5)],
    ])).toEqual([dinero("COP", 2_000), dinero("USD", 17.5)]);
  });

  it("no admite tasas ni conteos en el tipo", () => {
    // @ts-expect-error ADR 0048: una tasa no es dinero.
    sumarDinero([[tasa(0.5)]]);
    // @ts-expect-error ADR 0048: un conteo tampoco.
    sumarDinero([[conteo(1)]]);
  });
});
