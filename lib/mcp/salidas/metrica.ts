import { z } from "zod";
import { METRICAS_DE_LISTA } from "@/lib/queries/filtros-de-lista";
import { campoDeMetrica, campoPorMoneda, campoSobrepago, descripcionDeMetrica } from "./campos";
import { salidaDeFiltrosAplicados } from "./filtros-aplicados";

const programa = z.object({
  nombre: z.string().describe("Nombre legible del programa."),
  slug: z.string().describe("Identificador opaco del programa usado en sus enlaces."),
}).strict().describe("Programa al que pertenecen el resumen y las filas.");

const periodo = z.object({
  desde: z.string().describe("Primer día incluido, en Bogotá, con formato AAAA-MM-DD."),
  hasta: z.string().describe("Último día incluido, en Bogotá, con formato AAAA-MM-DD."),
}).strict().describe("Periodo consultado, en días de Bogotá.");

const dinero = z.object({
  valor: z.number().describe("Valor monetario sin formato."),
  moneda: z.string().min(3).max(3).describe("Moneda del valor, sin conversiones."),
}).strict().describe("Valor monetario y su moneda.");

const lineaDeDesglose = z.object({
  nombre: z.string().describe("Nombre legible del grupo."),
  cantidad: z.number().describe("Cantidad de filas de la métrica en este grupo."),
  entro_a_caja: z.array(campoPorMoneda("entro_a_caja", { unidad: "dinero", monedas: ["usd", "cop"] }))
    .describe("Entró a caja en el grupo, separado por moneda. Solo en la métrica de caja; vacío en las demás."),
  vendido: campoDeMetrica("vendido", { unidad: "dinero", monedas: ["usd"] }).nullable()
    .describe("Vendido del grupo. Solo en la métrica de lo vendido; null en las demás."),
  por_cobrar_hoy: campoDeMetrica("por_cobrar_hoy", { unidad: "dinero", monedas: ["usd"] }).nullable()
    .describe("Saldo por cobrar del grupo, en USD. Solo en la métrica Por cobrar hoy; null en las demás."),
}).strict();

const fila = z.object({
  fecha: z.string().nullable().describe("Fecha de negocio de la fila, en Bogotá; en Compromisos verbales y Por cobrar hoy es la fecha límite de pago, y null si no tiene."),
  cita_en: z.string().nullable().describe("Instante de la cita en formato ISO, o null cuando la fila no es una cita."),
  resultado: z.string().nullable().describe("Resultado legible de la cita, cuando aplica."),
  responsable: z.string().nullable().describe("Nombre del responsable visible para el rol actual."),
  codigo_del_responsable: z.string().nullable().describe("Código opaco que puede usarse en el filtro closer de otra consulta; null cuando el rol no ve al responsable (pauta)."),
  etapa: z.string().nullable().describe("Etapa de negocio del deal, cuando aplica."),
  dias_sin_actividad: z.number().describe("Días transcurridos desde la actividad que rige esta fila; en Compromisos verbales y Por cobrar hoy, los días de atraso de la fecha límite (0 si aún no vence)."),
  rango_de_antiguedad: z.string().describe("Rango legible de días sin actividad; en Compromisos verbales y Por cobrar hoy, el tramo de vencimiento."),
  valor: dinero.nullable().describe("Valor principal de la fila, o null cuando la métrica no lleva dinero."),
  recaudado: dinero.nullable().describe("Recaudado de esta venta, o null cuando no aplica o no se puede calcular."),
  por_cobrar: dinero.nullable().describe("Por cobrar de esta venta, o null cuando no aplica o no se puede calcular."),
  concepto: z.string().nullable().describe("Concepto de negocio asociado a la fila, cuando aplica."),
  nota: z.string().nullable().describe("Nota visible asociada a la fila, cuando aplica."),
  cantidad: z.number().describe("Cantidad que representa la fila."),
  persona: z.object({
    nombre: z.string().nullable().describe("Nombre de la persona, cuando está disponible."),
    id: z.string().describe("Identificador opaco de la persona."),
  }).strict().nullable().describe("Persona asociada a la fila, cuando el rol puede verla."),
  ultima_actividad: z.string().nullable().describe("Fecha de la última actividad, cuando aplica."),
  enlace: z.string().url().nullable().describe("Enlace al deal o a la persona para verificar la fila."),
}).strict().describe("Fila de negocio de la métrica, proyectada según el rol actual.");

export const CLAVES_DE_SIGUIENTE_PASO = ["comparar_periodo_anterior", "desglosar_por_origen", "ver_mas_filas", "abrir_en_el_hub"] as const;

const siguientePaso = z.object({
  clave: z.enum(CLAVES_DE_SIGUIENTE_PASO).describe("Tipo de análisis que sigue: comparar con el periodo anterior, abrir por canal o campaña, ver la siguiente página de filas o abrir el Hub."),
  texto: z.string().describe("Qué haría este paso, en palabras de negocio."),
  herramienta: z.string().nullable().describe("Herramienta que ejecuta el paso, o null cuando el paso es un enlace."),
  argumentos: z.record(z.string(), z.union([
    z.string(),
    z.number(),
    z.array(z.string()),
    z.record(z.string(), z.array(z.string().nullable())),
  ]))
    .describe("Argumentos listos para pasar a la herramienta; vacío cuando el paso es un enlace."),
  enlace: z.string().url().nullable().describe("Enlace al CRM cuando el paso es abrir el Hub; null en los demás."),
}).strict();

export const salidaDeConsultaDeMetrica = z.object({
  programa,
  metrica: z.enum(METRICAS_DE_LISTA).describe("Clave canónica o identificador de la métrica aceptado por la consulta."),
  periodo,
  filtros_aplicados: salidaDeFiltrosAplicados("Cohorte, SKU, closer, origen y cada filtro de la lista aplicados a la misma población del Hub, incluida la cohorte por defecto."),
  resumen: z.object({
    disponible: z.boolean().describe("Indica si la métrica se puede calcular con los datos disponibles."),
    total: z.number().describe("Cantidad total de filas que cumplen la métrica y los filtros."),
    entro_a_caja: z.array(campoPorMoneda("entro_a_caja", { unidad: "dinero", monedas: ["usd", "cop"] }))
      .describe("Entró a caja en toda la consulta, separado por moneda. Solo en la métrica de caja; vacío en las demás."),
    vendido: campoDeMetrica("vendido", { unidad: "dinero", monedas: ["usd"] }).nullable().describe(descripcionDeMetrica("vendido")),
    recaudado: campoDeMetrica("recaudado", { unidad: "dinero", monedas: ["usd"] }).nullable().describe(descripcionDeMetrica("recaudado")),
    por_cobrar: campoDeMetrica("por_cobrar", { unidad: "dinero", monedas: ["usd"] }).nullable().describe(descripcionDeMetrica("por_cobrar")),
    por_cobrar_hoy: campoDeMetrica("por_cobrar_hoy", { unidad: "dinero", monedas: ["usd"] }).nullable().describe("Saldo total por cobrar hoy de los negocios en Abonado, sumado en USD (no es Por cobrar de las ventas del periodo). Solo en la métrica Por cobrar hoy; null en las demás."),
    sin_saldo_calculable: z.number().int().nullable().describe("Solo en Por cobrar hoy: cuántos negocios en Abonado no tienen un saldo que se pueda calcular. Van aparte: no suman cero ni caen en un tramo, y no están en el total. Null en las demás."),
    foto_de_hoy: z.string().nullable().describe("Día de Bogotá (AAAA-MM-DD) al que corresponde la cifra cuando es una foto de hoy que el periodo no mueve; null en las métricas que sí dependen del periodo."),
    sobrepago: campoSobrepago.nullable().describe("Lo recaudado por encima de lo vendido; con él, Vendido = Recaudado + Por cobrar − Sobrepago. Null en las listas sin dinero de ventas."),
  }).strict().describe("Resumen de la métrica antes de paginar sus filas."),
  desgloses: z.object({
    por_responsable: z.array(lineaDeDesglose).describe("Totales agrupados por responsable; vacío en las métricas que no se atribuyen a un closer (las mismas que rechazan el filtro closer)."),
    por_etapa: z.array(lineaDeDesglose).describe("Totales agrupados por etapa de negocio."),
    por_antiguedad: z.array(lineaDeDesglose).describe("Totales agrupados por rango de antigüedad; en Compromisos verbales y Por cobrar hoy, por tramo de vencimiento."),
  }).strict().describe("Desgloses del mismo total; no son filas adicionales."),
  paginacion: z.object({
    pagina: z.number().int().describe("Número de la página devuelta."),
    filas_en_esta_pagina: z.number().int().describe("Cantidad de filas incluidas en esta respuesta."),
    hay_siguiente: z.boolean().describe("Indica si se puede pedir la página siguiente."),
  }).strict().describe("Estado de la paginación de las filas."),
  filas: z.array(fila).describe("Filas de esta página."),
  siguientes_pasos: z.array(siguientePaso).describe("Análisis que conviene ofrecer después de esta cifra, con los argumentos listos."),
  enlace: z.string().url().describe("Enlace al Hub del programa para verificar la consulta."),
}).strict();
