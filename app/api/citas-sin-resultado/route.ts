import { respuestaDeError } from "@/lib/auth/guards";
import { secretoDeSemaforoValido } from "@/lib/auth/secretos";
import { avisosDeCitasTerminadas } from "@/lib/citas-sin-resultado/armar";
import { esquemaPedirCitasSinResultado, esquemaRespuestaAvisosDeCitas } from "@/lib/citas-sin-resultado/contrato";
import { db } from "@/lib/db";
import { pedidoDeMaquina } from "@/lib/errors-zod";

export const runtime = "nodejs";

/** El aviso al closer cuando su cita termina (ticket 587): Juanito lo consulta cada pocos minutos con el secreto del semáforo. Solo lectura. */
export async function POST(request: Request) {
  if (!secretoDeSemaforoValido(request)) return new Response(null, { status: 401 });
  try {
    await pedidoDeMaquina(request, esquemaPedirCitasSinResultado);
    const respuesta = await avisosDeCitasTerminadas(db, { origen: new URL(request.url).origin });
    return Response.json(esquemaRespuestaAvisosDeCitas.parse(respuesta));
  } catch (error) {
    return respuestaDeError(error);
  }
}
export const maxDuration = 60;
