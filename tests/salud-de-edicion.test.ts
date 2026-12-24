import { describe, expect, it } from "vitest";
import type { CapacidadDeEdicion } from "@/lib/media/capacidad-de-edicion";
import { saludDeEdicion } from "@/lib/media/salud-de-edicion";

// 2026-12-07 es lunes.
const LUNES = "2026-12-07";
const DE_LUNES_A_VIERNES = [1, 2, 3, 4, 5];

function fila(cambios: Partial<CapacidadDeEdicion> = {}): CapacidadDeEdicion {
  return { editorId: "a", videosPorDia: 2, diasQueEdita: DE_LUNES_A_VIERNES, rigeDesde: "2026-12-01", ...cambios };
}
const DOS_EDITORES = [fila(), fila({ editorId: "b", videosPorDia: 1 })];

const salud = (porEditar: number, capacidades: CapacidadDeEdicion[], hoy: string, entregadas: Record<string, number> = {}) =>
  saludDeEdicion({ porEditar, capacidades, hoy, entregadasHoy: new Map(Object.entries(entregadas)) });

describe("saludDeEdicion", () => {
  it("6 videos a 3 por día desde el lunes: trabajo hasta el martes y hay que grabar a más tardar el martes", () => {
    expect(salud(6, DOS_EDITORES, LUNES)).toEqual({
      trabajoHasta: "2026-12-08",
      primerDiaSinMaterial: "2026-12-09",
      grabarAMasTardar: "2026-12-08",
    });
  });

  it("un día que no alcanza a llenarse cuenta como trabajo y ya como falta de material", () => {
    expect(salud(7, DOS_EDITORES, LUNES)).toMatchObject({ trabajoHasta: "2026-12-09", primerDiaSinMaterial: "2026-12-09" });
  });

  // Falla si la cuenta gasta otra vez el cupo de hoy: pediría grabar un día antes de lo que pedía en la mañana.
  it("lo entregado hoy gasta el cupo de hoy de quien lo entregó, no el de otro", () => {
    expect(salud(3, DOS_EDITORES, LUNES, { a: 2, b: 1 })).toEqual(salud(6, DOS_EDITORES, LUNES));
    expect(salud(1, DOS_EDITORES, LUNES, { a: 5 })).toMatchObject({ trabajoHasta: LUNES, primerDiaSinMaterial: "2026-12-08" });
  });

  // Falla si un día ya cumplido se toma como un día en que nadie edita: a quien edita una vez por semana no le saldría fecha.
  it("quien edita solo los lunes y ya entregó hoy vuelve a editar el lunes siguiente", () => {
    const soloLunes = [fila({ videosPorDia: 1, diasQueEdita: [1] })];
    expect(salud(0, soloLunes, LUNES, { a: 1 })).toMatchObject({ trabajoHasta: null, primerDiaSinMaterial: "2026-12-14" });
  });

  it("se graba el último día hábil antes de que falte material, u hoy si ya no queda ninguno", () => {
    const viernes = "2026-12-11";
    const sabado = "2026-12-12";
    expect(salud(10, [fila()], LUNES)?.grabarAMasTardar).toBe(viernes);
    expect(salud(0, [fila()], sabado)?.grabarAMasTardar).toBe(sabado);
    expect(salud(1, [fila()], LUNES)?.grabarAMasTardar).toBe(LUNES);
  });

  it("los días sin nadie editando no gastan videos, y el sábado gasta solo si alguien edita sábado", () => {
    const jueves = "2026-12-10";
    expect(salud(6, [fila()], jueves)).toMatchObject({ trabajoHasta: "2026-12-14", primerDiaSinMaterial: "2026-12-15" });
    const conSabado = [fila({ diasQueEdita: [...DE_LUNES_A_VIERNES, 6] })];
    expect(salud(6, conSabado, jueves)).toMatchObject({ trabajoHasta: "2026-12-12", primerDiaSinMaterial: "2026-12-14" });
  });

  it("un cambio con fecha futura releva la fila anterior desde ese día, no antes", () => {
    const capacidades = [fila({ videosPorDia: 6, rigeDesde: "2026-12-09" }), fila()];
    expect(salud(10, capacidades, LUNES)).toMatchObject({ trabajoHasta: "2026-12-09", primerDiaSinMaterial: "2026-12-10" });
  });

  // Falla si el hueco antes de grabar cierra la cuenta, o si lo que quedaba se gasta después de grabar y no antes.
  it("lo que llega un día futuro se edita desde ese día, aunque antes ya falte material", () => {
    const jueves = "2026-12-10";
    const conLlegada = (porEditar: number) => saludDeEdicion({ porEditar, capacidades: [fila()], hoy: LUNES, entregadasHoy: new Map(), llegan: { dia: jueves, videos: 3 } });
    expect(conLlegada(1)).toMatchObject({ trabajoHasta: "2026-12-11", primerDiaSinMaterial: "2026-12-11" });
    expect(conLlegada(8)).toMatchObject({ trabajoHasta: "2026-12-14", primerDiaSinMaterial: "2026-12-14" });
  });

  it("devuelve null si en un año no llega a faltar material, y no confunde con eso a quien empieza semanas después", () => {
    const sinSalida = [
      [],
      [fila({ videosPorDia: 0 })],
      [fila({ diasQueEdita: [] })],
      [fila(), fila({ videosPorDia: 0, rigeDesde: "2026-12-08" })],
      // Un año mal escrito no puede dejar la pantalla recorriendo millones de días.
      [fila({ rigeDesde: "9999-12-31" })],
    ];
    for (const capacidades of sinSalida) expect(salud(6, capacidades, LUNES)).toBeNull();
    expect(salud(1, [fila({ rigeDesde: "2027-01-04" })], LUNES)).toMatchObject({ trabajoHasta: "2027-01-04", primerDiaSinMaterial: "2027-01-04" });
  });
});
