import { z } from "zod";
import { exigirLlamadaVisible } from "@/lib/deals/alcance";
import {
  estadoParaAccionDeal,
  estadoParaAccionLlamada,
  huellaDeAccionLlamada,
  nombresDeCatalogosParaAccion,
} from "@/lib/deals/estado-para-accion";
import { corregirResultado, RESULTADOS_CORREGIBLES } from "@/lib/deals/llamadas";
import { MENSAJES } from "@/lib/deals/requisitos";
import { ErrorDeApp } from "@/lib/errors";
import { ensayar } from "./ensayo";
import { cambioDeResultado, entreComillas, laLlamada, unir } from "./resumen";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, llaveDelCampo } from "./tipos";
import { trabajaLeadsEnMcp } from "./capacidad";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  llamada_id: z.string().uuid("Llamada inválida."),
  resultado: z.enum(RESULTADOS_CORREGIBLES),
  motivo: z.string().trim().min(3).max(500),
  motivo_reagenda_id: z.string().uuid().optional()
    .describe("Obligatorio al cambiar un show a no_show o cancelada con el deal en Atendido: el motivo de la reagenda. Sus ids salen de opciones_de_filtros (con de: tablero, que trae los ids de motivos)."),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  llamadaId: string;
  resultado: typeof RESULTADOS_CORREGIBLES[number];
  motivo: string;
  motivoReagendaId?: string;
}

async function ejecutar(
  db: Parameters<typeof corregirResultado>[0],
  actor: Parameters<typeof corregirResultado>[1],
  objetivo: Objetivo,
) {
  const llamada = await exigirLlamadaVisible(db, actor, objetivo.llamadaId);
  if (llamada.dealId !== objetivo.id) {
    throw new ErrorDeApp("No existe esa llamada en el deal.", 404);
  }
  return corregirResultado(db, actor, {
    callId: objetivo.llamadaId,
    resultado: objetivo.resultado,
    motivo: objetivo.motivo,
    motivoReagendaId: objetivo.motivoReagendaId,
  }, { origen: "mcp" });
}

export const corregirResultadoMcp: AccionMcp<typeof argumentos> = {
  clave: "corregir_resultado",
  titulo: "Corregir resultado",
  cuandoUsarla: "Cuando el resultado registrado de una llamada es incorrecto, en cualquier etapa del deal. Una cita de Fluxi no se corrige a cancelada: se cancela en Fluxi.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    llamada_id: "00000000-0000-4000-8000-000000000001",
    resultado: "no_show",
    motivo: "Se registró por error",
  },
  puede: trabajaLeadsEnMcp,
  objetivos: (entrada) => [{
    id: entrada.deal_id,
    llamadaId: entrada.llamada_id,
    resultado: entrada.resultado,
    motivo: entrada.motivo,
    motivoReagendaId: entrada.motivo_reagenda_id,
  }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const [deal, llamada, nombres] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      estadoParaAccionLlamada(db, objetivo.id, objetivo.llamadaId),
      nombresDeCatalogosParaAccion(db, objetivo.id, { motivos: [objetivo.motivoReagendaId] }),
    ]);
    const prueba = await ensayar(db, async (tx) => ({
      resultado: await ejecutar(tx, actor, objetivo),
      llamada: await estadoParaAccionLlamada(tx, objetivo.id, objetivo.llamadaId),
    }));
    return {
      antes: deal && llamada
        ? { etapa: deal.etapa, pendiente: deal.pendiente, resultado: llamada.resultado }
        : null,
      despues: prueba.ok
        ? { etapa: prueba.resultado.resultado.etapa, resultado: prueba.resultado.llamada?.resultado }
        : null,
      sePuedeAplicar: prueba.ok,
      // El requisito de la pantalla pide el motivo con un menú; aquí se pide su id y se dice de dónde sale.
      razon: prueba.ok ? null : prueba.razon === MENSAJES.motivo ? `${MENSAJES.motivo} Manda motivo_reagenda_id con el id del motivo de la reagenda; los ids salen de opciones_de_filtros (con de: tablero, que trae los ids de motivos) o de capacidades.` : prueba.razon,
      detalle: {
        resumen: unir([
          `corregir el resultado de ${laLlamada(llamada?.fechaAgenda)}`,
          cambioDeResultado(llamada?.resultado, objetivo.resultado),
          `motivo: ${entreComillas(objetivo.motivo)}`,
          objetivo.motivoReagendaId && nombres.motivos.get(objetivo.motivoReagendaId) && `motivo de la reagenda: ${nombres.motivos.get(objetivo.motivoReagendaId)}`,
        ]),
        aviso: "No se deshace en un paso; si quedó mal, vuelve a corregir el resultado.",
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionLlamada(
    db,
    objetivo.id,
    (objetivo as Objetivo).llamadaId,
    opciones,
  ),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as Objetivo),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelCampo("la llamada", "llamadaId"),
  lote: EN_LOTE,
  efectoExterno: false,
};
