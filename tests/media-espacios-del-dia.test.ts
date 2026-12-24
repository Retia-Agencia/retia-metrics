import { describe, expect, it } from "vitest";
import { espaciosDelDia, type CambioDeUnDia, type Norma } from "@/lib/media/espacios-del-dia";

const MANANA = { id: "manana", nombre: "Mañana", hora: "08:00" };
const TARDE = { id: "tarde", nombre: "Tarde", hora: "18:00" };
const EXTRA = { id: "extra", nombre: "Extra", hora: "12:30" };
const MARTES = 2;
const todosLosDias = (tipo: string) => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, tipo]));

/** La semana inicial: un orgánico cada mañana. */
const base: Norma = { desde: "2026-11-01", hasta: null, espacios: [{ ...MANANA, tipoPorDia: todosLosDias("organico") }] };

const resumen = (dia: string, normas: Norma[], cambios: CambioDeUnDia[] = []) =>
  espaciosDelDia(dia, { normas, cambios }).map((e) => `${e.hora} ${e.tipoId}`);

describe("espaciosDelDia", () => {
  it("una norma futura no mueve nada antes de su fecha", () => {
    const futura: Norma = { desde: "2026-12-14", hasta: null, espacios: [{ ...TARDE, tipoPorDia: todosLosDias("venta") }] };
    // La nueva va primero: el orden en que llegan las filas no decide.
    expect(resumen("2026-10-31", [futura, base])).toEqual([]);
    expect(resumen("2026-12-13", [futura, base])).toEqual(["08:00 organico"]);
    expect(resumen("2026-12-14", [futura, base])).toEqual(["18:00 venta"]);
  });

  it("una norma con fecha de fin rige ese último día y al siguiente vuelve la anterior", () => {
    const diciembre: Norma = { desde: "2026-12-14", hasta: "2027-01-04", espacios: [{ ...TARDE, tipoPorDia: todosLosDias("venta") }] };
    expect(resumen("2027-01-04", [diciembre, base])).toEqual(["18:00 venta"]);
    expect(resumen("2027-01-05", [diciembre, base])).toEqual(["08:00 organico"]);
  });

  it("si dos normas empiezan el mismo día, la temporada va encima de la abierta", () => {
    const temporada: Norma = { desde: base.desde, hasta: "2026-11-10", espacios: [{ ...TARDE, tipoPorDia: todosLosDias("venta") }] };
    for (const normas of [[base, temporada], [temporada, base]]) {
      expect(resumen("2026-11-10", normas)).toEqual(["18:00 venta"]);
      expect(resumen("2026-11-11", normas)).toEqual(["08:00 organico"]);
    }
  });

  it("un espacio de un solo día no vuelve la semana siguiente; el de todos los martes sí, y solo los martes", () => {
    // 2026-12-15 y 2026-12-22 son martes.
    const soloUnDia: CambioDeUnDia = { fecha: "2026-12-15", espacio: EXTRA, tipoId: "venta" };
    expect(resumen("2026-12-15", [base], [soloUnDia])).toEqual(["08:00 organico", "12:30 venta"]);
    expect(resumen("2026-12-22", [base], [soloUnDia])).toEqual(["08:00 organico"]);

    const todosLosMartes: Norma = {
      desde: "2026-12-15",
      hasta: null,
      espacios: [{ ...EXTRA, tipoPorDia: { [MARTES]: "venta" } }, ...base.espacios],
    };
    expect(resumen("2026-12-15", [base, todosLosMartes])).toEqual(["08:00 organico", "12:30 venta"]);
    expect(resumen("2026-12-16", [base, todosLosMartes])).toEqual(["08:00 organico"]);
    expect(resumen("2026-12-22", [base, todosLosMartes])).toEqual(["08:00 organico", "12:30 venta"]);
  });

  it("cambiar o cerrar un espacio en una fecha no lo duplica ni toca los demás días", () => {
    const cambiar: CambioDeUnDia = { fecha: "2026-12-24", espacio: { ...MANANA, hora: "10:00" }, tipoId: "carrusel" };
    const cerrar: CambioDeUnDia = { fecha: "2026-12-25", espacio: MANANA, tipoId: null };
    expect(resumen("2026-12-24", [base], [cambiar, cerrar])).toEqual(["10:00 carrusel"]);
    expect(resumen("2026-12-25", [base], [cambiar, cerrar])).toEqual([]);
    expect(resumen("2026-12-26", [base], [cambiar, cerrar])).toEqual(["08:00 organico"]);
  });
});
