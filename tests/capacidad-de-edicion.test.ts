import { describe, expect, it } from "vitest";
import { capacidadesVigentes, colaConVecinos, loQueTocaHoy, quienesEditan } from "@/lib/media/capacidad-de-edicion";

const LUNES = "2026-12-21";
const DOMINGO = "2026-12-20";
const DE_LUNES_A_VIERNES = [1, 2, 3, 4, 5];

const regla = (videosPorDia: number, rigeDesde: string, o: { editorId?: string; creadorId?: string } = {}) => ({
  editorId: "e1", creadorId: "ana", videosPorDia, diasQueEdita: DE_LUNES_A_VIERNES, rigeDesde, ...o,
});
const cola = (...creadores: string[]) => creadores.map((creadorId, i) => ({ id: i + 1, creadorId }));
const ids = (piezas: readonly { id: number }[]) => piezas.map((pieza) => pieza.id);

describe("la capacidad que rige un día", () => {
  // Falla si un cambio programado se aplica antes de su fecha, o si gana la fila más vieja: la meta de hoy saldría mal.
  it("un cambio futuro no altera hoy y el día que llega releva al anterior, para cada editor", () => {
    const filas = [regla(5, "2026-12-22"), regla(2, "2026-12-01"), regla(3, "2026-12-10"), regla(1, "2026-12-01", { editorId: "e2" })];
    const videos = (dia: string) => Object.fromEntries(capacidadesVigentes(filas, dia).map((fila) => [fila.editorId, fila.videosPorDia]));
    expect(videos(LUNES)).toEqual({ e1: 3, e2: 1 });
    expect(videos("2026-12-22")).toEqual({ e1: 5, e2: 1 });
    expect(videos("2026-11-30")).toEqual({});
  });
});

describe("lo que toca hoy", () => {
  // Falla si lo ya entregado deja de descontar: al entregar un video le aparecería otro, sin fin.
  it("toma las primeras de cada creador hasta su cupo y descuenta lo entregado hoy", () => {
    const entrada = { cola: cola("ana", "ana", "beto", "ana", "beto"), capacidades: [regla(2, "2026-12-01"), regla(1, "2026-12-01", { creadorId: "beto" })], hoy: LUNES };
    const alEmpezar = loQueTocaHoy({ ...entrada, entregadasHoy: [] });
    expect([ids(alEmpezar.tocanHoy), ids(alEmpezar.siguen)]).toEqual([[1, 2, 3], [4, 5]]);
    const conUna = loQueTocaHoy({ ...entrada, entregadasHoy: [{ creadorId: "ana" }] });
    expect([ids(conUna.tocanHoy), ids(conUna.siguen)]).toEqual([[1, 3], [2, 4, 5]]);
  });

  it("no toca nada un día que no edita, ni de un creador sin capacidad", () => {
    expect(loQueTocaHoy({ cola: cola("ana"), capacidades: [regla(2, "2026-12-01")], entregadasHoy: [], hoy: DOMINGO }).tocanHoy).toEqual([]);
    expect(loQueTocaHoy({ cola: cola("beto"), capacidades: [regla(2, "2026-12-01")], entregadasHoy: [], hoy: LUNES }).tocanHoy).toEqual([]);
  });

  // Falla si «Subir» cambia el puesto con el de encima aunque sea de otro creador: el cupo es por creador, y el video seguiría en «Después».
  it("el primero de «Después» sube por el puesto de un video de su mismo creador", () => {
    const [ana1, beto1, ana2] = [["1", "ana"], ["2", "beto"], ["3", "ana"]].map(([id, creadorId]) => ({ id, creadorId }));
    const vecinos = colaConVecinos({ ahora: ana1, hoy: [beto1], despues: [ana2] }).map(({ pieza, subeCon, bajaCon }) => [pieza.id, subeCon, bajaCon]);
    expect(vecinos).toEqual([["1", null, "2"], ["2", "1", null], ["3", "1", null]]);
  });
});

describe("quiénes le editan a un creador", () => {
  // Falla si se propone a quien ya no le edita, o si va primero el que saca más al día aunque su cola lo deje libre después.
  it("primero el que tiene cupo antes, según su cola y lo que ya entregó hoy; quien ya no le edita no sale", () => {
    const capacidades = [
      regla(3, "2026-12-01"),
      regla(1, "2026-12-01", { editorId: "e2" }),
      regla(2, "2026-12-01", { editorId: "e3" }), regla(0, "2026-12-10", { editorId: "e3" }),
      regla(5, "2026-12-28", { editorId: "e4" }),
    ];
    const orden = (enCola: Record<string, number>, entregadas: Record<string, number> = {}) =>
      quienesEditan({ capacidades, enCola: new Map(Object.entries(enCola)), entregadasHoy: new Map(Object.entries(entregadas)), hoy: LUNES });
    expect(orden({})).toEqual(["e1", "e2", "e4"]);
    expect(orden({ e1: 3 })).toEqual(["e2", "e1", "e4"]);
    expect(orden({ e1: 2 }, { e1: 1 })).toEqual(["e2", "e1", "e4"]);
  });
});
