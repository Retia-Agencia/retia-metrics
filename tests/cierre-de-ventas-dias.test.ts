import { describe, expect, it } from "vitest";
import { diasDelCierre } from "@/lib/cierre-de-ventas/texto";

// Puro: qué días revisa el cierre de la mañana (ticket 509). Dueño de «solo días hábiles; el lunes revisa el fin de semana».
describe("días del cierre de ventas", () => {
  it("el lunes revisa viernes siempre y sábado y domingo solo con actividad (falla si el viernes se pierde o se repite el sábado)", () => {
    expect(diasDelCierre("2026-12-14")).toEqual([
      { dia: "2026-12-11", siempre: true },
      { dia: "2026-12-12", siempre: false },
      { dia: "2026-12-13", siempre: false },
    ]);
  });

  it("otro día hábil revisa solo el anterior, también a través de un cambio de mes, y el fin de semana no revisa nada (falla si sale el sábado o el domingo)", () => {
    expect(diasDelCierre("2026-12-08")).toEqual([{ dia: "2026-12-07", siempre: true }]);
    expect(diasDelCierre("2026-12-01")).toEqual([{ dia: "2026-11-30", siempre: true }]);
    expect(diasDelCierre("2026-12-12")).toEqual([]);
    expect(diasDelCierre("2026-12-13")).toEqual([]);
  });
});
