import { respuestaDeError } from "@/lib/auth/guards";
import { cronAutorizado } from "@/lib/auth/secretos";

/**
 * El molde de toda ruta de cron: sin `Authorization: Bearer ${CRON_SECRET}` valido responde 401 y la tarea no corre;
 * con el, responde su resultado como JSON y cualquier error pasa por `respuestaDeError`. La tarea no vuelve a
 * escribir la autenticacion ni el manejo de errores. Cada `route.ts` conserva sus `runtime` y `maxDuration`
 * literales: Next los lee estaticamente y no los ve a traves de esta funcion.
 */
export function rutaDeCron(tarea: () => Promise<unknown>): (request: Request) => Promise<Response> {
  return async (request) => {
    if (!cronAutorizado(request)) return Response.json({ error: "No autorizado." }, { status: 401 });
    try {
      return Response.json(await tarea());
    } catch (error) {
      return respuestaDeError(error);
    }
  };
}
