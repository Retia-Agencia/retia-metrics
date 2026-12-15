import { z } from "zod";
import { estadoParaAccionDeal, huellaDeAccionDeal } from "@/lib/deals/estado-para-accion";
import { nombresDeUsuariosYCohortes } from "@/lib/queries/resolver-filtros";
import { reclamarDeal } from "@/lib/deals/reclamar";
import { ensayar } from "./ensayo";
import { sinCreados } from "./creados";
import type { AccionMcp } from "./tipos";
import { EN_LOTE, LLAVE_DEL_DEAL } from "./tipos";
import { trabajaLeadsEnMcp } from "./capacidad";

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
  puede: trabajaLeadsEnMcp,
  objetivos: (entrada) => [{ id: entrada.deal_id }],
  async revisar(db, actor, objetivo) {
    const antes = await estadoParaAccionDeal(db, objetivo.id);
    const { usuarios } = await nombresDeUsuariosYCohortes(db, [actor.userId, antes?.ownerUserId].filter((id): id is string => id != null), []);
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo.id));
    const dueno = (id: string | null) => id == null ? null : { id, nombre: usuarios.get(id) ?? "Sin nombre" };
    return {
      antes: antes ? { etapa: antes.etapa, pendiente: antes.pendiente, dueno: dueno(antes.ownerUserId) } : null,
      despues: prueba.ok && prueba.resultado
        ? { etapa: prueba.resultado.etapa, pendiente: prueba.resultado.pendiente, dueno: dueno(prueba.resultado.ownerUserId) }
        : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: `reclamar el deal, dueño: ${(antes?.ownerUserId && usuarios.get(antes.ownerUserId)) || "sin dueño"} → ${usuarios.get(actor.userId) ?? "quien lo reclama"}`,
        aviso: "Si lo reclamaste por error, pide a gerencia que lo reasigne.",
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDeal(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo.id),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: LLAVE_DEL_DEAL,
  lote: EN_LOTE,
  efectoExterno: false,
};
