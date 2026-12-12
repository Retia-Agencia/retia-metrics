import { respuestaDeError } from "@/lib/auth/guards";
import { agendasNuevas } from "@/lib/agendas-nuevas/armar";
import { esquemaPedirAgendasNuevas, esquemaRespuestaAgendasNuevas } from "@/lib/agendas-nuevas/contrato";
import { db } from "@/lib/db";
import { normalizando } from "@/lib/errors-zod";
import { secretoDeSemaforoValido } from "@/lib/auth/secretos";

export const runtime = "nodejs";

/** El aviso de agenda nueva (ticket 553): Juanito lo consulta cada minuto con el secreto del semáforo. Solo lectura. */
export async function POST(request: Request) {
  if (!secretoDeSemaforoValido(request)) return new Response(null, { status: 401 });
  try {
    const pedido = await normalizando(async () => {
      const cuerpo = await request.text();
      // Un cuerpo vacío es `{}`; un JSON roto llega a zod como null y responde 400.
      const json: unknown = cuerpo.trim() === "" ? {} : (() => { try { return JSON.parse(cuerpo); } catch { return null; } })();
      return esquemaPedirAgendasNuevas.parse(json);
    });
    const respuesta = await agendasNuevas(db, { origen: new URL(request.url).origin, closerId: pedido.closerId });
    return Response.json(esquemaRespuestaAgendasNuevas.parse(respuesta));
  } catch (error) {
    return respuestaDeError(error);
  }
}
export const maxDuration = 60;
