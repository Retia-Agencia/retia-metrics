import { describe, expect, it } from "vitest";
import { diasDelCierre } from "@/lib/cierre-de-ventas/texto";

// Puro: qué días trae el cierre de la mañana (ticket 509). El dueño de la regla «el lunes trae el fin de semana».
describe("días del cierre de ventas", () => {
  it("el lunes trae sábado y domingo, en ese orden (falla si el lunes solo reporta el domingo y el sábado se pierde)", () => {
    expect(diasDelCierre("2026-12-07")).toEqual(["2026-12-05", "2026-12-06"]);
  });

  it("otro día trae solo el anterior, también a través de un cambio de mes (falla si martes o domingo repiten días)", () => {
    expect(diasDelCierre("2026-12-08")).toEqual(["2026-12-07"]);
    expect(diasDelCierre("2026-12-01")).toEqual(["2026-11-30"]);
    expect(diasDelCierre("2026-12-06")).toEqual(["2026-12-05"]);
  });
});
