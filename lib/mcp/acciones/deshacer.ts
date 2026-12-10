import { z } from "zod";
import { entradaDeEventoDeshacible, eventosDeshacibles } from "@/lib/deshacer/deshacer";
import { estadoParaAccionDeal, huellaDeAccionDeal } from "@/lib/deals/estado-para-accion";
import { deshacerEventoComo } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { NOMBRE_DE_ETAPA, type EtapaDeal } from "@/lib/deals/etapas";
import { nombresDeUsuariosYCohortes } from "@/lib/queries/resolver-filtros";
import { sinCreados } from "./creados";
import { entreComillas, unir } from "./resumen";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";

export const argumentosDeshacerEvento = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  evento_id: z.string().uuid("Evento inválido."),
  motivo: z.string().trim().max(500).optional(),
}).strict();

const FORMA_DE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ObjetivoDeshacer extends ObjetivoAccionMcp {
  eventoId: string;
  motivo?: string;
}

async function eventoDelObjetivo(db: Parameters<typeof eventosDeshacibles>[0], actor: Parameters<typeof eventosDeshacibles>[1], objetivo: ObjetivoDeshacer) {
  return (await eventosDeshacibles(db, actor, objetivo.id)).find((evento) => evento.id === objetivo.eventoId) ?? null;
}

export const deshacerEventoMcp: AccionMcp<typeof argumentosDeshacerEvento> = {
  clave: "deshacer_evento",
  titulo: "Deshacer un evento",
  cuandoUsarla: "Cuando una persona quiere revertir un movimiento que la ficha permite deshacer.",
  argumentos: argumentosDeshacerEvento,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    evento_id: "00000000-0000-4000-8000-000000000001",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (argumentos) => [{ id: argumentos.deal_id, eventoId: argumentos.evento_id, motivo: argumentos.motivo }],
  async revisar(db, actor, objetivoBase) {
    const objetivo = objetivoBase as ObjetivoDeshacer;
    const estado = await estadoParaAccionDeal(db, objetivo.id);
    const evento = await eventoDelObjetivo(db, actor, objetivo);
    const razon = !evento ? "No existe ese evento en el deal." : !evento.puedeDeshacer ? "Este evento no se puede deshacer." : null;
    // Un valor que es un id de persona se dice con su nombre; cualquier otro id se omite (nunca se escribe un uuid).
    const idsDePersonas = (evento?.resumen ?? []).map((fila) => fila.quedaria).filter((valor): valor is string => valor != null && FORMA_DE_ID.test(valor));
    const personas = idsDePersonas.length ? (await nombresDeUsuariosYCohortes(db, idsDePersonas, [])).usuarios : new Map<string, string>();
    const quedaria = (campo: string, valor: string | null) => {
      if (valor == null) return "vacío";
      if (FORMA_DE_ID.test(valor)) return personas.get(valor) ?? null;
      return campo === "etapa" ? NOMBRE_DE_ETAPA[valor as EtapaDeal] ?? valor : valor;
    };
    return {
      antes: estado ? { etapa: estado.etapa, pendiente: estado.pendiente } : null,
      despues: evento ? { cambios: evento.resumen.map((fila) => ({ campo: fila.campo, valor: fila.quedaria })) } : null,
      sePuedeAplicar: razon == null,
      razon,
      detalle: {
        resumen: unir([
          "deshacer un evento del deal",
          evento?.esCreacion && "anular el registro que creó ese evento",
          evento && evento.resumen.length > 0 && `queda: ${evento.resumen.map((fila) => {
            const valor = quedaria(fila.campo, fila.quedaria);
            return valor === null ? `${fila.campo} cambia` : `${fila.campo}: ${valor}`;
          }).join(", ")}`,
          objetivo.motivo && `motivo: ${entreComillas(objetivo.motivo)}`,
        ]),
        ...(evento ? { cambios: evento.resumen, evento_id: evento.id } : {}),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDeal(db, objetivo.id, opciones),
  async aplicar(db, actor, objetivoBase, opciones) {
    const objetivo = objetivoBase as ObjetivoDeshacer;
    const evento = await eventoDelObjetivo(db, actor, objetivo);
    if (!evento || !evento.puedeDeshacer) throw new ErrorDeApp("Este evento no se puede deshacer.", 409);
    await deshacerEventoComo(db, actor, {
      dealId: objetivo.id,
      evento: entradaDeEventoDeshacible(evento),
      motivo: objetivo.motivo,
    }, opciones);
  },
  creados: sinCreados,
  seDeshace: false,
  efectoExterno: false,
};
