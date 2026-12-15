import { describe, expect, it } from "vitest";
import { textoDeLote } from "@/lib/mcp/lotes";

interface Fila { nombre: string; se_puede_aplicar: boolean; razon: string | null; aviso?: string }

const texto = (filas: Fila[]) => textoDeLote({
  filas,
  invalidas: [],
  listaTodas: false,
  describir: (fila) => fila.nombre,
  cambio: () => "cambio",
  avisos: (fila) => (fila.aviso ? [fila.aviso] : []),
});

describe("textoDeLote", () => {
  // Falla si un aviso que dos filas comparten se lee como si fuera solo de la primera.
  it("un aviso repetido dice en cuántas filas aplica", () => {
    const filas = [
      { nombre: "A", se_puede_aplicar: true, razon: null, aviso: "Ya existe un abono igual." },
      { nombre: "B", se_puede_aplicar: true, razon: null, aviso: "Ya existe un abono igual." },
      { nombre: "C", se_puede_aplicar: true, razon: null, aviso: "Otro aviso." },
    ];
    const lineas = texto(filas).split("\n");
    expect(lineas).toContain("- Ya existe un abono igual. (2 filas)");
    expect(lineas).toContain("- Otro aviso.");
  });
});
