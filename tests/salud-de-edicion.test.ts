import { describe, expect, it } from "vitest";
import { saludDeEdicion, type CapacidadDeEdicion } from "@/lib/media/salud-de-edicion";

// 2026-12-07 es lunes.
const LUNES = "2026-12-07";
const DE_LUNES_A_VIERNES = [1, 2, 3, 4, 5];

function fila(cambios: Partial<CapacidadDeEdicion> = {}): CapacidadDeEdicion {
  return { editorId: "a", videosPorDia: 2, diasQueEdita: DE_LUNES_A_VIERNES, rigeDesde: "2026-12-01", ...cambios };
}

const DOS_EDITORES = [fila(), fila({ editorId: "b", videosPorDia: 1 })];

describe("saludDeEdicion", () => {
  it("6 videos a 3 por día desde el lunes: trabajo hasta el martes y sin material el miércoles", () => {
    expect(saludDeEdicion({ porEditar: 6, capacidades: DOS_EDITORES, hoy: LUNES })).toEqual({
      trabajoHasta: "2026-12-08",
      primerDiaSinMaterial: "2026-12-09",
    });
  });

  it("un día que no alcanza a llenarse cuenta como trabajo y ya como falta de material", () => {
    expect(saludDeEdicion({ porEditar: 7, capacidades: DOS_EDITORES, hoy: LUNES })).toEqual({
      trabajoHasta: "2026-12-09",
      primerDiaSinMaterial: "2026-12-09",
    });
  });

  it("los días sin nadie editando no gastan videos, y el sábado gasta solo si alguien edita sábado", () => {
    const jueves = "2026-12-10";
    expect(saludDeEdicion({ porEditar: 6, capacidades: [fila()], hoy: jueves })).toEqual({
      trabajoHasta: "2026-12-14",
      primerDiaSinMaterial: "2026-12-15",
    });
    const conSabado = [fila({ diasQueEdita: [...DE_LUNES_A_VIERNES, 6] })];
    expect(saludDeEdicion({ porEditar: 6, capacidades: conSabado, hoy: jueves })).toEqual({
      trabajoHasta: "2026-12-12",
      primerDiaSinMaterial: "2026-12-14",
    });
  });

  it("un cambio con fecha futura releva la fila anterior desde ese día, no antes", () => {
    const capacidades = [fila({ videosPorDia: 6, rigeDesde: "2026-12-09" }), fila()];
    expect(saludDeEdicion({ porEditar: 10, capacidades, hoy: LUNES })).toEqual({
      trabajoHasta: "2026-12-09",
      primerDiaSinMaterial: "2026-12-10",
    });
  });

  it("devuelve null si los videos no se terminan nunca, y no confunde con eso a quien empieza semanas después", () => {
    const sinSalida = [
      [],
      [fila({ videosPorDia: 0 })],
      [fila({ diasQueEdita: [] })],
      [fila(), fila({ videosPorDia: 0, rigeDesde: "2026-12-08" })],
    ];
    for (const capacidades of sinSalida) {
      expect(saludDeEdicion({ porEditar: 6, capacidades, hoy: LUNES })).toBeNull();
    }
    const empiezaEnEnero = [fila({ rigeDesde: "2027-01-04" })];
    expect(saludDeEdicion({ porEditar: 1, capacidades: empiezaEnEnero, hoy: LUNES })).toEqual({
      trabajoHasta: "2027-01-04",
      primerDiaSinMaterial: "2027-01-04",
    });
  });
});
