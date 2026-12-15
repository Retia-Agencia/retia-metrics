import { describe, expect, it } from "vitest";
import { ErrorDeApp } from "@/lib/errors";
import { traducirErrorDeLaBase } from "@/lib/mcp/lotes";

describe("traducirErrorDeLaBase (seleccion de preparar_accion)", () => {
  // Falla si un error de Postgres por una columna o un valor inválido vuelve a llegar crudo, en inglés y con nombres de la base.
  it.each([
    ["sql_42703", 'column "dueno" does not exist', "no existe"],
    ["sql_22P02", 'invalid input value for enum etapa_deal: "nada"', "no admite"],
  ])("la causa %s sale en español y sin el texto crudo", (causa, mensaje, esperado) => {
    // La forma real que deja `consultar_datos`: un ErrorDeApp con el texto de la base dentro.
    const traducido = traducirErrorDeLaBase(new ErrorDeApp(`La consulta no es válida: ${mensaje}`, 422, causa));
    expect(traducido).toBeInstanceOf(ErrorDeApp);
    expect((traducido as ErrorDeApp).message).toContain(esperado);
    expect((traducido as ErrorDeApp).message).not.toContain("etapa_deal");
    expect((traducido as ErrorDeApp).message).not.toContain("dueno");
  });

  it("un error de la app o desconocido pasa tal cual", () => {
    const propio = new ErrorDeApp("Algo en español.", 400);
    expect(traducirErrorDeLaBase(propio)).toBe(propio);
    const otro = new Error("otra cosa");
    expect(traducirErrorDeLaBase(otro)).toBe(otro);
  });
});
