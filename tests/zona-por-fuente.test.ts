import { describe, expect, it } from "vitest";
import { parsearFecha, ZonaHorariaInvalidaError, ZONA_BOGOTA } from "@/lib/ingesta/fecha-de-celda";

/**
 * Ticket 053: una celda de fecha se lee con la zona DE SU FUENTE (`sources.tz_fechas`).
 *
 * 🩸 Typeform escribe `Submitted At` en UTC, y se parseaba como si fuera de Bogota:
 * cada fecha quedaba cinco horas corrida, y de 7pm a medianoche el lead caia en el
 * dia siguiente del embudo, sin un solo error. Evidencia en
 * la reconstruccion del flujo del 20-sep (`docs/_archivo/structure-hojas-y-migracion.md` §1; el original en git,
 * `da68cdf:docs/insumos/notas-segundo-cerebro/flujo-de-leads-y-closers-retia.md`: una fila con
 * `Submitted At` 16/9 23:05 sellada por el Apps Script a las 18:08 de Bogota) y en los
 * consolidados C2, que solo cuadran con la pestana Urgencias restando cinco horas.
 */
describe("parsearFecha con la zona de la fuente", () => {
  it("la misma celda da instantes distintos en UTC y en Bogota: cinco horas", () => {
    const enUtc = parsearFecha("16/9/2026 23:05:00", "UTC")!;
    const enBogota = parsearFecha("16/9/2026 23:05:00", ZONA_BOGOTA)!;

    expect(enUtc.toISOString()).toBe("2026-09-16T23:05:00.000Z");
    expect(enBogota.toISOString()).toBe("2026-09-17T04:05:00.000Z");
    expect(enBogota.getTime() - enUtc.getTime()).toBe(5 * 60 * 60 * 1000);
  });

  it("sin zona sigue siendo Bogota: el comportamiento de hoy no cambia por defecto", () => {
    expect(parsearFecha("7/8/2026 14:30:00")!.toISOString()).toBe(
      parsearFecha("7/8/2026 14:30:00", ZONA_BOGOTA)!.toISOString(),
    );
  });

  it("una fecha sin hora en UTC es la medianoche UTC de ese dia", () => {
    expect(parsearFecha("3/12/2026", "UTC")!.toISOString()).toBe("2026-12-03T00:00:00.000Z");
  });

  it("respeta el horario de verano de una zona que lo tiene", () => {
    // Nueva York: UTC-4 en julio, UTC-5 en enero. Bogota no tiene, pero una fuente si podria.
    expect(parsearFecha("1/7/2026 12:00:00", "America/New_York")!.toISOString()).toBe(
      "2026-07-01T16:00:00.000Z",
    );
    expect(parsearFecha("15/1/2026 12:00:00", "America/New_York")!.toISOString()).toBe(
      "2026-01-15T17:00:00.000Z",
    );
  });

  it("el centinela sigue siendo null en cualquier zona", () => {
    expect(parsearFecha("1/1/0001 0:00:00", "UTC")).toBeNull();
    expect(parsearFecha("30/12/1899", "UTC")).toBeNull();
  });

  it("una zona que no existe falla ruidosamente, no se adivina", () => {
    expect(() => parsearFecha("16/9/2026 23:05:00", "America/Medellin")).toThrow(
      ZonaHorariaInvalidaError,
    );
    // Ni siquiera con una celda vacia: la configuracion rota se reporta igual.
    expect(() => parsearFecha("", "Bogota")).toThrow(ZonaHorariaInvalidaError);
  });
});
