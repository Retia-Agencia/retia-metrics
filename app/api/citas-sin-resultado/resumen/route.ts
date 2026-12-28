import { respuestaDeError } from "@/lib/auth/guards";
import { secretoDeSemaforoValido } from "@/lib/auth/secretos";
import { resumenDeCitasSinResultado } from "@/lib/citas-sin-resultado/armar";
import { esquemaPedirCitasSinResultado, esquemaRespuestaResumenDeCitas } from "@/lib/citas-sin-resultado/contrato";
import { db } from "@/lib/db";
import { pedidoDeMaquina } from "@/lib/errors-zod";

export const runtime = "nodejs";

/** El resumen diario de citas sin resultado para gerencia (ticket 587): Juanito lo pide con el secreto del semáforo. Solo lectura. */
export async function POST(request: Request) {
  if (!secretoDeSemaforoValido(request)) return new Response(null, { status: 401 });
  try {
    await pedidoDeMaquina(request, esquemaPedirCitasSinResultado);
    const respuesta = await resumenDeCitasSinResultado(db, { origen: new URL(request.url).origin });
    return Response.json(esquemaRespuestaResumenDeCitas.parse(respuesta));
  } catch (error) {
    return respuestaDeError(error);
  }
}
export const maxDuration = 60;
