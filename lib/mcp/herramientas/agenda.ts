import { z } from "zod";
import { trabajaLeads } from "@/lib/auth/roles";
import type { ActorDeOperacion } from "@/lib/auth/operacion";
import { esquemaDiaDeAgenda, horasLibresDelDeal } from "@/lib/deals/agendar-llamada";
import { exigirDealQueAbre } from "@/lib/deals/alcance";
import { instante } from "@/lib/deals/llamadas";
import { sumarDias } from "@/lib/dias-habiles";
import { ErrorDeApp } from "@/lib/errors";
import { avisoDelRango } from "./periodo";
import { fechaDeInstanteEnBogota, fechaHoraEnBogota, hoyEnBogota, horaEnBogota, num } from "@/lib/format";
import { idOpacoSchema } from "@/lib/identificadores";
import { salidaDeHorasDisponibles } from "@/lib/mcp/salidas/agenda";
import type { ContextoMcp, Herramienta } from "./tipos";

const DIA_EN_MS = 24 * 60 * 60 * 1000;
/** Calendly entrega como máximo siete días por consulta (`horasDisponibles`): el día de inicio y los seis siguientes. */
const DIAS_DE_MAS = 6;

const entradaHorasDisponibles = z.object({
  id_del_deal: idOpacoSchema.describe("Identificador opaco del deal que se va a agendar, el mismo que recibe agendar_llamada."),
  desde: esquemaDiaDeAgenda.optional().describe("Primer día a consultar, día de Bogotá AAAA-MM-DD. Por defecto, hoy en Bogotá."),
  hasta: esquemaDiaDeAgenda.optional().describe("Último día a consultar, día de Bogotá AAAA-MM-DD, máximo 6 días después de desde. Por defecto, 6 días después de desde."),
}).strict();

function actorDe(contexto: ContextoMcp): ActorDeOperacion {
  return { userId: contexto.session.user.id, rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser };
}

export const horasDisponiblesMcp: Herramienta<typeof entradaHorasDisponibles, typeof salidaDeHorasDisponibles> = {
  nombre: "horas_disponibles",
  titulo: "Horas disponibles",
  descripcion:
    "Úsala cuando necesites saber qué horas hay libres para agendar la llamada de un deal, antes de agendar_llamada o reagendar_llamada. " +
    "Lee la agenda de Calendly que usa la ficha del deal: la del closer dueño, o el round robin del programa si el deal aún está en setteo. " +
    "Devuelve las horas libres de hasta siete días, en hora de Bogotá, y el horario semanal del evento. No reserva nada ni modifica el deal.",
  entrada: entradaHorasDisponibles,
  salida: salidaDeHorasDisponibles,
  // La misma pregunta que `agendar_llamada`: quien trabaja leads (ADR 0149).
  puede: (contexto) => trabajaLeads({ rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser }),
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const desde = entrada.desde ?? hoyEnBogota();
    const hasta = entrada.hasta ?? sumarDias(desde, DIAS_DE_MAS);
    if (hasta < desde) throw new ErrorDeApp("hasta no puede ser anterior a desde.", 422, "hasta_antes_de_desde");
    if (hasta > sumarDias(desde, DIAS_DE_MAS)) throw new ErrorDeApp(`Calendly entrega máximo siete días por consulta: hasta debe ser ${sumarDias(desde, DIAS_DE_MAS)} o antes.`, 422, "hasta_pasa_del_tope");

    // El mismo alcance que la ficha: un deal de otro closer o de otro programa responde 404 como uno que no existe, antes de
    // leer Calendly (su error nombraba al dueño del deal).
    await exigirDealQueAbre(contexto.db, actorDe(contexto), entrada.id_del_deal);
    const libres = await horasLibresDelDeal(contexto.db, entrada.id_del_deal, instante(desde, "00:00"), new Date(instante(hasta, "00:00").getTime() + DIA_EN_MS));
    const horas = libres.horas.map((fecha) => ({
      dia: fechaDeInstanteEnBogota(fecha),
      hora: horaEnBogota(fecha) ?? "",
      legible: fechaHoraEnBogota(fecha),
    }));
    const estructurado = {
      id_del_deal: entrada.id_del_deal,
      agenda: libres.etiqueta,
      zona_horaria: "America/Bogota" as const,
      desde,
      hasta,
      total: horas.length,
      aviso: avisoDelRango(desde, hasta, hoyEnBogota()),
      horas,
      horario_semanal: libres.horario
        ? {
            es_round_robin: libres.horario.esRoundRobin,
            dias: libres.horario.dias.map((d) => ({ dia_de_la_semana: d.wday, intervalos: d.intervalos })),
          }
        : null,
    };
    return {
      texto: [
        horas.length === 0
          ? `No hay horas libres del ${desde} al ${hasta} (Bogotá) en: ${libres.etiqueta}.`
          : [`${num(horas.length)} horas libres del ${desde} al ${hasta} (hora de Bogotá) en: ${libres.etiqueta}.`, ...horas.map((h) => `- ${h.legible}`)].join("\n"),
        estructurado.aviso,
      ].filter(Boolean).join("\n"),
      estructurado,
    };
  },
};
