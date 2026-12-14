import { z } from "zod";
import { salidaDeFiltrosAplicados } from "./filtros-aplicados";

export const salidaDeConsultaDeHechos = z.object({
  programa: z.object({
    nombre: z.string().describe("Nombre legible del programa."),
    slug: z.string().describe("Identificador opaco del programa."),
  }).strict().describe("Programa consultado."),
  hecho: z.string().describe("Tipo de hecho consultado."),
  universo: z.string().nullable().describe("Solo en envíos: qué formularios cuenta la cifra (completos más parciales sin completar). La dimensión tipo los separa. Nulo en los demás hechos."),
  periodo: z.object({
    desde: z.string().describe("Primer día incluido, en Bogotá."),
    hasta: z.string().describe("Último día incluido, en Bogotá."),
  }).strict().describe("Periodo efectivo de la consulta."),
  filtros_aplicados: salidaDeFiltrosAplicados("Filtros semánticos resueltos antes de consultar."),
  agrupado: z.boolean().describe("Verdadero cuando cada fila es un grupo y no un hecho individual."),
  filas: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))
    .describe("Fila proyectada con dimensiones y medidas pedidas."))
    .describe("Filas de esta página."),
  total: z.number().int().describe("Cantidad total de filas o grupos en todas las páginas."),
  pagina: z.number().int().describe("Número de la página devuelta."),
  tamano_de_pagina: z.number().int().describe("Máximo de filas solicitado para esta página."),
  hay_otra_pagina: z.boolean().describe("Indica si existe una página posterior."),
}).strict();
