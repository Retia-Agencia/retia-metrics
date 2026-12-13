import { z } from "zod";

/**
 * Los enlaces que una persona pega y la app guarda y luego pinta como `<a href>`. Puro: lo
 * importan los esquemas del servidor, el MCP y los componentes de cliente.
 */

function tieneEsquema(enlace: string, esquemas: readonly string[]): boolean {
  return URL.canParse(enlace) && esquemas.includes(new URL(enlace).protocol);
}

const tieneCredenciales = (url: URL) => url.username !== "" || url.password !== "";

/**
 * Un enlace que entra: URL válida y solo https (ADR 0017). `javascript:`, `data:` y `file:` se pintarían como enlace.
 * Postgres rechaza `\u0000` en un texto, y un usuario o clave en la URL queda guardado y visible (`https://grain.com@otro.com`).
 */
export const esquemaUrlHttps = (mensajeSiNoEsUrl = "Debe ser una URL válida.", mensajeSiFalta?: string) =>
  z.string({ error: mensajeSiFalta })
    .trim()
    .max(2000, "La URL tiene más de 2000 caracteres.")
    .refine((enlace) => !/[\u0000-\u001f\u007f]/.test(enlace), "La URL tiene caracteres invisibles. Cópiala de nuevo.")
    .url(mensajeSiNoEsUrl)
    .refine((enlace) => tieneEsquema(enlace, ["https:"]), "La URL debe empezar por https://.")
    .refine((enlace) => !URL.canParse(enlace) || !tieneCredenciales(new URL(enlace)), "La URL no puede llevar usuario ni contraseña.");

/** El `href` de un enlace ya guardado, o `undefined` si su esquema no es web: el `<a>` queda sin destino. */
export function hrefSeguro(enlace: string | null | undefined): string | undefined {
  const limpio = enlace?.trim();
  // http sigue abriendo: no ejecuta nada y puede haber guardados antes de exigir https.
  return limpio && tieneEsquema(limpio, ["https:", "http:"]) ? limpio : undefined;
}
