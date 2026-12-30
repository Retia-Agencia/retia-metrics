import { describe, expect, it } from "vitest";
import type { EstadoDeEspacio } from "@/lib/media/agenda-de-creador";
import { sumarDias } from "@/lib/dias-habiles";
import { tirasDeLaSemana } from "@/lib/media/tiras-de-la-semana";

const LUNES = "2026-10-26";
const cuenta = (porEditar: number, entregadasHoy = 0) => ({
  hoy: LUNES, porEditar, entregadasHoy: new Map([["e", entregadasHoy]]),
  // Dos al día, de lunes a viernes.
  capacidades: [{ editorId: "e", creadorId: "c", videosPorDia: 2, diasQueEdita: [1, 2, 3, 4, 5], rigeDesde: "2026-10-01" }],
});
const dias = (...estados: EstadoDeEspacio[][]) => Array.from({ length: 10 }, (_, i) => ({
  dia: sumarDias(LUNES, i), sinEspacio: [], espacios: (estados[i] ?? []).map((estado) => ({ estado })),
})) as never;

describe("las tiras de la semana", () => {
  // Falla si un día sin editor se pinta vacío, o si lo entregado hoy vuelve a ocupar el cupo de hoy.
  it("la edición reparte lo que hay por editar en los cupos de cada día", () => {
    expect(tirasDeLaSemana(cuenta(3), dias()).map(({ edicion }) => edicion)).toEqual(["lleno", "medio", "vacio", "vacio", "vacio", "no_toca", "no_toca"]);
    expect(tirasDeLaSemana(cuenta(2, 2), dias()).map(({ edicion }) => edicion).slice(0, 3)).toEqual(["no_toca", "lleno", "vacio"]);
  });

  // Falla si lo que sube el creador cuenta como espacio por llenar.
  it("la parrilla dice si los espacios del día ya tienen video listo", () => {
    const semana = dias(["publicada", "aprobada"], ["aprobada", "vacio"], ["en_camino"], ["vacio", "no_salio"], ["lo_sube_el_creador"]);
    expect(tirasDeLaSemana(cuenta(0), semana).map(({ parrilla }) => parrilla)).toEqual(["lleno", "medio", "medio", "vacio", "no_toca", "no_toca", "no_toca"]);
  });
});
