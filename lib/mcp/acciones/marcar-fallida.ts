import { z } from "zod";
import { exigirLlamadaVisible } from "@/lib/deals/alcance";
import {
  estadoParaAccionDeal,
  estadoParaAccionLlamada,
  huellaDeAccionLlamada,
  nombresDeCatalogosParaAccion,
} from "@/lib/deals/estado-para-accion";
import {
  ejecutarCancelacionDeCita,
  marcarFallidaSinCalendly,
  RESULTADOS_FALLIDOS,
} from "@/lib/deals/llamadas";
import { ErrorDeApp } from "@/lib/errors";
import type { Db } from "@/lib/db/tipos";
import { ensayar } from "./ensayo";
import { nombreDeResultado, cambioDeResultado, laLlamada, unir } from "./resumen";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, llaveDelCampo } from "./tipos";
import { trabajaLeadsEnMcp } from "./capacidad";

const AVISO_CALENDLY = "También cancelará la cita en Calendly, y deshacer no la restaura.";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  llamada_id: z.string().uuid("Llamada inválida."),
  resultado: z.enum(RESULTADOS_FALLIDOS),
  motivo_id: z.string().uuid().optional(),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  llamadaId: string;
  resultado: typeof RESULTADOS_FALLIDOS[number];
  motivoId?: string;
}

async function escribir(
  db: Parameters<typeof marcarFallidaSinCalendly>[0],
  actor: Parameters<typeof marcarFallidaSinCalendly>[1],
  objetivo: Objetivo,
) {
  const llamada = await exigirLlamadaVisible(db, actor, objetivo.llamadaId);
  if (llamada.dealId !== objetivo.id) {
    throw new ErrorDeApp("No existe esa llamada en el deal.", 404);
  }
  const actual = await estadoParaAccionLlamada(db, objetivo.id, objetivo.llamadaId);
  if (actual?.resultado === objetivo.resultado) {
    throw new ErrorDeApp(`La llamada ya está como ${nombreDeResultado(objetivo.resultado)}: no cambia nada.`, 409);
  }
  return marcarFallidaSinCalendly(db, actor, {
    callId: objetivo.llamadaId,
    resultado: objetivo.resultado,
    motivoId: objetivo.motivoId,
  }, { origen: "mcp" });
}

export const marcarFallidaMcp: AccionMcp<typeof argumentos> = {
  clave: "marcar_fallida",
  titulo: "Marcar llamada fallida",
  cuandoUsarla: "Cuando una llamada terminó en no show o fue cancelada, también si el deal ya avanzó o se cerró: ahí solo se guarda el resultado. Una cita de Fluxi solo se marca como no show: se cancela en Fluxi.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    llamada_id: "00000000-0000-4000-8000-000000000001",
    resultado: "no_show",
  },
  puede: trabajaLeadsEnMcp,
  objetivos: (entrada) => [{
    id: entrada.deal_id,
    llamadaId: entrada.llamada_id,
    resultado: entrada.resultado,
    motivoId: entrada.motivo_id,
  }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const [deal, llamada, nombres] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      estadoParaAccionLlamada(db, objetivo.id, objetivo.llamadaId),
      nombresDeCatalogosParaAccion(db, objetivo.id, { motivos: [objetivo.motivoId] }),
    ]);
    const prueba = await ensayar(db, async (tx) => ({
      resultado: await escribir(tx, actor, objetivo),
      llamada: await estadoParaAccionLlamada(tx, objetivo.id, objetivo.llamadaId),
      deal: await estadoParaAccionDeal(tx, objetivo.id),
    }));
    const tocaCalendly = prueba.ok && prueba.resultado.resultado.cancelacion != null;
    return {
      antes: deal && llamada
        ? { etapa: deal.etapa, pendiente: deal.pendiente, resultado: llamada.resultado }
        : null,
      despues: prueba.ok ? {
        etapa: prueba.resultado.resultado.etapa,
        pendiente: prueba.resultado.deal?.pendiente ?? null,
        resultado: prueba.resultado.llamada?.resultado,
      } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          `marcar ${laLlamada(llamada?.fechaAgenda)} como ${nombreDeResultado(objetivo.resultado)}`,
          cambioDeResultado(llamada?.resultado, objetivo.resultado),
          prueba.ok && prueba.resultado.deal?.pendiente === "reagenda" && objetivo.motivoId && nombres.motivos.get(objetivo.motivoId) && `motivo: ${nombres.motivos.get(objetivo.motivoId)}`,
        ]),
        aviso: "No se deshace en un paso; si el resultado quedó mal, corrígelo con corregir resultado.",
      },
      efectoExterno: tocaCalendly,
      ...(tocaCalendly ? { aviso: AVISO_CALENDLY } : {}),
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionLlamada(
    db,
    objetivo.id,
    (objetivo as Objetivo).llamadaId,
    opciones,
  ),
  async aplicar(db, actor, base) {
    const resultado = await escribir(db, actor, base as Objetivo);
    return {
      diferido: (dbEfecto: Db) => ejecutarCancelacionDeCita(
        dbEfecto,
        resultado.cancelacion,
        { origen: "mcp" },
      )
        .then((pendiente) => ({ pendiente })),
    };
  },
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelCampo("la llamada", "llamadaId"),
  lote: EN_LOTE,
  efectoExterno: true,
  queHaceAfuera: "Si la llamada se cancela, cancela también la cita en Calendly después de guardar; deshacer no la restaura.",
};
