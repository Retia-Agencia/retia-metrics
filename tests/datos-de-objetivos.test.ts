import { describe, expect, it } from "vitest";
import type { VistaDeCohorte } from "@/lib/queries/dashboard";
import { cuposContraMeta, diaHabilDeLaSemana } from "@/lib/queries/objetivos";
import type { VistaDelDashboard } from "@/lib/queries/vista-dashboard";

/**
 * Objetivos (505, 506) no calcula métricas: toma las de `armarVistaDelDashboard`. Lo que sí arma es el
 * día hábil de la semana y el par real/meta del día y la semana, que se prueban aquí.
 */

describe("el día hábil de la semana (252)", () => {
  it("el miércoles 14-oct-2026 es el día 3 de 5", () => {
    expect(diaHabilDeLaSemana("2026-10-14")).toEqual({ dia: 3, total: 5 });
  });

  it("un sábado cuenta como el viernes y el lunes abre la semana", () => {
    expect(diaHabilDeLaSemana("2026-10-17")).toEqual({ dia: 5, total: 5 });
    expect(diaHabilDeLaSemana("2026-10-19")).toEqual({ dia: 1, total: 5 });
  });

  it("un domingo es el último día de su semana, no el primero de la siguiente", () => {
    expect(diaHabilDeLaSemana("2026-10-18")).toEqual({ dia: 5, total: 5 });
  });
});

describe("los cupos del día y la semana contra su meta (252)", () => {
  const cohorte = (metaDinamica: number | null): VistaDeCohorte => ({
    cohorteId: "c-1", codigo: "C3", meta: 50, vendidos: 20, vendidosDelCloser: null, faltan: 30,
    ventana: metaDinamica === null ? null : {
      inicio: "2026-09-25", cierre: "2026-11-06", dia: 13, total: 32, habilesRestantes: 20,
      metaDinamica, metaLineal: 50 / 32, esperado: 20.3, cumplimiento: 0.985,
    },
  });
  const vista = (cambios: Partial<VistaDelDashboard> = {}) => ({
    cohorte: cohorte(1.5),
    embudo: { cierres: 3 },
    metasDelMes: {
      compensacionSemanal: { desde: "2026-10-12", hasta: "2026-10-18", meta: 8, vendidos: 4, faltan: 4, porDia: 2, diasHabilesRestantes: 2 },
    },
    ...cambios,
  }) as unknown as VistaDelDashboard;

  it("cada número sale tal cual de la vista: no se recalcula", () => {
    expect(cuposContraMeta(vista())).toEqual({ dia: { real: 3, meta: 1.5 }, semana: { real: 4, meta: 8 } });
  });

  it("sin cohorte, sin ventana o sin semana: meta nula, nunca cero", () => {
    expect(cuposContraMeta(vista({ cohorte: null, metasDelMes: { compensacionSemanal: null } as never })))
      .toEqual({ dia: { real: 3, meta: null }, semana: { real: 0, meta: null } });
    expect(cuposContraMeta(vista({ cohorte: cohorte(null) })).dia.meta).toBeNull();
  });

  it("con la meta del día ya cumplida, la meta dinámica 0 se conserva (no se vuelve nula)", () => {
    expect(cuposContraMeta(vista({ cohorte: cohorte(0) })).dia).toEqual({ real: 3, meta: 0 });
  });
});
