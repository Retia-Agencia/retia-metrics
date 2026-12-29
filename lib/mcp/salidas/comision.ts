import { z } from "zod";
import { monto } from "@/lib/format";
import type { ResumenDeComision } from "@/lib/queries/comision";
import { descripcionDeMetrica } from "./campos";

/** «USD 350,00 (variable USD 100,00 + fijo USD 250,00), más COP 1.000.000 de fijo»: el total nunca suma los pesos. */
export function comisionEnUnaFrase({ totalUsd, variableUsd, fijoUsd, fijoCop, sinReglaUsd }: ResumenDeComision): string {
  const usdLegible = (valor: number | null) => (valor === null ? "—" : monto(valor, "USD"));
  return [
    `${usdLegible(totalUsd)}${fijoUsd !== 0 ? ` (variable ${usdLegible(variableUsd)} + fijo ${usdLegible(fijoUsd)})` : ""}`,
    fijoCop !== 0 && `más ${monto(fijoCop, "COP")} de fijo`,
    sinReglaUsd !== 0 && `${usdLegible(sinReglaUsd)} recaudados sin regla de comisión`,
  ].filter(Boolean).join(", ");
}

const programa = z.object({
  nombre: z.string().describe("Nombre legible del programa."),
  slug: z.string().describe("Identificador opaco del programa usado en sus enlaces."),
}).strict().describe("Programa al que pertenecen la comisión y sus líneas.");

const periodo = z.object({
  desde: z.string().describe("Primer día incluido, en Bogotá, con formato AAAA-MM-DD."),
  hasta: z.string().describe("Último día incluido, en Bogotá, con formato AAAA-MM-DD."),
}).strict().describe("Periodo de la plata, en días de Bogotá: cada abono suma y cada devolución resta el día en que ocurrió, aunque la venta sea de otro mes.");

const usd = (descripcion: string) => z.object({
  valor: z.number().nullable().describe("Valor en USD sin formato; null significa que no se puede calcular (motivo_sin_comision dice por qué)."),
  moneda: z.literal("USD").describe("Moneda del valor; la comisión siempre es en USD."),
  legible: z.string().describe("Valor listo para mostrar con su moneda, o — cuando no se puede calcular."),
}).strict().describe(descripcion);

const linea = z.object({
  sku: z.string().describe("Nombre del SKU de la línea."),
  codigo_sku: z.string().describe("Código opaco del SKU."),
  ciclo: z.string().describe("Código del ciclo (cohorte) del SKU."),
  recaudado: z.object({
    valor: z.number().describe("Abonos menos devoluciones de la línea en el periodo, sin formato; negativo si se devolvió más de lo que entró."),
    moneda: z.string().describe("Moneda en que se cobró, sin convertir."),
    legible: z.string().describe("Lo recaudado listo para mostrar con su moneda."),
  }).strict().describe("Lo que entró a caja de la línea en el periodo."),
  porcentaje_de_comision: z.number().nullable().describe("Porcentaje del closer en el mes en que entró la plata (10 es 10 %); null si no aplica o no hay (motivo_sin_comision)."),
  comision: usd("Comisión de la línea: lo recaudado por el porcentaje, redondeada a centavos."),
  motivo_sin_comision: z.enum(["sku_no_paga", "otra_moneda", "sin_dueno", "sin_regla"]).nullable()
    .describe("Por qué la línea no suma comisión: el SKU no paga (comisión 0), se cobró en otra moneda, el deal no tiene dueño o el closer no tenía regla ese mes. null si sí se calculó."),
}).strict().describe("Lo que recaudó una línea del deal en el periodo, tal como entra a la comisión. Si el porcentaje cambió a mitad del periodo, la línea sale una vez por cada porcentaje.");

const deal = z.object({
  id_del_deal: z.string().describe("Identificador opaco del deal."),
  enlace: z.string().url().describe("Enlace al deal en el CRM."),
  persona: z.string().nullable().describe("Nombre de la persona del deal, o null si no lo tiene."),
  comision: usd("Comisión del deal en el periodo: suma de sus líneas; null si ninguna se puede calcular."),
  lineas: z.array(linea).describe("Líneas del deal que movieron caja en el periodo."),
}).strict().describe("Un deal que movió caja en el periodo, con sus líneas.");

const closer = z.object({
  closer: z.string().nullable().describe("Nombre del closer dueño de los deals, o null si no tienen dueño."),
  id_del_usuario: z.string().nullable().describe("Identificador opaco del usuario closer, o null si los deals no tienen dueño."),
  comision: usd(`Total a pagar en USD (variable más fijo en USD). ${descripcionDeMetrica("comision")}`),
  variable: usd("La parte variable: la suma de la comisión de todos sus deals del periodo."),
  fijo: z.object({
    usd: z.number().describe("Fijo en USD causado en el periodo; está dentro del total."),
    cop: z.number().describe("Fijo en COP causado en el periodo; se paga aparte y no está en el total."),
  }).strict().describe("Fijo mensual, completo por cada día 1 de mes del periodo."),
  recaudado_sin_regla_usd: z.number().describe("Recaudado en meses en que el closer no tenía regla de comisión: no suma hasta que gerencia la fije."),
  recaudado_sin_dueno_usd: z.number().describe("Recaudado de deals sin dueño: no le paga a nadie."),
  lineas_en_otra_moneda: z.number().int().describe("Líneas cobradas en otra moneda: no se convierten ni suman."),
  deals: z.array(deal).describe("Sus deals con caja en el periodo que caen en esta página, cada uno con sus líneas; pueden ser menos que todos los suyos."),
}).strict().describe("La comisión de un closer y las líneas que la sostienen.");

export const salidaDeComisionPorLinea = z.object({
  programa,
  enlace: z.string().url().describe("Enlace a la pantalla con esta misma cifra: el Hub del programa, pestaña Dinero, o Mi espacio si la pide un closer."),
  periodo,
  total_de_deals: z.number().int().describe("Deals con caja en el periodo de los closers que ves, sin paginar."),
  pagina: z.number().int().describe("Página devuelta, desde 1."),
  hay_otra_pagina: z.boolean().describe("Verdadero si quedan deals para la página siguiente."),
  closers: z.array(closer).describe("Un elemento por closer con caja o con fijo en el periodo (un closer recibe solo el suyo); el total de cada uno es la misma comisión que ve el closer en Mi espacio, aunque su lista de deals llegue cortada por la página."),
}).strict();
