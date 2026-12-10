import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TABLAS_CLASIFICADAS } from "@/lib/crm/columnas";
import { ACCIONES } from "@/lib/mcp/acciones";

const columnas = TABLAS_CLASIFICADAS.flatMap((tabla) => tabla.columnas.map((columna) => ({ ...columna, tabla: tabla.nombre })));

describe("registro de columnas (lib/crm/columnas.ts)", () => {
  // Falla si una columna dice que la cambia una acción que se renombró o se borró, o un ticket que ya se cerró: quien lea el registro
  // (editar_registro, las vistas de lectura) mandaría a la IA a una acción que no existe.
  it("cada columna con acción nombra una acción que existe o un ticket abierto", () => {
    const acciones = new Set(ACCIONES.map((accion) => accion.clave));
    const tickets = new Set(readdirSync("docs/tasks").map((archivo) => Number(archivo.split("-")[0])));
    for (const columna of columnas.filter((c) => c.clase === "accion")) {
      const nombre = `${columna.tabla}.${columna.nombre}`;
      expect(columna.acciones !== undefined || columna.ticket !== undefined, nombre).toBe(true);
      for (const accion of columna.acciones ?? []) expect(acciones.has(accion), `${nombre}: ${accion}`).toBe(true);
      if (columna.ticket !== undefined) expect(tickets.has(columna.ticket), `${nombre}: ticket ${columna.ticket}`).toBe(true);
    }
  });

  // Falla si una columna con secreto sale de la clase secreta (o entra una nueva): `mcp_tokens.hash` pasaría a leerse en las vistas.
  it("las secretas son exactamente las siete del ticket", () => {
    expect(columnas.filter((c) => c.clase === "secreta").map((c) => `${c.tabla}.${c.nombre}`).sort()).toEqual([
      "integraciones.secretos",
      "mcp_tokens.hash",
      "mcp_tokens.refresh_hash",
      "oauth_codigos.code_challenge",
      "oauth_codigos.hash",
      "oauth_refrescos_rotados.hash",
      "sources.secreto_webhook",
    ]);
  });
});
