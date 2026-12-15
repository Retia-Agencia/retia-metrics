import { describe, expect, it } from "vitest";
import { avisoDelRango } from "@/lib/mcp/herramientas/periodo";

describe("avisoDelRango", () => {
  // Falla si un rango pasado devuelve 0 horas sin decir que Calendly no ofrece horas que ya pasaron.
  it("avisa del pasado y calla cuando el rango es futuro", () => {
    expect(avisoDelRango("2026-12-01", "2026-12-03", "2026-12-14")).toContain("ya pasó");
    expect(avisoDelRango("2026-12-14", "2026-12-20", "2026-12-14")).toContain("ya pasaron");
    expect(avisoDelRango("2026-12-15", "2026-12-20", "2026-12-14")).toBeNull();
  });
});
