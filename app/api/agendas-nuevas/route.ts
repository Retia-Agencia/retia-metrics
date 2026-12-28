import { respuestaDeError } from "@/lib/auth/guards";
import { agendasNuevas } from "@/lib/agendas-nuevas/armar";
import { esquemaPedirAgendasNuevas, esquemaRespuestaAgendasNuevas } from "@/lib/agendas-nuevas/contrato";
import { db } from "@/lib/db";
import { pedidoDeMaquina } from "@/lib/errors-zod";
import { secretoDeSemaforoValido } from "@/lib/auth/secretos";

export const runtime = "nodejs";

/** El aviso de agenda nueva (ticket 553): Juanito lo consulta cada minuto con el secreto del semáforo. Solo lectura. */
export async function POST(request: Request) {
  if (!secretoDeSemaforoValido(request)) return new Response(null, { status: 401 });
  try {
    const pedido = await pedidoDeMaquina(request, esquemaPedirAgendasNuevas);
    const respuesta = await agendasNuevas(db, { origen: new URL(request.url).origin, closerId: pedido.closerId });
    return Response.json(esquemaRespuestaAgendasNuevas.parse(respuesta));
  } catch (error) {
    return respuestaDeError(error);
  }
}
export const maxDuration = 60;
