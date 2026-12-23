import { abonoTieneComprobante } from "@/lib/deals/abono-sin-comprobante";
import { z } from "zod";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { esquemaEnlaceComprobante } from "@/lib/abonos/enlace-comprobante";
import { pegarComprobante } from "@/lib/deals/abonos";
import { exigirAbonoVisible } from "@/lib/deals/alcance";
import {
  estadoParaAccionAbono,
  estadoParaAccionDeal,
  huellaDeAccionAbono,
} from "@/lib/deals/estado-para-accion";
import { ErrorDeApp } from "@/lib/errors";
import { ensayar } from "./ensayo";
import { delAbono, entreComillas, unir } from "./resumen";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, llaveDelCampo, llaveDeComprobante } from "./tipos";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  abono_id: z.string().uuid("Abono inválido."),
  comprobante_url: esquemaEnlaceComprobante(),
  motivo: z.string().max(500).optional(),
  confirmar_comprobante_repetido: z.boolean().optional(),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  abonoId: string;
  comprobanteUrl: string;
  motivo?: string;
  confirmarComprobanteRepetido?: boolean;
}

async function ejecutar(
  db: Parameters<typeof pegarComprobante>[0],
  actor: Parameters<typeof pegarComprobante>[1],
  objetivo: Objetivo,
) {
  const abono = await exigirAbonoVisible(db, actor, objetivo.abonoId);
  if (abono.dealId !== objetivo.id) throw new ErrorDeApp("No existe ese abono en el deal.", 404);
  const { repetidoDe } = await pegarComprobante(db, actor, {
    abonoId: objetivo.abonoId,
    comprobanteUrl: objetivo.comprobanteUrl,
    motivo: objetivo.motivo,
    confirmarComprobanteRepetido: objetivo.confirmarComprobanteRepetido,
  }, { origen: "mcp" });
  return { abono: await estadoParaAccionAbono(db, objetivo.id, objetivo.abonoId), repetidoDe };
}

const tieneComprobante = (abono: { comprobanteUrl: string | null; comprobanteArchivoId: string | null } | null) =>
  abono ? abonoTieneComprobante(abono) : null;

export const pegarComprobanteMcp: AccionMcp<typeof argumentos> = {
  clave: "pegar_comprobante",
  titulo: "Pegar enlace del comprobante",
  cuandoUsarla: "Cuando un abono ya registrado necesita el enlace de su comprobante (comprobante tardío). No cambia la caja ni la etapa del deal. Si el abono ya tenía comprobante, aunque su enlace haya vencido, motivo es obligatorio para reemplazarlo. confirmar_comprobante_repetido: true lo guarda aunque el mismo comprobante ya esté en otro deal del programa; la vista previa dice de quién es, y solo se usa cuando la persona lo confirma. El MCP no sube archivos: solo recibe el enlace. Un enlace temporal, como los copiados de WhatsApp o Kapso, se rechaza porque vence: la imagen se sube en la app.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    abono_id: "00000000-0000-4000-8000-000000000001",
    comprobante_url: "https://example.com/comprobante",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (entrada) => [{
    id: entrada.deal_id,
    abonoId: entrada.abono_id,
    comprobanteUrl: entrada.comprobante_url,
    motivo: entrada.motivo,
    confirmarComprobanteRepetido: entrada.confirmar_comprobante_repetido,
  }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const [deal, abono] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      estadoParaAccionAbono(db, objetivo.id, objetivo.abonoId),
    ]);
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
    return {
      antes: deal && abono ? { etapa: deal.etapa, tiene_comprobante: tieneComprobante(abono) } : null,
      despues: prueba.ok ? { etapa: deal?.etapa, tiene_comprobante: tieneComprobante(prueba.resultado.abono) } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          `${abono && tieneComprobante(abono) ? "reemplazar" : "pegar"} el comprobante ${delAbono(abono)} por ${objetivo.comprobanteUrl}`,
          objetivo.motivo && `motivo: ${entreComillas(objetivo.motivo)}`,
          prueba.ok && prueba.resultado.repetidoDe && `con el comprobante repetido confirmado: ya está en el deal de ${prueba.resultado.repetidoDe}`,
        ], ", "),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionAbono(db, objetivo.id, (objetivo as Objetivo).abonoId, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as Objetivo),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: (objetivo) => [...llaveDelCampo("el abono", "abonoId")(objetivo), ...(objetivo.confirmarComprobanteRepetido ? [] : [llaveDeComprobante(objetivo.comprobanteUrl as string)])],
  lote: EN_LOTE,
  efectoExterno: false,
};
