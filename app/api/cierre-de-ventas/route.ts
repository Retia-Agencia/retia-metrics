import { respuestaDeError } from "@/lib/auth/guards";
import { cierreDeVentas } from "@/lib/cierre-de-ventas/armar";
import { esquemaPedirCierreDeVentas, esquemaRespuestaCierreDeVentas } from "@/lib/cierre-de-ventas/contrato";
import { db } from "@/lib/db";
import { pedidoDeMaquina } from "@/lib/errors-zod";
import { hoyEnBogota } from "@/lib/format";
import { secretoDeMaquinaValido } from "@/lib/auth/secretos";

export const runtime = "nodejs";

/** El cierre de ventas de la mañana (ticket 509): Juanito lo pide a las 7:30 con el secreto del semáforo. Solo lectura. */
export async function POST(request: Request) {
  if (!secretoDeMaquinaValido(request, { header: "x-semaforo-secreto", variable: "SEMAFORO_SECRETO" })) {
    return new Response(null, { status: 401 });
  }
  try {
    // Un cuerpo vacío es el pedido sin `hoy`.
    const entrada = await pedidoDeMaquina(request, esquemaPedirCierreDeVentas);
    const respuesta = await cierreDeVentas(db, { hoy: entrada.hoy ?? hoyEnBogota(), ahora: new Date() });
    return Response.json(esquemaRespuestaCierreDeVentas.parse(respuesta));
  } catch (error) {
    return respuestaDeError(error);
  }
}
export const maxDuration = 60;
