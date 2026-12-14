import { describe, expect, it } from "vitest";
import { csvDeCitasPauta } from "@/lib/pauta/csv-citas";
import type { VistaRoasDePauta } from "@/lib/queries/roas-de-pauta";

// Atrapa: el nombre de una campaña de Meta que empieza por «=» se ejecutaba como fórmula al abrir el CSV de citas en Excel.
describe("csvDeCitasPauta", () => {
  it("neutraliza una celda que empieza por = + - @", () => {
    const vista = { envios: [{
      citas: [{ fecha: new Date("2026-11-05T15:00:00Z"), resultado: "show" }],
      campanaNombre: "=HYPERLINK(\"https://malicioso.test\")", conjuntoNombre: "+1", anuncioNombre: "@SUM(A1)", canal: "-cmd",
    }] } as unknown as VistaRoasDePauta;
    const [, fila] = csvDeCitasPauta(vista).trim().split("\r\n");
    expect(fila).toContain(`"'=HYPERLINK(""https://malicioso.test"")","'+1","'@SUM(A1)","'-cmd"`);
  });
});
