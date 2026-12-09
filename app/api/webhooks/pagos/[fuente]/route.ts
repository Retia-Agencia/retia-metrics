import { db } from "@/lib/db";
import { integracionHotmartPorId } from "@/lib/integraciones";
import { firmaDe, recibirWebhook } from "@/lib/ingesta/recepcion";
import { PROVEEDORES_DE_PAGO } from "@/lib/pagos/proveedores";
import { procesarCompra, type IntegracionDePago } from "@/lib/pagos/procesar";

export const runtime = "nodejs";
export const maxDuration = 60;

/** El webhook de pagos de Hotmart: el id de la URL es el de la integracion y el secreto su hottok. El camino es el molde de `recibirWebhook`. */
export async function POST(req: Request, { params }: { params: Promise<{ fuente: string }> }) {
  const { fuente } = await params;
  const proveedor = PROVEEDORES_DE_PAGO.hotmart;
  return recibirWebhook<IntegracionDePago>(req, {
    db,
    id: fuente,
    resolverDueno: async (id) => {
      const integracion = await integracionHotmartPorId(db, id);
      if (!integracion) return { encontrado: false };
      return {
        encontrado: true,
        programId: integracion.programId,
        sourceId: null,
        dueno: { canal: "pago", programId: integracion.programId },
        secreto: integracion.hottok,
        contexto: integracion,
      };
    },
    verificar: (cuerpo, headers, secreto) => {
      const header = headers.get(proveedor.headerSecreto);
      return firmaDe(proveedor.verificar(cuerpo, header, secreto), header);
    },
    procesar: async (cuerpo, integracion, sobreId) => {
      await procesarCompra(db, integracion, cuerpo, sobreId);
      return { motivo: "procesado", error: null, leadId: null };
    },
  });
}
