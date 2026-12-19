import { z } from "zod";
import { anularDealComo } from "@/lib/deals/anular";
import { estadoParaAccionDeal, huellaDeAccionDeal } from "@/lib/deals/estado-para-accion";
import { ensayar } from "./ensayo";
import { entreComillas, unir } from "./resumen";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { EN_LOTE_NOMBRANDO_CADA_FILA, LLAVE_DEL_DEAL } from "./tipos";
import { diferirCancelacion, revisionDeReservas, ARGUMENTO_CANCELAR_EN_CALENDLY, QUE_HACE_AFUERA_AL_ANULAR } from "./reservas-al-anular";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  motivo: z.string().trim().min(1).max(500),
  cancelar_en_calendly: ARGUMENTO_CANCELAR_EN_CALENDLY,
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  motivo: string;
  cancelarEnCalendly: boolean;
}

async function ejecutar(
  db: Parameters<typeof anularDealComo>[0],
  actor: Parameters<typeof anularDealComo>[1],
  objetivo: Objetivo,
) {
  const reservas = await anularDealComo(
    db,
    actor,
    { dealId: objetivo.id, motivo: objetivo.motivo },
    { origen: "mcp" },
  );
  return { reservas, deal: await estadoParaAccionDeal(db, objetivo.id) };
}

export const anularDealMcp: AccionMcp<typeof argumentos> = {
  clave: "anular_deal",
  titulo: "Anular deal",
  cuandoUsarla: "Cuando el deal se registró por error y debe dejar de contar. Si tiene citas futuras en Calendly, pregunta si se cancelan también sus reservas (sí por defecto).",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    motivo: "Se registró por error",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (entrada) => [{ id: entrada.deal_id, motivo: entrada.motivo, cancelarEnCalendly: entrada.cancelar_en_calendly }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const antes = await estadoParaAccionDeal(db, objetivo.id);
    const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
    const calendly = revisionDeReservas(prueba.ok ? prueba.resultado.reservas : [], objetivo.cancelarEnCalendly);
    return {
      antes: antes ? {
        etapa: antes.etapa,
        pendiente: antes.pendiente,
        anulado: antes.anuladoEn != null,
      } : null,
      despues: prueba.ok ? {
        etapa: prueba.resultado.deal?.etapa,
        pendiente: prueba.resultado.deal?.pendiente,
        anulado: prueba.resultado.deal?.anuladoEn != null,
      } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([`anular el deal${antes ? ` (etapa actual: ${NOMBRE_DE_ETAPA[antes.etapa]})` : ""}`, `motivo: ${entreComillas(objetivo.motivo)}`, calendly.resumen]),
        ...(prueba.ok ? { aviso: "Si fue un error, se puede deshacer: el deal vuelve con las llamadas que se anulan ahora." } : {}),
      },
      ...calendly.fila,
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDeal(db, objetivo.id, opciones),
  async aplicar(db, actor, base) {
    const objetivo = base as Objetivo;
    const { reservas } = await ejecutar(db, actor, objetivo);
    return diferirCancelacion(reservas, objetivo.cancelarEnCalendly);
  },
  creados: sinCreados,
  eventoDeshacer: (nuevos) => nuevos.find((evento) => evento.tabla === "deals" && evento.anulacion != null),
  seDeshace: true,
  llaveDeRepetido: LLAVE_DEL_DEAL,
  lote: EN_LOTE_NOMBRANDO_CADA_FILA,
  efectoExterno: true,
  queHaceAfuera: QUE_HACE_AFUERA_AL_ANULAR,
};
