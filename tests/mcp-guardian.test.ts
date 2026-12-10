import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
import { HERRAMIENTAS } from "@/lib/mcp/herramientas";

const RAIZ = fileURLToPath(new URL("../", import.meta.url));

/**
 * Contrato de las herramientas del MCP hacia el cliente (otra máquina): permiso, entrada estricta y anotaciones seguras.
 * Que el MCP no haga SQL propio ni decida roles a mano lo vigila ESLint (`eslint.config.mjs`, regla de `lib/mcp/`).
 */
describe("contrato de seguridad del dominio MCP", () => {
  it("cada herramienta registrada declara permiso, entrada estricta y solo confirmar cambia datos", () => {
    for (const herramienta of HERRAMIENTAS) {
      expect(typeof herramienta.puede).toBe("function");
      expect(herramienta.soloLectura).toBe(herramienta.nombre !== "confirmar_cambio");
      expect(herramienta.titulo.trim()).not.toBe("");
      expect(herramienta.entrada.safeParse({ campo_ajeno: true }).success).toBe(false);
    }
  });

  it("el servidor publica las cuatro anotaciones seguras y valida el esquema de salida", () => {
    const fuente = fs.readFileSync(path.join(RAIZ, "lib", "mcp", "servidor.ts"), "utf8");
    expect(fuente).toContain("readOnlyHint: herramienta.soloLectura");
    expect(fuente).toContain("idempotentHint: herramienta.soloLectura");
    expect(fuente).toContain("openWorldHint: false");
    expect(fuente).toContain("destructiveHint: herramienta.destructiva ?? false");
    expect(fuente).toContain("outputSchema: esquemaPublicado(herramienta.salida)");
    expect(fuente).toContain("herramienta.salida.safeParse(estructurado)");
  });

  it("ningún archivo de lib/mcp lee la request de Next: ni rolDeVista, ni alcanceDeDeals, ni cookies ni headers (ADR 0119 punto 8)", () => {
    // Fuera de una request de Next esas funciones revientan; el rol y el alcance salen de contexto.rol (alcanceDeDealsDeRol).
    const prohibido = /\b(rolDeVista|alcanceDeDeals)\b|["']next\/headers["']/;
    const archivos: string[] = [];
    const recorrer = (dir: string) => {
      for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
        const ruta = path.join(dir, entrada.name);
        if (entrada.isDirectory()) recorrer(ruta);
        else if (/\.tsx?$/.test(entrada.name)) archivos.push(ruta);
      }
    };
    recorrer(path.join(RAIZ, "lib", "mcp"));
    const infractores = archivos.filter((archivo) => prohibido.test(fs.readFileSync(archivo, "utf8"))).map((a) => path.relative(RAIZ, a));
    expect(infractores).toEqual([]);
  });
});
