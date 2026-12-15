import { z } from "zod";

export const salidaDeHorasDisponibles = z.object({
  id_del_deal: z.string().describe("Identificador opaco del deal para el que se consultó la agenda."),
  agenda: z.string().describe("De quién es la agenda consultada: la del closer dueño del deal, o el round robin del programa si el deal aún está en setteo."),
  zona_horaria: z.literal("America/Bogota").describe("Zona de todos los días y horas de esta respuesta."),
  desde: z.string().describe("Primer día consultado, en Bogotá, con formato AAAA-MM-DD."),
  hasta: z.string().describe("Último día consultado, en Bogotá, con formato AAAA-MM-DD."),
  total: z.number().int().describe("Cantidad de horas libres en el rango; 0 significa que no hay ninguna libre ahí, no que falle la consulta."),
  aviso: z.string().nullable().describe("Aviso cuando el rango toca el pasado (esas horas no se ofrecen); null si no hay nada que avisar."),
  horas: z.array(z.object({
    dia: z.string().describe("Día de la hora libre, en Bogotá, con formato AAAA-MM-DD."),
    hora: z.string().describe("Hora de inicio libre, en Bogotá, con formato HH:MM de 24 horas."),
    legible: z.string().describe("Día y hora listos para mostrar, en hora de Bogotá."),
  }).strict().describe("Una hora libre para agendar.")).describe("Horas libres en orden cronológico. Con dia y hora se pide agendar_llamada en modo calendly."),
  horario_semanal: z.object({
    es_round_robin: z.boolean().describe("Indica si la agenda es de un round robin; entonces no hay un horario único y dias viene vacío."),
    dias: z.array(z.object({
      dia_de_la_semana: z.string().describe("Día de la semana en minúsculas y en inglés, como lo entrega Calendly: monday a sunday."),
      intervalos: z.array(z.object({
        desde: z.string().describe("Inicio del intervalo, hora de Bogotá, HH:MM."),
        hasta: z.string().describe("Fin del intervalo, hora de Bogotá, HH:MM."),
      }).strict().describe("Intervalo en que la agenda recibe citas.")).describe("Intervalos de ese día."),
    }).strict().describe("Un día con horario de atención.")).describe("Días con horario de atención; no incluye las excepciones por fecha."),
  }).strict().nullable().describe("Horario semanal del evento, o null si Calendly no lo entregó."),
}).strict();
