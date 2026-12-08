import { respuestaDeError } from "@/lib/auth/guards";
import { cierreDeVentas } from "@/lib/cierre-de-ventas/armar";
import { esquemaPedirCierreDeVentas, esquemaRespuestaCierreDeVentas } from "@/lib/cierre-de-ventas/contrato";
import { db } from "@/lib/db";
import { normalizando } from "@/lib/errors-zod";
import { hoyEnBogota } from "@/lib/format";
import { secretoDeMaquinaValido } from "@/lib/semaforo/secreto";

export const runtime = "nodejs";

/** El cierre de ventas de la mañana (ticket 509): Juanito lo pide a las 7:30 con el secreto del semáforo. Solo lectura. */
export async function POST(request: Request) {
  if (!secretoDeMaquinaValido(request, { header: "x-semaforo-secreto", variable: "SEMAFORO_SECRETO" })) {
    return new Response(null, { status: 401 });
  }
  try {
    const entrada = await normalizando(async () => {
      const cuerpo = await request.text();
      // Un cuerpo vacío es el pedido sin `hoy`; un JSON roto llega a zod como null y responde 400.
      const json: unknown = cuerpo.trim() === "" ? {} : (() => { try { return JSON.parse(cuerpo); } catch { return null; } })();
      return esquemaPedirCierreDeVentas.parse(json);
    });
    const respuesta = await cierreDeVentas(db, { hoy: entrada.hoy ?? hoyEnBogota(), ahora: new Date() });
    return Response.json(esquemaRespuestaCierreDeVentas.parse(respuesta));
  } catch (error) {
    return respuestaDeError(error);
  }
}
export const maxDuration = 60;
