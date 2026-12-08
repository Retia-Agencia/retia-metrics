import { z } from "zod";
import { estadoParaAccionDeal, huellaDeAccionDeal } from "@/lib/deals/estado-para-accion";
import { reclamarDeal } from "@/lib/deals/reclamar";
import { ensayar } from "./ensayo";
import { sinCreados } from "./creados";
import type { AccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
}).strict();

async function ejecutar(
  db: Parameters<typeof reclamarDeal>[0],
  actor: Parameters<typeof reclamarDeal>[1],
  dealId: string,
) {
  await reclamarDeal(db, actor, { dealId }, { origen: "mcp" });
  return estadoParaAccionDeal(db, dealId);
}

export const reclamarDealMcp: AccionMcp<typeof argumentos> = {
  clave: "reclamar_deal",
  titulo: "Reclamar deal",
  cuandoUsarla: "Cuando un deal no tiene responsable y la persona lo va a trabajar.",
  argumentos,
  ejemplo: { deal_id: "00000000-0000-4000-8000-000000000000" },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (entrada) => [{ id: entrada.deal_id }],
  async revisar(db, actor, objetivo) {
    const antes = await estadoParaAccionDeal(db, objetivo.id);
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo.id));
    return {
      antes: antes ? { etapa: antes.etapa, pendiente: antes.pendiente, ownerUserId: antes.ownerUserId } : null,
      despues: prueba.ok && prueba.resultado
        ? { etapa: prueba.resultado.etapa, pendiente: prueba.resultado.pendiente, ownerUserId: prueba.resultado.ownerUserId }
        : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: { aviso: "Si lo reclamaste por error, pide a gerencia que lo reasigne." },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDeal(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo.id),
  creados: sinCreados,
  seDeshace: false,
  efectoExterno: false,
};
