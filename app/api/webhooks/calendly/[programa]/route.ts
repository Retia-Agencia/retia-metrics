import { HEADER_FIRMA_CALENDLY, verificarFirmaCalendly } from "@/lib/calendly/evento-webhook";
import { procesarEventoDeCalendly, resolverProgramaDeCalendly } from "@/lib/calendly/recibir-evento";
import { db } from "@/lib/db";
import { recibirWebhook } from "@/lib/ingesta/recepcion";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * El webhook de Calendly de un programa (ticket 096, A5 decidida por Mani el 28-sep): el id de la URL es el del programa y
 * la firma usa la clave que guarda "Conectar webhook" en Integraciones. El camino es el molde de `recibirWebhook`.
 */
export async function POST(req: Request, { params }: { params: Promise<{ programa: string }> }) {
  const { programa } = await params;
  return recibirWebhook(req, {
    db,
    id: programa,
    resolverDueno: (id) => resolverProgramaDeCalendly(db, id),
    verificar: (cuerpo, headers, clave) => verificarFirmaCalendly(cuerpo, headers.get(HEADER_FIRMA_CALENDLY), clave),
    procesar: (cuerpo, programId) => procesarEventoDeCalendly(db, programId, cuerpo),
  });
}
