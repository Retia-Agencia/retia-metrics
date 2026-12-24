import { z } from "zod";

const prueba = z.object({
  resultado: z.enum(["funciona", "falla", "sin_prueba"]).describe("funciona o falla según respondió el proveedor ahora; sin_prueba si no hay cómo comprobarla con una consulta."),
  detalle: z.string().describe("Qué se comprobó, por qué falló o cuál es la prueba real."),
}).strict().nullable().describe("Resultado de probarla ahora; null si no se pidió probar.");

export const salidaDeEstadoDeIntegraciones = z.object({
  programa: z.string().describe("Nombre del programa consultado."),
  integraciones: z.array(z.object({
    nombre: z.string().describe("Nombre del servicio."),
    estado: z.string().describe("El mismo estado que muestra la pantalla Programa."),
    probada_el: z.string().nullable().describe("Día y hora de Bogotá de la última prueba buena hecha en la app; null si no hay."),
    cuenta: z.array(z.object({
      dato: z.string().describe("Qué dato de la cuenta es."),
      valor: z.string().describe("Valor de ese dato."),
    }).strict().describe("Un dato de la cuenta conectada.")).describe("Datos de la cuenta conectada, sin su token ni su clave."),
    avisos_en_vivo: z.boolean().nullable().describe("Si Calendly le avisa al CRM cada cita; null en las demás integraciones."),
    prueba,
  }).strict().describe("Una integración del programa.")).nullable().describe("Integraciones del programa; null para quien no administra, que tampoco las ve en la app."),
  fuentes: z.array(z.object({
    nombre: z.string().describe("Nombre de la fuente."),
    tipo: z.enum(["formulario", "hoja"]).describe("formulario si los envíos llegan en vivo; hoja si se lee de una hoja de cálculo."),
    activa: z.boolean().describe("Si la fuente está activa."),
    principal: z.boolean().describe("Si es la fuente principal del programa."),
    salud: z.string().nullable().describe("La misma marca de salud de la pantalla Programa; null si la fuente está inactiva."),
    envios_sin_procesar: z.number().int().nullable().describe("Envíos que llegaron con error y nadie ha reprocesado; null si la fuente está inactiva."),
    envios_sin_calidad: z.number().int().nullable().describe("Envíos completos del último día que no trajeron la calidad del lead; null si la fuente está inactiva."),
    prueba,
  }).strict().describe("Una fuente de leads del programa.")).nullable().describe("Fuentes de leads del programa; null para quien no administra, que tampoco las ve en la app."),
  cuentas_de_calendly: z.array(z.object({
    id: z.string().describe("Identificador opaco de la cuenta de esta persona en el programa; es el valor de eventos_de."),
    persona: z.string().describe("Nombre de la persona."),
    cuenta: z.string().nullable().describe("Correo de su cuenta de Calendly; null si no la ha vinculado."),
    tiene_evento: z.boolean().describe("Si ya eligió el evento personal con el que se agendan sus llamadas."),
  }).strict().describe("La cuenta de Calendly de una persona en el programa.")).describe("Quien administra ve las del equipo que trabaja leads; los demás, solo la suya."),
  eventos: z.array(z.object({
    nombre: z.string().describe("Nombre del tipo de evento en Calendly."),
    evento: z.string().describe("Dirección del tipo de evento en Calendly, que lo identifica."),
    enlace: z.string().nullable().describe("Enlace público para agendar; null si Calendly no lo entregó."),
    asignado: z.boolean().describe("Si es el evento personal que usa el CRM para esta cuenta."),
  }).strict().describe("Un tipo de evento individual activo.")).nullable().describe("Tipos de evento de la cuenta pedida en eventos_de; null si no se pidió."),
  enlace: z.string().describe("Enlace a la pantalla del CRM donde se configura."),
}).strict();
