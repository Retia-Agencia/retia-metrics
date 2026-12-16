import { describe, expect, it } from "vitest";
import { copDeAbono, resumenMonetarioDeLinea, totalesMonetariosDeStudents, type VistaMonedaStudents } from "@/lib/students/moneda";

const linea = {
  lineaId: "vendida", precioListaUsd: 1200, valorVendidoUsd: 1000, saldoUsd: 400,
  estado: "vendida" as const, diaDeVenta: "2026-11-01",
};
const abonos = [
  { lineaId: "vendida", fecha: "2026-11-01", monto: 400, moneda: "USD", anuladoEn: null },
  { lineaId: "vendida", fecha: "2026-11-02", monto: 200, moneda: "USD", anuladoEn: null },
];
const base = { moneda: "cop" as const, trmHoy: 4000, tasasPorDia: { "2026-11-01": 3900, "2026-11-02": 3950 } };

describe("moneda de Students", () => {
  it("usa TRM de hoy para todo cuando el interruptor está apagado", () => {
    const resumen = resumenMonetarioDeLinea(linea, abonos, { ...base, trm: "hoy" });
    expect(resumen).toMatchObject({
      vendido: { valor: 4_000_000, tasa: 4000 }, pagado: { valor: 2_400_000 },
      saldo: { valor: 1_600_000, tasa: 4000 },
    });
  });

  it("usa cada TRM histórica para venta y pagos, pero el saldo queda a TRM de hoy", () => {
    const vista: VistaMonedaStudents = { ...base, trm: "pago" };
    const resumen = resumenMonetarioDeLinea(linea, abonos, vista);
    expect(resumen).toMatchObject({
      vendido: { valor: 3_900_000, tasa: 3900 }, pagado: { valor: 2_350_000 },
      saldo: { valor: 1_600_000, tasa: 4000 },
    });
    const propuesta = { ...linea, lineaId: "propuesta", estado: "propuesta" as const, diaDeVenta: null };
    expect(totalesMonetariosDeStudents([linea, propuesta], abonos, vista)).toEqual({
      vendido: 3_900_000, pagado: 2_350_000, saldo: 1_600_000,
    });
  });

  it("sin TRM devuelve ausencia y un abono COP queda nativo", () => {
    const sinTasa = resumenMonetarioDeLinea(linea, abonos, { ...base, trm: "hoy", trmHoy: null });
    expect(sinTasa.vendido.valor).toBeNull();
    expect(sinTasa.pagado.valor).toBeNull();
    expect(sinTasa.saldo.valor).toBeNull();
    const nativo = resumenMonetarioDeLinea(linea, [{ ...abonos[0], monto: 1_500_000, moneda: "COP" }], { ...base, trm: "hoy" });
    expect(nativo.pagado.valor).toBe(1_500_000);
  });

  // Falla si un abono cobrado en pesos se muestra o suma a la TRM (en cualquiera de las dos vistas) en vez de con los pesos del comprobante.
  it("un abono con los pesos del comprobante va tal cual en las dos vistas de TRM y no se marca como calculado", () => {
    const conComprobante = { ...abonos[0], monto: 500, montoCop: "1700000" };
    for (const trm of ["hoy", "pago"] as const) {
      const vista: VistaMonedaStudents = { ...base, trm };
      expect(copDeAbono(conComprobante, vista)).toEqual({ valor: 1_700_000, tasa: null, real: true });
      expect(copDeAbono(abonos[1], vista).real).toBe(false);
      const resumen = resumenMonetarioDeLinea(linea, [conComprobante, abonos[1]], vista);
      expect(resumen.pagado.valor).toBe(1_700_000 + 200 * (trm === "hoy" ? 4000 : 3950));
      expect(resumen.pagado.tasa).toBeNull();
    }
    expect(copDeAbono(conComprobante, { ...base, trm: "hoy", trmHoy: null }).valor).toBe(1_700_000);
  });
});
