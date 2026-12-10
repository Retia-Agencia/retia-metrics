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

  // Falla si entra una columna con `secret`, `hash` o `token` en el nombre que no es secreta (por ejemplo una `fija` nueva con una
  // huella de dispositivo): nadie escribió por qué no lo es, y las vistas de lectura la publicarían.
  it("las columnas no secretas con nombre de secreto son una lista escrita, cada una con su razón", () => {
    const escritas: Record<string, string> = {
      "submissions.token": "Identifica el envío del formulario; no abre nada.",
      "mcp_llamadas.token_id": "Id del token que hizo la llamada, no el token.",
      "mcp_vistas_previas.token_id": "Id del token que preparó la acción, no el token.",
      "oauth_refrescos_rotados.token_id": "Id del token rotado, no el token.",
      "guiones_limpios.criterios_hash": "Huella de los criterios con que se limpió el guion, no una credencial.",
    };
    const halladas = columnas.filter((c) => c.clase !== "secreta" && /secret|hash|token/.test(c.nombre)).map((c) => `${c.tabla}.${c.nombre}`);
    expect(halladas.sort()).toEqual(Object.keys(escritas).sort());
  });
});
