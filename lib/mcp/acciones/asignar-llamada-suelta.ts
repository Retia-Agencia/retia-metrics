import { z } from "zod";
import {
  asignarLlamadaSueltaSinCalendly,
} from "@/lib/calendly/colgar-llamada";
import { cancelarCitasReemplazadas } from "@/lib/calendly/una-cita-activa";
import { avisoDeCorreoDistinto, leerSueltaParaAccion } from "@/lib/calendly/suelta-para-accion";
import { huellaDeEstado } from "@/lib/db/huella";
import type { Db } from "@/lib/db/tipos";
import {
  estadoParaAccionDeal,
  estadoParaAccionLlamada,
  huellaDeAccionLlamadaSuelta,
} from "@/lib/deals/estado-para-accion";
import { huellaDeAccionLineas } from "@/lib/deals/lineas-para-accion";
import { nombresDeUsuariosYCohortes } from "@/lib/queries/resolver-filtros";
import { ensayar } from "./ensayo";
import { antesYDespues, laLlamada, unir } from "./resumen";
import { citasQueSeCancelan, duenoYSkusDelDeal } from "./suelta-comun";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { EN_LOTE, llaveDelCampo } from "./tipos";

const AVISO_CALENDLY = "También cancelará la cita en Calendly, y deshacer no la restaura.";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  llamada_id: z.string().uuid("Llamada inválida."),
}).strict();

interface Objetivo extends ObjetivoAccionMcp {
  llamadaId: string;
}

function escribir(
  db: Parameters<typeof asignarLlamadaSueltaSinCalendly>[0],
  actor: Parameters<typeof asignarLlamadaSueltaSinCalendly>[1],
  objetivo: Objetivo,
) {
  return asignarLlamadaSueltaSinCalendly(
    db,
    actor,
    { callId: objetivo.llamadaId, dealId: objetivo.id },
    { origen: "mcp" },
  );
}

export const asignarLlamadaSueltaMcp: AccionMcp<typeof argumentos> = {
  clave: "asignar_llamada_suelta",
  titulo: "Asignar llamada suelta",
  cuandoUsarla: "Cuando una cita de Calendly o de Fluxi debe colgarse de un deal concreto.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    llamada_id: "00000000-0000-4000-8000-000000000001",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (entrada) => [{ id: entrada.deal_id, llamadaId: entrada.llamada_id }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const [deal, llamada, vendia] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      estadoParaAccionLlamada(db, null, objetivo.llamadaId),
      duenoYSkusDelDeal(db, objetivo.id),
    ]);
    const prueba = await ensayar(db, async (tx) => ({
      resultado: await escribir(tx, actor, objetivo),
      deal: await estadoParaAccionDeal(tx, objetivo.id),
      llamada: await estadoParaAccionLlamada(tx, objetivo.id, objetivo.llamadaId),
      vende: await duenoYSkusDelDeal(tx, objetivo.id),
    }));
    // Una suelta no tiene deal que diga de quién es: solo se muestra si esta persona la puede colgar.
    const suelta = prueba.ok ? llamada : null;
    const citasACancelar = prueba.ok ? prueba.resultado.resultado.citasACancelar : [];
    const tocaCalendly = citasACancelar.length > 0;
    // Quien trabajaba el deal antes que la host queda acreditado en la llamada, y deshacer la asignación no se lo quita.
    const delCorreo = prueba.ok ? await leerSueltaParaAccion(db, objetivo.llamadaId) : null;
    const correoDistinto = delCorreo ? await avisoDeCorreoDistinto(db, objetivo.id, delCorreo.programId, delCorreo.emailLead) : null;
    const setterId = prueba.ok && prueba.resultado.llamada?.setterUserId !== llamada?.setterUserId ? prueba.resultado.llamada?.setterUserId : null;
    const setter = setterId ? (await nombresDeUsuariosYCohortes(db, [setterId], [])).usuarios.get(setterId) ?? "Sin nombre" : null;
    return {
      antes: deal ? {
        etapa: deal.etapa,
        pendiente: deal.pendiente,
        ...vendia,
        ...(suelta ? { deal_id_llamada: suelta.dealId, resultado: suelta.resultado } : {}),
      } : null,
      despues: prueba.ok ? {
        etapa: prueba.resultado.deal?.etapa,
        pendiente: prueba.resultado.deal?.pendiente,
        deal_id_llamada: prueba.resultado.llamada?.dealId,
        resultado: prueba.resultado.llamada?.resultado,
        ...prueba.resultado.vende,
      } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          `colgar ${laLlamada(suelta?.fechaAgenda)} de este deal`,
          prueba.ok && `dueño: ${antesYDespues(vendia.dueno, prueba.resultado.vende.dueno)}`,
          prueba.ok && `SKU: ${antesYDespues(vendia.skus, prueba.resultado.vende.skus)}`,
          setter && `setter de la llamada: ${setter}`,
          await citasQueSeCancelan(db, citasACancelar),
        ]),
        aviso: `Si la llamada no era de este deal, se puede deshacer y vuelve a quedar suelta; el dueño, el SKU y la etapa que hayan cambiado se corrigen aparte${setter ? `, y ${setter} sigue como setter de la llamada` : ""}.`,
      },
      efectoExterno: tocaCalendly,
      ...(tocaCalendly || correoDistinto ? { aviso: unir([correoDistinto, tocaCalendly && AVISO_CALENDLY], " ") } : {}),
    };
  },
  async huella(db, objetivo, opciones) {
    const lineas = await huellaDeAccionLineas(db, objetivo.id, opciones);
    const suelta = await huellaDeAccionLlamadaSuelta(db, objetivo.id, (objetivo as Objetivo).llamadaId, opciones);
    return lineas && suelta && huellaDeEstado({ lineas, suelta });
  },
  async aplicar(db, actor, base) {
    const resultado = await escribir(db, actor, base as Objetivo);
    return {
      diferido: (dbEfecto: Db) => cancelarCitasReemplazadas(
        dbEfecto,
        resultado.citasACancelar,
        { origen: "mcp" },
      )
        .then((pendiente) => ({ pendiente })),
    };
  },
  creados: sinCreados,
  eventoDeshacer: (nuevos, objetivo) => nuevos.find((evento) =>
    evento.registroId === (objetivo as Objetivo).llamadaId && evento.resumen.some((cambio) => cambio.campo === "dealId")
  ),
  seDeshace: true,
  llaveDeRepetido: llaveDelCampo("la llamada", "llamadaId"),
  lote: EN_LOTE,
  efectoExterno: true,
  queHaceAfuera: "Después de guardar, cancela en Calendly las citas del deal que esta llamada reemplaza; deshacer no las restaura.",
};
