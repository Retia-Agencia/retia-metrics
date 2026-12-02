import { z } from "zod";

const programa = z.object({
  nombre: z.string().describe("Nombre legible del programa."),
  slug: z.string().describe("Identificador opaco del programa."),
}).strict();

const rango = z.object({
  desde: z.string().describe("Primer día incluido, en Bogotá, con formato AAAA-MM-DD."),
  hasta: z.string().describe("Último día incluido, en Bogotá, con formato AAAA-MM-DD."),
}).strict();

const conteo = (unidad: "citas" | "ventas") => z.object({
  valor: z.number().int(),
  unidad: z.literal(unidad),
}).strict();

const tasa = z.object({
  valor: z.number().nullable().describe("Proporción entre 0 y 1; null significa que no se puede calcular."),
  base: z.number().int().describe("Registros con dato que sostienen la razón."),
  faltan: z.number().int().describe("Registros sin el dato necesario."),
  motivo: z.string().nullable(),
  agendas_pendientes: z.number().int().optional(),
}).strict();

const cifras = z.object({
  citas_agendadas: conteo("citas"),
  citas_realizadas: conteo("citas"),
  no_shows: conteo("citas"),
  ventas: conteo("ventas"),
  pendientes_de_resultado: conteo("citas"),
  caja_recaudada: z.array(z.object({
    total: z.number(),
    moneda: z.string().min(3).max(3),
  }).strict()).describe("Caja recaudada separada por moneda, sin conversiones."),
  comision: z.object({
    total: z.number(),
    moneda: z.literal("USD"),
  }).strict(),
  tasas: z.object({
    asistencia: tasa,
    asistencia_sin_confirmar: tasa,
    cierre_de_ventas: tasa,
  }).strict(),
  madurando: z.boolean().describe("Indica que el porcentaje de cierre todavía puede subir."),
}).strict();

export const salidaDeMisCifras = z.object({
  programa,
  enlace: z.string().url().describe("Enlace a Mi espacio > Métricas."),
  periodo: rango,
  cifras,
  comparacion: z.object({
    periodo: rango,
    cifras,
  }).strict().nullable(),
}).strict();
