import { describe, expect, it } from "vitest";
import { fraseDeSiguientePagina } from "@/lib/mcp/herramientas/paginacion";

describe("fraseDeSiguientePagina", () => {
  // Falla si una página pasada del final se lee como «no hay otra página» y parece que no hay datos.
  it("dice cuál es la última cuando la página pedida la pasa", () => {
    expect(fraseDeSiguientePagina(9, 50, 120)).toBe("No hay página 9: la última es la 3.");
    expect(fraseDeSiguientePagina(2, 50, 120)).toBe("Hay otra página; pide pagina 3.");
    expect(fraseDeSiguientePagina(3, 50, 120)).toBe("No hay otra página.");
    expect(fraseDeSiguientePagina(1, 50, 0)).toBe("No hay otra página.");
  });
});
