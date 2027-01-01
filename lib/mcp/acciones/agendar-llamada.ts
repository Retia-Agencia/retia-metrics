import { z } from "zod";
import { trabajaLeadsEnMcp } from "./capacidad";
import { cancelarCitasReemplazadas } from "@/lib/calendly/una-cita-activa";
import { citaElegida, exigirSinCitaAgendada, resolverHoraElegida } from "@/lib/deals/agendar-llamada";
import { exigirDealVisible } from "@/lib/deals/alcance";
import { estadoParaAccionDeal, huellaDeAccionDeal } from "@/lib/deals/estado-para-accion";
import { agregarLlamadaSinCalendly } from "@/lib/deals/llamadas";
import type { Db } from "@/lib/db/tipos";
import { fechaHoraEnBogota } from "@/lib/format";
import { camposDeHora, citaPedida, horaElegidaDe, revisarReservaDeCalendly, type PedidoDeHora } from "./agenda";
import type { CreadoMcp } from "./creados";
import { ensayar } from "./ensayo";
import type { AccionMcp, AplicacionAccionMcp, ObjetivoAccionMcp } from "./tipos";
import { LLAVE_DEL_DEAL } from "./tipos";

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  ...camposDeHora,
}).strict();

interface Objetivo extends ObjetivoAccionMcp, PedidoDeHora {
  notas?: string;
}

export const agendarLlamadaMcp: AccionMcp<typeof argumentos, { llamadaId: string; movioAAgendado: boolean; diferido: AplicacionAccionMcp["diferido"] }> = {
  clave: "agendar_llamada",
  titulo: "Agendar una llamada",
  cuandoUsarla: "Cuando un deal sin cita agendada necesita su llamada. Reservando en Calendly (modo calendly) se reserva la cita a nombre del lead (el lead recibe la invitación y la hora debe estar libre); y registrando a mano (modo manual) solo se anota una cita ya agendada fuera de Calendly, con su link. Día y hora son de Bogotá. Si ya hay una cita agendada, usa reagendar_llamada; si es de Fluxi, se mueve en Fluxi.",
  argumentos,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    modo: "manual",
    dia: "2030-01-15",
    hora: "10:00",
    link_reunion: "https://meet.example.com/cita",
  },
  // Registrar una llamada es trabajar el lead (`agregarLlamada`): closer, developer o cualquier rol (menos media) que
  // opera como closer (ADR 0149). Es la misma pregunta que decide el botón en la ficha (`puedeRegistrar`).
  puede: trabajaLeadsEnMcp,
  objetivos: (entrada) => [{
    id: entrada.deal_id,
    modo: entrada.modo,
    dia: entrada.dia,
    hora: entrada.hora,
    linkReunion: entrada.link_reunion,
    notas: entrada.notas,
  }],
  async revisar(db, actor, base) {
    const objetivo = base as Objetivo;
    const antes = await estadoParaAccionDeal(db, objetivo.id);
    // Nada se reserva aquí: se prueba la escritura como una cita manual y, aparte, se lee Calendly.
    const prueba = await ensayar(db, async (tx) => {
      await exigirSinCitaAgendada(tx, objetivo.id);
      const horaElegida = await horaElegidaDe(objetivo);
      const { fecha, link } = resolverHoraElegida(horaElegida);
      const calendly = horaElegida.tipo === "calendly" ? await revisarReservaDeCalendly(tx, objetivo.id, horaElegida) : null;
      const escrito = await agregarLlamadaSinCalendly(
        tx,
        actor,
        { dealId: objetivo.id, fechaAgenda: fecha, linkCalendly: link, notas: objetivo.notas },
        { origen: "mcp" },
      );
      return { calendly, fecha, escrito, deal: await estadoParaAccionDeal(tx, objetivo.id) };
    });
    const calendly = prueba.ok ? prueba.resultado.calendly : null;
    return {
      antes: antes ? { etapa: antes.etapa } : null,
      despues: prueba.ok
        ? {
            etapa: prueba.resultado.deal?.etapa ?? null,
            cita_en: fechaHoraEnBogota(prueba.resultado.fecha),
            en_calendly: calendly ? calendly.etiqueta : null,
          }
        : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      efectoExterno: objetivo.modo === "calendly",
      ...(calendly ? { aviso: calendly.aviso } : {}),
      detalle: { resumen: `agendar la llamada para el ${citaPedida(objetivo)}` },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionDeal(db, objetivo.id, opciones),
  async aplicar(db, actor, base, opciones) {
    const objetivo = base as Objetivo;
    await exigirDealVisible(db, actor, objetivo.id);
    await exigirSinCitaAgendada(db, objetivo.id);
    const horaElegida = await horaElegidaDe(objetivo);
    // En modo calendly esto reserva en Calendly, igual que la ficha (`agendarLlamadaAccion`).
    // Si la transacción falla después, `confirmar_cambio` avisa que la cita sí quedó (ticket 530).
    const escrito = await agregarLlamadaSinCalendly(
      db,
      actor,
      { dealId: objetivo.id, notas: objetivo.notas, ...await citaElegida(db, objetivo.id, horaElegida, opciones) },
      { origen: "mcp" },
    );
    return {
      llamadaId: escrito.callId,
      movioAAgendado: escrito.movioAAgendado,
      // Las citas que esta reserva reemplaza se cancelan en Calendly solo después del commit.
      diferido: (dbEfecto: Db) => cancelarCitasReemplazadas(dbEfecto, escrito.citasACancelar, { origen: "mcp" })
        .then((pendiente) => ({ pendiente })),
    };
  },
  creados: (hecha): CreadoMcp[] => [{ tipo: "llamada", id: hecha.llamadaId }],
  seDeshace: false,
  llaveDeRepetido: LLAVE_DEL_DEAL,
  lote: { no: "Cada cita se escoge de a una: reserva una hora en Calendly con el lead, mirando las horas libres de ese deal." },
  efectoExterno: true,
  queHaceAfuera: "En modo Calendly reserva la cita con el lead en Calendly; después de guardar, cancela en Calendly las citas que esta reemplaza.",
  reservaEnCalendly: (objetivo) => (objetivo as Objetivo).modo === "calendly",
};
