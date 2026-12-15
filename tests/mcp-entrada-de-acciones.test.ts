import { describe, expect, it } from "vitest";
import { analizarEntrada } from "@/lib/mcp/entrada-invalida";
import { editarValorLineaMcp } from "@/lib/mcp/acciones/lineas";
import { registrarAbonoMcp } from "@/lib/mcp/acciones/registrar-abono";

const ID = "00000000-0000-4000-8000-000000000000";

describe("entrada de las acciones del MCP", () => {
  // Falla si un monto que la columna no guarda (numeric) llega al INSERT: salía como «Error interno.» en vez de pedir otro valor.
  it("un monto más grande que su columna se rechaza al validar, con el tope en USD", () => {
    const linea = editarValorLineaMcp.argumentos.safeParse({ deal_id: ID, linea_id: ID, valor_vendido_usd: 99_999_999_999 });
    expect(linea.success).toBe(false);
    expect(linea.error?.issues[0].message).toContain("USD");
    expect(editarValorLineaMcp.argumentos.safeParse({ deal_id: ID, linea_id: ID, valor_vendido_usd: 99_999_999.99 }).success).toBe(true);

    const abono = registrarAbonoMcp.argumentos.safeParse({ ...registrarAbonoMcp.ejemplo, monto: "99999999999.00" });
    expect(abono.success).toBe(false);
    expect(registrarAbonoMcp.argumentos.safeParse({ ...registrarAbonoMcp.ejemplo, monto: "9999999999.99" }).success).toBe(true);
  });

  // Falla si, con varios campos mal, el error vuelve a nombrar solo el primero y deja «Hay N problemas más» sin decir cuáles.
  it("con varios campos faltantes el error los nombra todos", () => {
    const analisis = analizarEntrada(registrarAbonoMcp.argumentos, { deal_id: ID });
    if (analisis.success) throw new Error("debía fallar");
    for (const campo of ["fecha", "monto", "plataforma_id", "comprobante_url"]) expect(analisis.mensaje).toContain(`«${campo}»`);
    expect(analisis.mensaje).not.toContain("problemas más");
  });
});
