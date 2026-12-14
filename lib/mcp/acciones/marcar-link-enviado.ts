import { z } from "zod";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { exigirDealVisible } from "@/lib/deals/alcance";
import {
  camposDeCobroDeDeal,
  estadoParaAccionDeal,
  huellaDeAccionDealConCamposDeCobro,
} from "@/lib/deals/estado-para-accion";
import { marcarLinkEnviado } from "@/lib/deals/handoff";
import { fechaHoraEnBogota } from "@/lib/format";
import { ensayar } from "./ensayo";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, LLAVE_DEL_DEAL } from "./tipos";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
}).strict();

async function ejecutar(
  db: Parameters<typeof marcarLinkEnviado>[0],
  actor: Parameters<typeof marcarLinkEnviado>[1],
  objetivo: ObjetivoAccionMcp,
) {
  await exigirDealVisible(db, actor, objetivo.id);
  await marcarLinkEnviado(db, actor, objetivo.id, { origen: "mcp" });
  return camposDeCobroDeDeal(db, objetivo.id);
}

export const marcarLinkEnviadoMcp: AccionMcp<typeof argumentos> = {
  clave: "marcar_link_enviado",
  titulo: "Marcar link de pago enviado",
  cuandoUsarla: "Cuando se le envió a la persona el enlace de pago y todavía no tiene cita agendada. Repetirla reinicia el reloj de la alerta de seguimiento.",
  argumentos,
  ejemplo: { deal_id: "00000000-0000-4000-8000-000000000000" },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (entrada) => [{ id: entrada.deal_id }],
  async revisar(db, actor, objetivo) {
    const [deal, campos] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      camposDeCobroDeDeal(db, objetivo.id),
    ]);
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
    return {
      antes: deal ? { etapa: deal.etapa, pendiente: deal.pendiente, link_enviado_en: campos?.handoffEn?.toISOString() ?? null } : null,
      despues: prueba.ok ? { link_enviado_en: prueba.resultado?.handoffEn?.toISOString() ?? null } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: { resumen: `marcar el link de pago como enviado (${campos?.handoffEn ? `ya estaba marcado el ${fechaHoraEnBogota(campos.handoffEn)}: se reinicia el reloj` : "primera vez"})` },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDealConCamposDeCobro(db, objetivo.id, opciones),
  aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: LLAVE_DEL_DEAL,
  lote: EN_LOTE,
  efectoExterno: false,
};
