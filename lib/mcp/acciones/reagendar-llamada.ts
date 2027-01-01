import { z } from "zod";
import { trabajaLeadsEnMcp } from "./capacidad";
import { cancelarCitaEnCalendly, esCitaActivaParaCancelar } from "@/lib/calendly/una-cita-activa";
import { citaElegida, exigirCitaQueSeMueveAqui, resolverHoraElegida } from "@/lib/deals/agendar-llamada";
import { exigirLlamadaVisible } from "@/lib/deals/alcance";
import { estadoParaAccionDeal, estadoParaAccionLlamada, huellaDeAccionLlamada } from "@/lib/deals/estado-para-accion";
import { reagendarLlamadaSinCalendly } from "@/lib/deals/llamadas";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { fechaHoraEnBogota } from "@/lib/format";
import { camposDeHora, citaPedida, horaElegidaDe, revisarReservaDeCalendly, type PedidoDeHora } from "./agenda";
import type { CreadoMcp } from "./creados";
import { ensayar } from "./ensayo";
import { laLlamada } from "./resumen";
import type { AccionMcp, AplicacionAccionMcp, ObjetivoAccionMcp } from "./tipos";
import { llaveDelCampo } from "./tipos";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  llamada_id: z.string().uuid("Llamada inválida."),
  ...camposDeHora,
}).strict();

interface Objetivo extends ObjetivoAccionMcp, PedidoDeHora {
  llamadaId: string;
  notas?: string;
}

async function exigirLlamadaDelDeal(db: Db, actor: Parameters<typeof exigirLlamadaVisible>[1], objetivo: Objetivo) {
  const llamada = await exigirLlamadaVisible(db, actor, objetivo.llamadaId);
  if (llamada.dealId !== objetivo.id) throw new ErrorDeApp("No existe esa llamada en el deal.", 404);
  await exigirCitaQueSeMueveAqui(db, objetivo.llamadaId);
}

export const reagendarLlamadaMcp: AccionMcp<typeof argumentos, { llamadaId: string; movioAAgendado: boolean; diferido: AplicacionAccionMcp["diferido"] }> = {
  clave: "reagendar_llamada",
  titulo: "Reagendar una llamada",
  cuandoUsarla: "Cuando una cita agendada pasa a otra hora. Cierra la cita vieja como reagendada y crea la nueva; si la vieja estaba en Calendly, también la cancela allá. Reservando en Calendly (modo calendly) se reserva la nueva (el lead recibe la invitación y la hora debe estar libre); y registrando a mano (modo manual) solo se anota una cita agendada fuera de Calendly, con su link. Día y hora son de Bogotá. Una cita de Fluxi no se reagenda aquí: se mueve en Fluxi.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    llamada_id: "00000000-0000-4000-8000-000000000001",
    modo: "manual",
    dia: "2030-01-15",
    hora: "10:00",
    link_reunion: "https://meet.example.com/cita",
  },
  puede: trabajaLeadsEnMcp,
  objetivos: (entrada) => [{
    id: entrada.deal_id,
    llamadaId: entrada.llamada_id,
    modo: entrada.modo,
    dia: entrada.dia,
    hora: entrada.hora,
    linkReunion: entrada.link_reunion,
    notas: entrada.notas,
  }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const [deal, llamada] = await Promise.all([
      estadoParaAccionDeal(db, objetivo.id),
      estadoParaAccionLlamada(db, objetivo.id, objetivo.llamadaId),
    ]);
    // Nada se reserva ni se cancela aquí: se prueba la escritura como una cita manual y, aparte, se lee Calendly.
    const prueba = await ensayar(db, async (tx) => {
      await exigirLlamadaDelDeal(tx, actor, objetivo);
      const horaElegida = await horaElegidaDe(objetivo);
      const { fecha, link } = resolverHoraElegida(horaElegida);
      const calendly = horaElegida.tipo === "calendly" ? await revisarReservaDeCalendly(tx, objetivo.id, horaElegida) : null;
      const escrito = await reagendarLlamadaSinCalendly(
        tx,
        actor,
        { callId: objetivo.llamadaId, fechaAgenda: fecha, linkCalendly: link, notas: objetivo.notas },
        undefined,
        { origen: "mcp" },
      );
      return { calendly, fecha, escrito, deal: await estadoParaAccionDeal(tx, objetivo.id) };
    });
    const calendly = prueba.ok ? prueba.resultado.calendly : null;
    const cancelaLaVieja = prueba.ok && esCitaActivaParaCancelar(prueba.resultado.escrito.vieja, new Date());
    const avisos = [
      calendly?.aviso,
      cancelaLaVieja ? `También cancelará en Calendly la cita anterior del ${fechaHoraEnBogota(prueba.resultado.escrito.vieja.fechaAgenda!)}.` : null,
    ].filter((texto): texto is string => texto != null);
    return {
      antes: deal && llamada
        ? { etapa: deal.etapa, cita_en: llamada.fechaAgenda ? fechaHoraEnBogota(llamada.fechaAgenda) : null }
        : null,
      despues: prueba.ok
        ? {
            etapa: prueba.resultado.deal?.etapa ?? null,
            cita_en: fechaHoraEnBogota(prueba.resultado.fecha),
            en_calendly: calendly ? calendly.etiqueta : null,
          }
        : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      efectoExterno: objetivo.modo === "calendly" || cancelaLaVieja,
      ...(avisos.length ? { aviso: avisos.join(" ") } : {}),
      detalle: { resumen: `reagendar ${laLlamada(llamada?.fechaAgenda)} para el ${citaPedida(objetivo)}` },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionLlamada(db, objetivo.id, (objetivo as Objetivo).llamadaId, opciones),
  async aplicar(db, actor, base, opciones) {
    const objetivo = base as Objetivo;
    await exigirLlamadaDelDeal(db, actor, objetivo);
    const horaElegida = await horaElegidaDe(objetivo);
    // En modo calendly esto reserva en Calendly, igual que la ficha (`reagendarLlamadaAccion`).
    // Si la transacción falla después, `confirmar_cambio` avisa que la cita sí quedó (ticket 530).
    const escrito = await reagendarLlamadaSinCalendly(
      db,
      actor,
      { callId: objetivo.llamadaId, notas: objetivo.notas, ...await citaElegida(db, objetivo.id, horaElegida, { anotarReserva: opciones.anotarReserva, reagendaDe: objetivo.llamadaId }) },
      undefined,
      { origen: "mcp" },
    );
    return {
      llamadaId: escrito.callId,
      movioAAgendado: escrito.movioAAgendado,
      // La cita vieja se cancela en Calendly solo después del commit, también si la nueva es manual.
      diferido: (dbEfecto: Db) => cancelarCitaEnCalendly(dbEfecto, escrito.dealId, escrito.vieja, "Reagendada", { origen: "mcp" })
        .then((pendiente) => ({ pendiente })),
    };
  },
  creados: (hecha): CreadoMcp[] => [{ tipo: "llamada", id: hecha.llamadaId }],
  seDeshace: false,
  llaveDeRepetido: llaveDelCampo("la llamada", "llamadaId"),
  lote: { no: "Cada cita se escoge de a una: reserva una hora en Calendly con el lead, mirando las horas libres de ese deal." },
  efectoExterno: true,
  queHaceAfuera: "En modo Calendly reserva la cita nueva en Calendly; después de guardar, cancela en Calendly la cita anterior.",
  reservaEnCalendly: (objetivo) => (objetivo as Objetivo).modo === "calendly",
};
