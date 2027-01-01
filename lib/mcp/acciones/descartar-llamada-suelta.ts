import { z } from "zod";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { descartarLlamadaSuelta } from "@/lib/calendly/colgar-llamada";
import { ensayar } from "./ensayo";
import { huellaDeSuelta, ubicarSuelta } from "./suelta-comun";
import { sinCreados } from "./creados";
import { agendaDeOrigen, llamadaYaPudoOcurrir } from "@/lib/deals/estado-de-llamada";
import { fechaHoraEnBogota } from "@/lib/format";
import { entreComillas, unir } from "./resumen";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE_NOMBRANDO_CADA_FILA, llaveDelObjetivo } from "./tipos";

const argumentos = z.object({
  llamada_id: z.string().uuid("Llamada inválida."),
  motivo: z.string().trim().max(500, "El motivo es muy largo.").optional(),
}).strict();

interface Entrada extends ObjetivoAccionMcp {
  id: string;
  motivo?: string;
}

function escribir(
  db: Parameters<typeof descartarLlamadaSuelta>[0],
  actor: Parameters<typeof descartarLlamadaSuelta>[1],
  objetivo: Entrada,
) {
  return descartarLlamadaSuelta(db, actor, { callId: objetivo.id, motivo: objetivo.motivo }, { origen: "mcp" });
}

export const descartarLlamadaSueltaMcp: AccionMcp<typeof argumentos> = {
  clave: "descartar_llamada_suelta",
  titulo: "Descartar llamada suelta",
  cuandoUsarla: "Cuando una cita de Calendly o de Fluxi sin deal no corresponde a nadie (prueba, duplicada o cita que no va a ocurrir). Queda anulada con su motivo y no cuenta en ninguna métrica.",
  argumentos,
  ejemplo: { llamada_id: "00000000-0000-4000-8000-000000000000", motivo: "Cita de prueba" },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivoAusente: "No existe esa llamada suelta.",
  objetivos: (entrada) => [{ id: entrada.llamada_id, motivo: entrada.motivo }],
  ubicar: (db, objetivo) => ubicarSuelta(db, objetivo.id),
  async revisar(db, actor, objetivo) {
    const antes = await ubicarSuelta(db, objetivo.id);
    const prueba = await ensayar(db, (tx) => escribir(tx, actor, objetivo as Entrada));
    const fechaAgenda = typeof antes?.antes?.fecha_agenda === "string" ? new Date(antes.antes.fecha_agenda) : null;
    const citaFutura = fechaAgenda && !llamadaYaPudoOcurrir(fechaAgenda, new Date()) ? fechaAgenda : null;
    return {
      antes: antes?.antes ?? null,
      despues: prueba.ok ? { anulada: true, motivo: (objetivo as Entrada).motivo ?? null } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: `descartar la llamada suelta${(objetivo as Entrada).motivo ? `, motivo ${entreComillas((objetivo as Entrada).motivo as string)}` : ""} (queda anulada, no se borra)`,
        aviso: unir([
          "Una llamada suelta descartada no se recupera.",
          citaFutura && `La cita del ${fechaHoraEnBogota(citaFutura)} no se cancela en ${agendaDeOrigen(antes?.origen)}: seguirá viva allá y el lead puede presentarse. Cancélala en ${agendaDeOrigen(antes?.origen)} si no va a ocurrir.`,
        ], " "),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeSuelta(db, objetivo.id, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => escribir(db, actor, objetivo as Entrada),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("la llamada"),
  lote: EN_LOTE_NOMBRANDO_CADA_FILA,
  efectoExterno: false,
};
