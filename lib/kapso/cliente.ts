import type { z } from "zod";
import { ErrorDeApp } from "@/lib/errors";

const BASE = "https://api.kapso.ai/platform/v1";
/** La revisión de salud le pregunta a Meta en vivo y puede tardar unos 15 segundos. */
const TIEMPO_LIMITE_MS = 20_000;

const MENSAJE_POR_ESTADO: Record<number, string> = {
  401: "Kapso rechazó la llave de la API.",
  403: "Esa llave de Kapso no tiene permiso para ver el número.",
  404: "Ese número no existe en este Kapso.",
  429: "Kapso recibió demasiadas consultas. Espera un minuto.",
};

/**
 * Una lectura de Kapso. Todo fallo sale con palabras nuestras: el error de `fetch` puede traer la llave (un
 * encabezado inválido la cita) y el texto de Kapso puede traer el de Meta sin filtrar.
 */
export async function leerDeKapso<T>(
  llaveApi: string, ruta: string, esquema: z.ZodType<T>, f: typeof globalThis.fetch,
): Promise<T> {
  let respuesta: Response;
  let cuerpo: unknown;
  try {
    respuesta = await f(`${BASE}${ruta}`, {
      headers: { "X-API-Key": llaveApi },
      cache: "no-store",
      // Al seguir una redirección, `fetch` reenvía este encabezado a cualquier dominio.
      redirect: "error",
      signal: AbortSignal.timeout(TIEMPO_LIMITE_MS),
    });
    cuerpo = respuesta.ok ? await respuesta.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) return null;
      throw error;
    }) : null;
  } catch {
    throw new ErrorDeApp("Kapso no respondió. Inténtalo en unos minutos.", 422);
  }
  if (!respuesta.ok) {
    throw new ErrorDeApp(MENSAJE_POR_ESTADO[respuesta.status] ?? "Kapso tuvo un problema. Inténtalo en unos minutos.", 422);
  }
  const leido = esquema.safeParse(cuerpo);
  if (!leido.success) throw new ErrorDeApp("Kapso devolvió una respuesta que no reconocemos.", 422);
  return leido.data;
}
