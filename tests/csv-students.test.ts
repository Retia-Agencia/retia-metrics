import { describe, expect, it } from "vitest";
import { csvDeStudents, type FilaCsvStudent } from "@/lib/students/csv-students";

const base: FilaCsvStudent = {
  nombre: "Ana", correo: "ana@x.co", telefono: "573001112233", cedula: "1020304050", sku: "VIRTUAL-C3",
  cohorte: "C3", etapa: "Ganado Pago Parcial", dueno: "Jerónimo", valorVendidoUsd: 1000, pagadoUsd: 400,
  saldoUsd: 600, primerAbono: "2026-11-05", onboarding: null,
};

describe("csvDeStudents", () => {
  it("las cifras declaran USD en el encabezado, el saldo desconocido queda vacío y el negativo no se vuelve texto", () => {
    const [encabezado, fila] = csvDeStudents([
      base,
      { ...base, saldoUsd: null },
      { ...base, saldoUsd: -50 },
    ]).replace("﻿", "").split("\r\n");
    expect(encabezado).toContain('"valor_vendido_usd","pagado_usd","saldo_usd"');
    expect(fila).toContain('"1000","400","600"');
    const filas = csvDeStudents([{ ...base, saldoUsd: null }, { ...base, saldoUsd: -50 }]).split("\r\n");
    expect(filas[1]).toContain('"1000","400","","2026-11-05"');
    expect(filas[2]).toContain('"400","-50"');
  });

  it("empieza con BOM y neutraliza una fórmula en el nombre", () => {
    const csv = csvDeStudents([{ ...base, nombre: '=HYPERLINK("x")' }]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
