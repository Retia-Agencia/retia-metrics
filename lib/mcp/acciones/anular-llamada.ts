import { z } from "zod";
import { exigirLlamadaVisible } from "@/lib/deals/alcance";
import { anularLlamadaComo } from "@/lib/deals/anular";
import {
  estadoParaAccionDeal,
  estadoParaAccionLlamada,
  huellaDeAccionLlamada,
} from "@/lib/deals/estado-para-accion";
import { ErrorDeApp } from "@/lib/errors";
import { esDeFluxi } from "@/lib/fluxi/cita";
import { estaAgendada } from "@/lib/deals/resultados-de-llamada";
import { ensayar } from "./ensayo";
import { entreComillas, laLlamada, unir } from "./resumen";
import { ETIQUETA_DE_RESULTADO } from "@/lib/deals/estado-de-llamada";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { EN_LOTE_NOMBRANDO_CADA_FILA, llaveDelCampo } from "./tipos";
import { diferirCancelacion, revisionDeReservas, ARGUMENTO_CANCELAR_EN_CALENDLY, QUE_HACE_AFUERA_AL_ANULAR } from "./reservas-al-anular";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  llamada_id: z.string().uuid("Llamada inválida."),
  motivo: z.string().trim().min(1).max(500),
  cancelar_en_calendly: ARGUMENTO_CANCELAR_EN_CALENDLY,
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  llamadaId: string;
  motivo: string;
  cancelarEnCalendly: boolean;
}

async function ejecutar(
  db: Parameters<typeof anularLlamadaComo>[0],
  actor: Parameters<typeof anularLlamadaComo>[1],
  objetivo: Objetivo,
) {
  const llamada = await exigirLlamadaVisible(db, actor, objetivo.llamadaId);
  if (llamada.dealId !== objetivo.id) {
    throw new ErrorDeApp("No existe esa llamada en el deal.", 404);
  }
  const reservas = await anularLlamadaComo(
    db,
    actor,
    { callId: objetivo.llamadaId, motivo: objetivo.motivo },
    { origen: "mcp" },
  );
  return { reservas, llamada: await estadoParaAccionLlamada(db, objetivo.id, objetivo.llamadaId) };
}

export const anularLlamadaMcp: AccionMcp<typeof argumentos> = {
  clave: "anular_llamada",
  titulo: "Anular llamada",
  cuandoUsarla: "Cuando una llamada o una cita de Calendly o de Fluxi con deal se registró por error y debe dejar de contar. Si la cita es futura, pregunta si se cancela también su reserva en Calendly (sí por defecto); una de Fluxi sigue viva allá y se cancela en Fluxi.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    llamada_id: "00000000-0000-4000-8000-000000000001",
    motivo: "Se registró por error",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (entrada) => [{
    id: entrada.deal_id,
    llamadaId: entrada.llamada_id,
    motivo: entrada.motivo,
    cancelarEnCalendly: entrada.cancelar_en_calendly,
  }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const [deal, llamada] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      estadoParaAccionLlamada(db, objetivo.id, objetivo.llamadaId),
    ]);
    const prueba = await ensayar(db, async (tx) => ({
      ...await ejecutar(tx, actor, objetivo),
      deal: await estadoParaAccionDeal(tx, objetivo.id),
    }));
    const calendly = revisionDeReservas(prueba.ok ? prueba.resultado.reservas : [], objetivo.cancelarEnCalendly);
    // Lo dice el efecto real del ensayo, no una copia de la regla de `reagendaSiQuedoSinCita`.
    const quedaEnReagenda = prueba.ok && deal?.pendiente !== "reagenda" && prueba.resultado.deal?.pendiente === "reagenda";
    return {
      antes: deal && llamada ? {
        etapa: deal.etapa,
        pendiente: deal.pendiente,
        resultado: llamada.resultado,
        anulado: llamada.anuladoEn != null,
      } : null,
      despues: prueba.ok ? {
        etapa: prueba.resultado.deal?.etapa,
        pendiente: prueba.resultado.deal?.pendiente,
        resultado: prueba.resultado.llamada?.resultado,
        anulado: prueba.resultado.llamada?.anuladoEn != null,
      } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          `anular ${laLlamada(llamada?.fechaAgenda)}${llamada ? ` (resultado actual: ${ETIQUETA_DE_RESULTADO[llamada.resultado]})` : ""}`,
          `motivo: ${entreComillas(objetivo.motivo)}`,
          calendly.resumen,
        ]),
        ...(prueba.ok ? { aviso: `${quedaEnReagenda ? "Era la única cita del deal: pasa a Re-agenda y aparece en «Re-agenda sin fecha» de la bandeja. " : ""}${llamada && esDeFluxi(llamada.origen) && estaAgendada(llamada.resultado) ? "La cita sigue viva en Fluxi: cancélala allá si no va. " : ""}Si fue un error, se puede deshacer: la llamada vuelve al deal.` } : {}),
      },
      ...calendly.fila,
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionLlamada(
    db,
    objetivo.id,
    (objetivo as Objetivo).llamadaId,
    opciones,
  ),
  async aplicar(db, actor, base) {
    const objetivo = base as Objetivo;
    const { reservas } = await ejecutar(db, actor, objetivo);
    return diferirCancelacion(reservas, objetivo.cancelarEnCalendly);
  },
  creados: sinCreados,
  eventoDeshacer: (nuevos) => nuevos.find((evento) => evento.tabla === "calls" && evento.anulacion != null),
  seDeshace: true,
  llaveDeRepetido: llaveDelCampo("la llamada", "llamadaId"),
  lote: EN_LOTE_NOMBRANDO_CADA_FILA,
  efectoExterno: true,
  queHaceAfuera: QUE_HACE_AFUERA_AL_ANULAR,
};
