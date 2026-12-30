import { describe, expect, it } from "vitest";
import type { CapacidadDeEdicion } from "@/lib/media/capacidad-de-edicion";
import { porUrgencia, queHacer } from "@/lib/media/que-hacer";
import { saludDeEdicion } from "@/lib/media/salud-de-edicion";
import type { SaludDePublicacion } from "@/lib/media/salud-de-publicacion";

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
  it("6 videos a 3 por día desde el lunes: trabajo hasta el martes y desde el miércoles falta material", () => {
    expect(salud(6, DOS_EDITORES, LUNES)).toEqual({
      trabajoHasta: "2026-12-08",
      primerDiaSinMaterial: "2026-12-09",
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

describe("queHacer", () => {
  const hacer = (primerDiaSinMaterial: string, vacio: SaludDePublicacion["vacio"] = null, diasParaElCrudo = 1, hoy = LUNES, diasParaPublicar = 2) =>
    queHacer({ edicion: { trabajoHasta: null, primerDiaSinMaterial }, publicacion: { vacio }, reglas: { diasParaElCrudo, diasParaPublicar }, hoy });
  const el = (dia: string, falta: "grabacion" | "edicion" | "aprobacion") => ({ dia, hora: "15:00", falta });

  // Falla si no se descuentan los días que tarda el crudo, si cuentan sábado y domingo, o si manda grabar en el pasado.
  it("se graba con los días hábiles que tarda el crudo de anticipación, u hoy si ya no alcanza", () => {
    expect(hacer("2026-12-14")).toEqual({ accion: "grabar", dia: "2026-12-11" });
    expect(hacer("2026-12-14", null, 3)).toEqual({ accion: "grabar", dia: "2026-12-09" });
    expect(hacer("2026-12-14", null, 0)).toEqual({ accion: "grabar", dia: "2026-12-14" });
    expect(hacer("2026-12-14", null, 1, "2026-12-12")).toEqual({ accion: "grabar", dia: "2026-12-12" });
  });

  // Falla si el fin de semana cuenta como el día que se resta: mandaría grabar el viernes y el crudo llegaría el lunes, tarde.
  it("lo que se necesita un fin de semana tiene que llegar el viernes", () => {
    expect(hacer("2026-12-30", el("2026-12-21", "grabacion"), 1, LUNES, 1)).toEqual({ accion: "grabar", dia: "2026-12-17" });
  });

  // Falla si lo ya grabado sin confirmar queda detrás de otra acción, o si solo sale cuando el creador tiene editor.
  it("lo que ya tiene crudo se revisa antes que todo, también sin editor", () => {
    const revisar = (fecha: string) => queHacer({ porRevisar: { id: "g", fecha }, edicion: null, publicacion: null, reglas: { diasParaElCrudo: 1, diasParaPublicar: 2 }, hoy: LUNES });
    const [deHoy, deAntes] = [revisar(LUNES), revisar("2026-12-04")];
    expect(deAntes).toEqual({ accion: "revisar", dia: "2026-12-04", grabacionId: "g" });
    const grabarHoy = { accion: "grabar", dia: LUNES } as const;
    expect([grabarHoy, deHoy, deAntes].sort(porUrgencia)).toEqual([deAntes, deHoy, grabarHoy]);
  });

  // Falla si manda grabar cuando lo que deja vacío el espacio es editar o aprobar: grabar más no lo llena.
  it("si el espacio se vacía antes, pide lo que lo llena", () => {
    expect(hacer("2026-12-14", el("2026-12-09", "aprobacion"))).toEqual({ accion: "aprobar", dia: "2026-12-09" });
    expect(hacer("2026-12-14", el("2026-12-09", "edicion"))).toEqual({ accion: "editar", dia: "2026-12-09" });
    expect(hacer("2026-12-14", el("2026-12-18", "edicion"))).toEqual({ accion: "grabar", dia: "2026-12-11" });
    expect(hacer("2026-12-14", el("2026-12-11", "grabacion"))).toEqual({ accion: "grabar", dia: "2026-12-08" });
  });
});
