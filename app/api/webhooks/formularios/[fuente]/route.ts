import { db } from "@/lib/db";
import { resolverFuenteDeFormulario } from "@/lib/ingesta/fuente-de-webhook";
import { procesarSobre } from "@/lib/ingesta/procesar-sobre";
import { PROVEEDORES } from "@/lib/ingesta/proveedores";
import { firmaDe, recibirWebhook } from "@/lib/ingesta/recepcion";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * El webhook estandar de formularios (ticket 106, ADR 0055). El camino (id, firma HMAC-SHA256 sobre el cuerpo crudo
 * con el secreto de la fuente, caja negra, entrega) es el molde de `lib/ingesta/recepcion.ts`; aqui solo cambia de
 * donde sale la fuente y que se hace con el cuerpo: `procesarSobre`, compartido con el reproceso (ticket 110).
 */
export async function POST(req: Request, { params }: { params: Promise<{ fuente: string }> }) {
  const { fuente } = await params;
  return recibirWebhook(req, {
    db,
    id: fuente,
    alIdInvalido: (id) => console.warn(`[webhook] id de fuente con forma invalida: ${id}`),
    resolverDueno: (id) => resolverFuenteDeFormulario(db, id),
    verificar: (cuerpo, headers, secreto, fuenteResuelta) => {
      const proveedor = PROVEEDORES[fuenteResuelta.proveedor];
      const header = headers.get(proveedor.headerFirma);
      return firmaDe(proveedor.verificarFirma(cuerpo, header, secreto), header);
    },
    procesar: (cuerpo, fuenteResuelta) => procesarSobre(db, fuenteResuelta, cuerpo),
  });
}
