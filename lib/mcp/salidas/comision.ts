import { z } from "zod";
import { descripcionDeMetrica } from "./campos";

const programa = z.object({
  nombre: z.string().describe("Nombre legible del programa."),
  slug: z.string().describe("Identificador opaco del programa usado en sus enlaces."),
}).strict().describe("Programa al que pertenecen la comisión y sus líneas.");

const periodo = z.object({
  desde: z.string().describe("Primer día incluido, en Bogotá, con formato AAAA-MM-DD."),
  hasta: z.string().describe("Último día incluido, en Bogotá, con formato AAAA-MM-DD."),
}).strict().describe("Periodo de las ventas, en días de Bogotá: cada venta cuenta el día de su primer abono vigente.");

const usd = (descripcion: string) => z.object({
  valor: z.number().nullable().describe("Valor en USD sin formato; null significa que no se puede calcular porque falta el porcentaje de comisión."),
  moneda: z.literal("USD").describe("Moneda del valor; la comisión siempre es en USD."),
  legible: z.string().describe("Valor listo para mostrar con su moneda, o — cuando no se puede calcular."),
}).strict().describe(descripcion);

const linea = z.object({
  sku: z.string().describe("Nombre del SKU de la línea."),
  codigo_sku: z.string().describe("Código opaco del SKU."),
  ciclo: z.string().describe("Código del ciclo (cohorte) del SKU."),
  valor_vendido: z.object({
    valor: z.number().describe("Valor vendido en USD sin formato."),
    moneda: z.literal("USD").describe("Moneda del valor vendido."),
    legible: z.string().describe("Valor vendido listo para mostrar con su moneda."),
  }).strict().describe("Valor vendido de la línea en USD."),
  porcentaje_de_comision: z.number().nullable().describe("Porcentaje de comisión congelado en la línea (10 es 10 %); null si la línea no tiene porcentaje."),
  comision: usd("Comisión de la línea: valor vendido por su porcentaje, redondeada a centavos."),
  abonos_propios: z.number().int().describe("Abonos vigentes registrados a esta misma línea."),
  sin_abono_propio: z.boolean().describe("Verdadero si la línea paga comisión sin un solo abono propio mientras otra línea de su deal sí tiene abono: gerencia debe revisar que ese SKU sí se haya vendido. Falso si el deal se vendió sin abonos vigentes en ninguna línea, porque su línea de cupo vende por etapa."),
}).strict().describe("Una línea vendida del deal, tal como entra a la comisión del closer.");

const deal = z.object({
  id_del_deal: z.string().describe("Identificador opaco del deal."),
  enlace: z.string().url().describe("Enlace al deal en el CRM."),
  persona: z.string().nullable().describe("Nombre de la persona del deal, o null si no lo tiene."),
  comision: usd("Comisión del deal: suma de sus líneas vendidas; null si alguna línea vendida no tiene porcentaje (entonces cuenta en ventas sin porcentaje y no suma)."),
  lineas: z.array(linea).describe("Líneas vendidas del deal; vacía si el deal no tiene líneas vendidas y suma 0."),
}).strict().describe("Una venta del periodo del closer, con sus líneas vendidas.");

const closer = z.object({
  closer: z.string().nullable().describe("Nombre del closer dueño de las ventas, o null si las ventas no tienen dueño."),
  id_del_usuario: z.string().nullable().describe("Identificador opaco del usuario closer, o null si las ventas no tienen dueño."),
  comision: usd(descripcionDeMetrica("comision")),
  ventas_sin_comision: z.number().int().describe("Ventas que no suman comisión porque alguna de sus líneas vendidas no tiene porcentaje."),
  lineas_sin_abono_propio: z.number().int().describe("Líneas vendidas sin un abono propio que cuelgan del abono de otra línea de su deal: las que gerencia debe revisar."),
  deals: z.array(deal).describe("Las ventas del periodo del closer que caen en esta página, cada una con sus líneas; pueden ser menos que todas las suyas."),
}).strict().describe("La comisión de un closer y las líneas que la sostienen.");

export const salidaDeComisionPorLinea = z.object({
  programa,
  enlace: z.string().url().describe("Enlace a la pantalla con esta misma cifra: el Hub del programa, pestaña Dinero, o Mi espacio si la pide un closer."),
  periodo,
  total_de_ventas: z.number().int().describe("Ventas del periodo de los closers que ves, sin paginar."),
  pagina: z.number().int().describe("Página devuelta, desde 1."),
  hay_otra_pagina: z.boolean().describe("Verdadero si quedan ventas para la página siguiente."),
  closers: z.array(closer).describe("Un elemento por closer con ventas en el periodo (un closer recibe solo el suyo); la suma de cada uno es la misma comisión que ve el closer en Mi espacio, aunque su lista de ventas llegue cortada por la página."),
}).strict();
