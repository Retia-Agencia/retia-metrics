import { z } from "zod";
import { esquemaDiaDeCalendario } from "@/lib/rangos";
import { exigirLlamadaVisible } from "@/lib/deals/alcance";
import {
  estadoParaAccionDeal,
  estadoParaAccionLlamada,
  huellaDeAccionLlamada,
} from "@/lib/deals/estado-para-accion";
import { completarAgendada, esquemaCompletar, esquemaLinkDeReunion, instante } from "@/lib/deals/llamadas";
import { ErrorDeApp } from "@/lib/errors";
import { fechaHoraEnBogota, instanteDeBogota } from "@/lib/format";
import { ensayar } from "./ensayo";
import { unir } from "./resumen";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, llaveDelCampo } from "./tipos";
import { trabajaLeadsEnMcp } from "./capacidad";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  llamada_id: z.string().uuid("Llamada inválida."),
  dia: esquemaDiaDeCalendario,
  hora: z.string().regex(/^\d{2}:\d{2}$/, "La hora debe ser HH:MM."),
  link_calendly: esquemaLinkDeReunion.optional(),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  llamadaId: string;
  dia: string;
  hora: string;
  linkCalendly?: string;
}

async function ejecutar(
  db: Parameters<typeof completarAgendada>[0],
  actor: Parameters<typeof completarAgendada>[1],
  objetivo: Objetivo,
) {
  const llamada = await exigirLlamadaVisible(db, actor, objetivo.llamadaId);
  if (llamada.dealId !== objetivo.id) {
    throw new ErrorDeApp("No existe esa llamada en el deal.", 404);
  }
  const entrada = esquemaCompletar.parse({
    callId: objetivo.llamadaId,
    dia: objetivo.dia,
    hora: objetivo.hora,
    linkCalendly: objetivo.linkCalendly,
  });
  await completarAgendada(db, actor, {
    callId: entrada.callId,
    fechaAgenda: instante(entrada.dia, entrada.hora),
    linkCalendly: entrada.linkCalendly,
  }, { origen: "mcp" });
  return {
    deal: await estadoParaAccionDeal(db, objetivo.id),
    llamada: await estadoParaAccionLlamada(db, objetivo.id, objetivo.llamadaId),
  };
}

export const completarAgendadaMcp: AccionMcp<typeof argumentos> = {
  clave: "completar_agendada",
  titulo: "Completar cita agendada",
  cuandoUsarla: "Cuando una cita agendada sin closer necesita fecha, hora y, si existe, enlace de Calendly. No aplica a una de Fluxi: esos datos los pone Fluxi.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    llamada_id: "00000000-0000-4000-8000-000000000001",
    dia: "2026-12-02",
    hora: "10:00",
  },
  puede: trabajaLeadsEnMcp,
  objetivos: (entrada) => [{
    id: entrada.deal_id,
    llamadaId: entrada.llamada_id,
    dia: entrada.dia,
    hora: entrada.hora,
    linkCalendly: entrada.link_calendly,
  }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const [deal, llamada] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      estadoParaAccionLlamada(db, objetivo.id, objetivo.llamadaId),
    ]);
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
    const cuando = instanteDeBogota(objetivo.dia, objetivo.hora);
    return {
      antes: deal && llamada
        ? { etapa: deal.etapa, fechaAgenda: llamada.fechaAgenda?.toISOString() ?? null }
        : null,
      despues: prueba.ok
        ? {
            etapa: prueba.resultado.deal?.etapa ?? null,
            fechaAgenda: prueba.resultado.llamada?.fechaAgenda?.toISOString() ?? null,
          }
        : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          `completar la cita con fecha ${cuando ? fechaHoraEnBogota(cuando) : `${objetivo.dia} ${objetivo.hora}`} (hora de Bogotá)`,
          objetivo.linkCalendly && `link ${objetivo.linkCalendly}`,
        ], ", "),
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
