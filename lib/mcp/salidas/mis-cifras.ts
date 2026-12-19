import { z } from "zod";
import { nombreLargo } from "@/lib/vocabulario-metricas";

const programa = z.object({
  nombre: z.string().describe("Nombre legible del programa."),
  slug: z.string().describe("Identificador opaco del programa."),
}).strict().describe("Programa al que pertenecen las cifras.");

const rango = z.object({
  desde: z.string().describe("Primer día incluido, en Bogotá, con formato AAAA-MM-DD."),
  hasta: z.string().describe("Último día incluido, en Bogotá, con formato AAAA-MM-DD."),
}).strict().describe("Periodo de las cifras, en días de Bogotá.");

const conteo = (unidad: "citas" | "ventas" | "personas") => z.object({
  valor: z.number().int().describe(`Cantidad de ${unidad} del periodo.`),
  unidad: z.literal(unidad).describe("Unidad en la que se expresa la cantidad."),
}).strict().describe(`Conteo de ${unidad} del periodo.`);

const tasa = z.object({
  valor: z.number().nullable().describe("Proporción entre 0 y 1; null significa que no se puede calcular."),
  base: z.number().int().describe("Casos con dato que sostienen la razón."),
  unidad_de_la_base: z.literal("deals").describe("La base cuenta deals con cita ocurrida en el periodo (en el cierre, los que tuvieron show), no citas: por eso no cuadra con citas_agendadas, citas_realizadas ni ventas."),
  faltan: z.number().int().describe("Casos sin el dato necesario."),
  motivo: z.string().nullable().describe("Razón por la que no se puede calcular; null cuando sí se calcula."),
  agendas_pendientes: z.number().int().optional().describe("Citas todavía sin resultado que pueden cambiar la razón."),
}).strict().describe("Razón del periodo con los casos que la sostienen y los que faltan.");

const cifras = z.object({
  citas_agendadas: conteo("citas"),
  citas_realizadas: conteo("citas"),
  no_shows: conteo("citas"),
  ventas: conteo("ventas"),
  pendientes_de_resultado: conteo("personas").describe("Personas con su cita pasada sin resultado: cuenta cada persona una vez, no cada cita."),
  caja_recaudada: z.array(z.object({
    total: z.number().describe("Total que entró a caja en esta moneda."),
    moneda: z.string().min(3).max(3).describe("Moneda del total, sin convertir."),
  }).strict()).describe(`${nombreLargo("entro_a_caja")}, separado por moneda, sin conversiones.`),
  comision: z.object({
    total: z.number().describe("Comisión del periodo en USD."),
    moneda: z.literal("USD").describe("Moneda en la que se expresa la comisión."),
  }).strict().describe("Comisión del closer para las ventas del periodo."),
  tasas: z.object({
    asistencia: tasa,
    asistencia_sin_confirmar: tasa,
    cierre_de_ventas: tasa,
  }).strict().describe("Razones de asistencia y cierre del periodo."),
  madurando: z.boolean().describe("Indica que el porcentaje de cierre todavía puede subir."),
}).strict().describe("Cifras propias de la persona para el periodo.");

export const salidaDeMisCifras = z.object({
  programa,
  criterio_de_closer: z.string().describe("A quién se le atribuye cada cifra: citas y realizadas a quien tomó la llamada, ventas y comisión al dueño del deal, caja a quien registró el abono o la devolución. Por eso un closer puede tener citas y ventas sin realizadas."),
  enlace: z.string().url().describe("Enlace a Mi espacio > Métricas."),
  periodo: rango,
  cifras,
  comparacion: z.object({
    periodo: rango,
    cifras,
  }).strict().nullable().describe("Cifras del mismo tramo del periodo anterior; null cuando no se pidió comparar o no hay días hábiles comparables."),
}).strict();
