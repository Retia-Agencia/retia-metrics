/**
 * El vocabulario del Hub (ticket 374, ADR 0115 N4): UN nombre por cifra.
 * Cada métrica tiene clave, nombre corto (tarjetas, columnas), nombre largo (títulos, listas) y una línea
 * de definición (tooltip). Las pantallas del Hub y sus listas toman el rótulo de aquí, nunca de un literal.
 * Alineado con `docs/overview.md` §11 y `docs/metricas.md` (los rotulos visibles los fija el glosario del 397;
 * "Agendadas" aun no coincide con la tarjeta de citas por fecha de cita, H-27). "Monto" y "Contratado" no existen: se dice
 * Vendido, Recaudado, Por cobrar o Entró a caja, según la pregunta (369: las tres primeras sobre las mismas ventas).
 */
export type ClaveDeMetrica =
  | "registros" | "leads" | "deals_desde_completo" | "deals_desde_parcial"
  | "agendadas" | "citas" | "shows" | "show_por_cita" | "ventas_sobre_llamadas" | "ventas_sobre_citas" | "no_asistio"
  | "ventas" | "skus_vendidos" | "vendido" | "recaudado" | "por_cobrar" | "entro_a_caja" | "cupos_con_caja"
  | "comision" | "meta" | "esperado_a_hoy" | "faltan" | "por_dia_habil" | "proyeccion"
  // Hub › Hoy (378): los nombres que Mani pidió sin jerga. "Meta" queda solo para la plataforma de pauta.
  | "cupos_vendidos" | "objetivo_del_dia" | "objetivo_de_leads" | "leads_que_hacen_falta" | "llevamos"
  | "asistencia" | "show_sin_confirmar" | "cierre_de_ventas" | "cita_a_venta" | "citas_del_dia" | "citas_canceladas"
  | "citas_pendientes" | "citas_confirmadas" | "objetivo_semana" | "objetivo_mes" | "objetivo_cohorte"
  | "dias_del_ritmo" | "citas_minimas"
  | "presupuesto" | "agendas_dia" | "agendas_req" | "inversion_req" | "roas_proy"
  | "envios_sin_id" | "registros_sin_utm" | "ventas_sin_anuncio" | "embudo"
  | "ventas_por_escalon" | "escalera_sin_resultado" | "grupo_de_citas" | "con_show_y_vendidos_hoy"
  | "embudo_comercial" | "conversion_por_etapa" | "tiempo_en_etapa" | "dias_cita_a_pago"
  | "perdidos_por_motivo" | "ticket_perdido"
  | "deals_abiertos" | "deals_sin_dueno" | "descuento_promedio" | "descuento_promedio_porcentaje"
  | "realizadas_sin_grain" | "realizadas_sin_valor_vendido" | "realizadas_sin_grain_a_hoy" | "cierre_perdido_con_pagos" | "compromisos_verbales" | "por_cobrar_hoy" | "deals_por_dueno";

/**
 * Por qué la agenda del CRM y la de Meta pueden diferir (DA-4, Mani, 7-nov; ticket 353). UN texto para el semáforo, el
 * mensaje de horas y "Cómo se calcula": la cifra del CRM es la cita creada en el CRM (cada reagenda es otra cita);
 * la de Meta se muestra aparte y no se corrige contra la otra.
 */
export const EXPLICACION_AGENDA_CRM_VS_META =
  "La agenda del CRM es la cita creada en el CRM, y cada reagenda cuenta como otra cita. La de Meta se muestra aparte: llega con atraso y se la atribuye al anuncio que vio la persona, aunque agende o compre después con otro enlace. Por eso pueden diferir.";

export type EntradaDeVocabulario = { corto: string; largo: string; definicion: string };

export const VOCABULARIO: Record<ClaveDeMetrica, EntradaDeVocabulario> = {
  registros: { corto: "Envíos (completos y parciales)", largo: "Envíos del formulario: completos más parciales sin completar", definicion: "Formularios completos más los parciales de quien se fue a mitad y nunca lo completó; cada grupo tiene su cifra y su lista. No es la cifra de Pauta: allí se cuentan solo los completos (Registros completos)." },
  leads: { corto: "Leads", largo: "Leads (personas)", definicion: "Personas distintas del programa; la misma persona cuenta una vez." },
  deals_desde_completo: { corto: "Deals (completo)", largo: "Deals creados desde un formulario completo", definicion: "Oportunidades abiertas por un registro que terminó el formulario." },
  deals_desde_parcial: { corto: "Deals (parcial)", largo: "Deals creados desde un formulario parcial", definicion: "Oportunidades abiertas por un registro que dejó el formulario a medias." },
  agendadas: { corto: "Agendadas", largo: "Agendadas en el periodo", definicion: "Citas creadas en el periodo, vengan para cuando vengan." },
  citas: { corto: "Citas", largo: "Citas del periodo", definicion: "Citas cuya fecha cae en el periodo y no fueron canceladas ni reagendadas." },
  shows: { corto: "Realizadas", largo: "Citas realizadas en el periodo", definicion: "Citas ocurridas en las que se atendió la llamada." },
  citas_confirmadas: { corto: "Confirmadas", largo: "Citas confirmadas", definicion: "De las Citas del periodo, las que el closer marcó como confirmadas." },
  show_por_cita: { corto: "% de show por cita", largo: "% de show por cita", definicion: "Citas que ocurrieron ÷ citas vivas que ya debían ocurrir." },
  ventas_sobre_llamadas: { corto: "Ventas sobre llamadas", largo: "Ventas sobre llamadas", definicion: "Ventas del periodo ÷ llamadas realizadas del periodo." },
  ventas_sobre_citas: { corto: "Ventas sobre citas", largo: "Ventas sobre citas", definicion: "Ventas del periodo ÷ citas del periodo." },
  no_asistio: { corto: "No asistió", largo: "Citas a las que no asistieron", definicion: "Citas ocurridas sin llamada atendida." },
  ventas: { corto: "Ventas", largo: "Ventas del periodo", definicion: "Deals en Abonado o Completo; cada uno cuenta una vez, aunque compre varios cupos." },
  skus_vendidos: { corto: "SKUs vendidos", largo: "SKUs vendidos en el periodo", definicion: "Líneas vendidas; cada línea cuenta una vez y un deal puede aportar varias." },
  vendido: { corto: "Vendido", largo: "Valor vendido", definicion: "Suma del valor vendido que el closer escribió en cada venta." },
  recaudado: { corto: "Recaudado", largo: "Recaudado de lo vendido", definicion: "Lo abonado, a hoy, a las ventas elegidas, sin importar cuándo se abonó, menos lo devuelto." },
  por_cobrar: { corto: "Por cobrar", largo: "Por cobrar de lo vendido", definicion: "Lo vendido menos lo recaudado en las ventas elegidas; un sobrepago no resta deuda a otra venta." },
  cupos_con_caja: { corto: "Ventas con caja", largo: "Ventas con al menos un abono", definicion: "Ventas con al menos un abono vigente en el periodo; cada una cuenta una vez, el día de su primer abono del periodo, aunque abone varias veces." },
  entro_a_caja: { corto: "Entró a caja", largo: "Entró a caja", definicion: "Abonos vigentes con fecha en el periodo, de cualquier venta, menos las devoluciones vigentes con fecha en el periodo; por moneda y sin convertir." },
  comision: { corto: "Comisión", largo: "Comisión del closer", definicion: "Lo recaudado en el periodo por el porcentaje del closer, más su fijo mensual." },
  meta: { corto: "Objetivo", largo: "Objetivo de la cohorte", definicion: "Cupos que la empresa quiere vender en la cohorte." },
  esperado_a_hoy: { corto: "Esperado a hoy", largo: "Esperado a hoy", definicion: "Cupos que el objetivo pedía haber vendido a esta fecha." },
  faltan: { corto: "Faltan", largo: "Cupos que faltan", definicion: "Objetivo menos cupos vendidos de la cohorte." },
  por_dia_habil: { corto: "Por día hábil", largo: "Por día hábil que queda", definicion: "Cupos que faltan repartidos entre los días hábiles que quedan." },
  proyeccion: { corto: "Proyección", largo: "Proyección de la cohorte", definicion: "Cupos vendidos que se esperan al cierre si se mantiene el ritmo actual." },
  cupos_vendidos: { corto: "Cupos vendidos", largo: "Cupos vendidos hoy", definicion: "Puestos vendidos hoy de los SKUs que cuentan como cupo; quien compra cinco suma cinco." },
  objetivo_del_dia: { corto: "Objetivo del día", largo: "Objetivo de cupos del día", definicion: "Cupos que hay que vender hoy para ir al ritmo del objetivo del mes." },
  objetivo_de_leads: { corto: "Objetivo de leads", largo: "Objetivo de leads por día", definicion: "Leads por día que el programa se propuso conseguir; lo escribe una persona, no se calcula." },
  leads_que_hacen_falta: { corto: "Leads que hacen falta", largo: "Leads que hacen falta por día", definicion: "Cuántos leads por día se necesitan para llegar al objetivo de cupos, con las tasas que se miden hoy; se calcula, no se escribe." },
  llevamos: { corto: "Llevamos", largo: "Llevamos a hoy", definicion: "Lo acumulado desde que empezó el periodo hasta hoy." },
  asistencia: { corto: "Personas que asistieron", largo: "Personas que asistieron", definicion: "De las citas que ya debían ocurrir, cuántas se realizaron." },
  show_sin_confirmar: { corto: "Se conectó sin confirmar", largo: "Se conectó sin confirmar", definicion: "De las citas sin confirmación oportuna, cuántas se realizaron." },
  cierre_de_ventas: { corto: "Compraron tras asistir", largo: "Compraron tras asistir", definicion: "De las citas realizadas, cuántas terminaron en venta." },
  cita_a_venta: { corto: "Personas con cita que compraron", largo: "Personas con cita que compraron", definicion: "De las personas que agendaron cita en el periodo, cuántas terminaron en venta." },
  citas_del_dia: { corto: "Citas del día", largo: "Citas del día", definicion: "Citas con fecha de hoy, sin las canceladas." },
  citas_canceladas: { corto: "Canceladas", largo: "Citas canceladas", definicion: "Citas de hoy que se cancelaron; no cuentan para la asistencia." },
  citas_pendientes: { corto: "Sin resultado", largo: "Citas sin resultado", definicion: "Citas cuya hora ya pasó y el closer no marcó cómo terminaron." },
  objetivo_semana: { corto: "Objetivo de la semana", largo: "Objetivo de cupos de la semana", definicion: "Parte del objetivo del mes que toca vender esta semana." },
  objetivo_mes: { corto: "Objetivo del mes", largo: "Objetivo de cupos del mes", definicion: "Cupos que la empresa quiere vender en el mes." },
  objetivo_cohorte: { corto: "Objetivo de la cohorte", largo: "Objetivo de cupos de la cohorte", definicion: "Cupos que la empresa quiere vender en toda la cohorte." },
  dias_del_ritmo: { corto: "Días para medir el ritmo", largo: "Días hábiles para medir el ritmo", definicion: "Cuántos días hábiles hacia atrás se miran para medir qué tan rápido se vende y cuántos leads se vuelven cita. Ejemplo: con 10, se miran las dos últimas semanas." },
  citas_minimas: { corto: "Mínimo para confiar en una tasa", largo: "Mínimo de personas para confiar en una tasa", definicion: "El % de asistencia necesita al menos este número de personas con cita atendida o no asistida, y el % de cierre este número de asistentes. Con menos, se usa la cohorte anterior o no se calcula. Ejemplo: con 20, una cohorte con 12 asistentes todavía no sirve." },
  presupuesto: { corto: "Presupuesto usado", largo: "Presupuesto usado", definicion: "Parte de la inversión planeada para la cohorte que ya se gastó." },
  agendas_dia: { corto: "Agendas por día", largo: "Agendas por día hábil", definicion: "Citas reservadas por día hábil transcurrido de la cohorte." },
  agendas_req: { corto: "Agendas por día necesarias", largo: "Agendas por día necesarias", definicion: "Citas por día que hacen falta para llegar al objetivo." },
  inversion_req: { corto: "Inversión por día necesaria", largo: "Inversión por día necesaria", definicion: "Inversión diaria necesaria para conseguir las agendas requeridas." },
  roas_proy: { corto: "ROAS proyectado", largo: "ROAS proyectado", definicion: "ROAS esperado cuando terminen las citas de pauta pendientes." },
  envios_sin_id: { corto: "Registros completos de pauta sin anuncio", largo: "Registros completos de pauta sin anuncio identificado", definicion: "Registros completos de pauta en los que no se sabe qué anuncio trajo a la persona." },
  registros_sin_utm: { corto: "Registros completos sin origen", largo: "Registros completos sin origen", definicion: "Registros completos cuyo enlace no dijo de dónde llegaron." },
  ventas_sin_anuncio: { corto: "Ventas sin anuncio identificado", largo: "Ventas sin anuncio identificado", definicion: "Ventas de pauta en las que no se sabe qué anuncio trajo a la persona." },
  embudo: { corto: "Paso del formulario", largo: "Paso del formulario", definicion: "Personas que llegaron a un paso del formulario." },
  ventas_por_escalon: { corto: "Ventas por escalón", largo: "Ventas por escalón", definicion: "Distribución de los deals entre los siete escalones de la conversión." },
  escalera_sin_resultado: { corto: "Cita pasada sin resultado", largo: "Cita pasada sin resultado en la escalera", definicion: "Deals no vendidos con una cita pasada que sigue sin resultado; es una marca aparte del escalón." },
  grupo_de_citas: { corto: "Grupo de citas", largo: "Grupo de citas", definicion: "Deals vigentes con al menos una cita que ya debía ocurrir en el periodo." },
  con_show_y_vendidos_hoy: { corto: "Con show y vendidos hoy", largo: "Con show y vendidos hoy", definicion: "Deals del grupo de citas que tuvieron show y hoy están vendidos." },
  embudo_comercial: { corto: "Embudo comercial", largo: "Embudo comercial", definicion: "Deals creados en el periodo que llegaron a cada paso: agendar, tener la llamada y comprar." },
  conversion_por_etapa: { corto: "Conversión por etapa", largo: "Conversión por etapa", definicion: "Deals que pasaron, siguen o se perdieron en cada etapa." },
  tiempo_en_etapa: { corto: "Días en la etapa", largo: "Días en la etapa", definicion: "Mediana de días hábiles que los deals pasan en una etapa." },
  dias_cita_a_pago: { corto: "Días de la cita al pago", largo: "Días de la cita al pago", definicion: "Mediana de días hábiles entre la cita atendida y el primer abono." },
  perdidos_por_motivo: { corto: "Perdidos por motivo", largo: "Perdidos por motivo", definicion: "Deals cerrados como perdidos en el periodo, agrupados por motivo." },
  ticket_perdido: { corto: "Ticket perdido", largo: "Ticket perdido", definicion: "Precio de lista de los deals perdidos, en dólares." },
  deals_abiertos: { corto: "Deals abiertos", largo: "Deals abiertos en la etapa", definicion: "Deals que siguen abiertos en cada etapa del embudo." },
  deals_sin_dueno: { corto: "Deals sin dueño", largo: "Deals abiertos sin dueño", definicion: "Deals abiertos que no tienen una persona responsable." },
  descuento_promedio: { corto: "Descuento promedio", largo: "Descuento promedio en USD", definicion: "Promedio del ticket de la cohorte menos el valor vendido, en dólares." },
  realizadas_sin_grain: { corto: "Realizadas sin Grain", largo: "Realizadas sin Grain en el periodo", definicion: "Citas realizadas del periodo cuya llamada no tiene pegado el enlace de la grabación." },
  realizadas_sin_valor_vendido: { corto: "Realizadas sin valor vendido", largo: "Realizadas sin valor vendido, a hoy", definicion: "Deals con la llamada realizada que están en una etapa que exige el valor vendido y lo tienen en cero o vacío." },
  realizadas_sin_grain_a_hoy: { corto: "Realizadas sin Grain a hoy", largo: "Realizadas sin Grain, a hoy", definicion: "Deals con la llamada realizada que tienen al menos una llamada vigente sin enlace de grabación." },
  cierre_perdido_con_pagos: { corto: "Cierre perdido con pagos", largo: "Cierre perdido con pagos registrados", definicion: "Negocios en Cierre perdido que aun así conservan un abono vigente: plata cobrada sobre una venta perdida." },
  compromisos_verbales: { corto: "Compromisos verbales", largo: "Compromisos verbales por vencimiento, a hoy", definicion: "Negocios en Compromiso verbal, por la fecha límite de pago que pactó el closer: vencidos, de hoy, de los próximos 7 días, más adelante y sin fecha. Foto de hoy." },
  por_cobrar_hoy: { corto: "Por cobrar hoy", largo: "Por cobrar hoy, por antigüedad", definicion: "Saldo en USD de los negocios en Abonado, por lo que se pasó su fecha de pago: al día, vencido de 1 a 7 días, de 8 a 30, más de 30 y sin fecha. Foto de hoy; no es Por cobrar de las ventas del periodo." },
  deals_por_dueno: { corto: "Deals por dueño", largo: "Deals creados, por dueño de hoy", definicion: "Los deals creados en el periodo, repartidos por el dueño que tienen hoy. Los que no tienen dueño van en su propio grupo, «Sin dueño». Suman lo mismo que Deals creados." },
  descuento_promedio_porcentaje: { corto: "% de descuento promedio", largo: "Descuento promedio en porcentaje", definicion: "Promedio del descuento de cada venta como porcentaje de su ticket." },
};

/** Nombres nuevos de la tabla semanal de Paid Media (412 B), aún fuera del registro tipado de conceptos. */
export const VOCABULARIO_PAUTA_SEMANAL = {
  inversion: "Inversión",
  // 417: «Inversión sugerida» y «Diferencia vs plan» del Excel de Paid Media; el plan lo carga Pauta por cuenta y tramo de fechas.
  inversion_planeada: "Inversión planeada",
  diferencia_plan: "Diferencia contra el plan",
  agendas_meta: "Agendas según Meta",
  costo_agenda_crm: "Costo por agenda",
  costo_agenda_meta: "Costo por agenda (según Meta)",
  cac: "Costo por venta",
  roas: "ROAS",
  // D-2 (18-nov): el numerador del ROAS con nombre propio. «Vendido de esta cohorte de registro» lo aprobó Mani; el de ventas es su gemelo (propuesto).
  vendido_cohorte: "Vendido de esta cohorte de registro",
  ventas_cohorte: "Ventas de esta cohorte de registro",
  gasto: "Gasto",
  pct_no_asistio: "% no asistió",
  /** Pauta cuenta solo formularios completos (lo que cuentan Meta y el Excel): otra pregunta que «Envíos». */
  envios: "Registros completos",
  profit: "Profit",
  cpm: "CPM",
  ctr: "CTR",
  llegada_landing: "Llegada a la landing",
  conversion_landing: "Conversión de la landing",
  frecuencia: "Frecuencia",
  otras_campaignas: "Otras campañas",
} as const;

/**
 * Las claves de la tabla semanal de Pauta que son un CONCEPTO propio con ficha en el registro (403 F2). Viven en su
 * vocabulario (`VOCABULARIO_PAUTA_SEMANAL`) y no en `ClaveDeMetrica`: el Hub no las muestra, la Pauta sí. `gasto`,
 * `envios`, `pct_no_asistio` y `otras_campaignas` no son conceptos aparte (son una suma, otro concepto o un desglose).
 */
type ClaveDePauta =
  | "inversion" | "inversion_planeada" | "diferencia_plan" | "agendas_meta" | "costo_agenda_crm" | "costo_agenda_meta" | "cac" | "roas" | "profit" | "vendido_cohorte" | "ventas_cohorte"
  | "cpm" | "ctr" | "llegada_landing" | "conversion_landing" | "frecuencia";

/** Toda clave que puede tener ficha: las del Hub y las de Pauta. Los nombres no se solapan (lo vigila el test del registro). */
export type ClaveDeConcepto = ClaveDeMetrica | ClaveDePauta;

/** El nombre corto de cualquier concepto registrable, del vocabulario que le toca. */
export function nombreDeConcepto(clave: ClaveDeConcepto): string {
  return clave in VOCABULARIO ? VOCABULARIO[clave as ClaveDeMetrica].corto : VOCABULARIO_PAUTA_SEMANAL[clave as ClaveDePauta];
}

export const UNIVERSO_PAUTA = "solo Paid";
export const UNIVERSO_COMERCIAL = "todas las áreas";

/** "Meta" sola es ambigua (pauta, empresa, objetivo): en pantalla es siempre Objetivo, y Meta solo la plataforma. */
export const PLATAFORMA_DE_PAUTA = "Meta";

export function nombreCorto(clave: ClaveDeMetrica): string { return VOCABULARIO[clave].corto; }
export function nombreLargo(clave: ClaveDeMetrica): string { return VOCABULARIO[clave].largo; }
export function definicion(clave: ClaveDeMetrica): string { return VOCABULARIO[clave].definicion; }

/** Los títulos de las listas del Hub: ninguna ruta vuelve a nombrar una cifra por su cuenta. */
export const TITULOS_DE_LISTA = {
  caja: nombreLargo("entro_a_caja"),
  agendas: nombreLargo("citas"),
  canceladas: nombreLargo("citas_canceladas"),
  shows: nombreLargo("shows"),
  no_shows: nombreLargo("no_asistio"),
  shows_sin_grain: "Realizadas sin Grain",
  cierres: nombreLargo("ventas"),
  skus_vendidos: nombreLargo("skus_vendidos"),
  cortesias: "Cortesías",
  leads: nombreLargo("leads"),
  deals_creados: "Deals creados",
  deals_que_agendaron: "Deals que agendaron",
  deals_desde_completo: nombreLargo("deals_desde_completo"),
  deals_desde_parcial: nombreLargo("deals_desde_parcial"),
  completos_que_agendaron: "Deals de un formulario completo que agendaron",
  parciales_que_agendaron: "Deals de un parcial que agendaron",
  agendas_creadas: nombreLargo("agendadas"),
  registros: nombreLargo("registros"),
  citas_debidas: "Citas que ya debían ocurrir",
  citas_sin_marcar: "Citas sin resultado marcado",
  agendas_futuras: "Citas futuras",
  contratado: nombreLargo("vendido"),
  sin_resultado: nombreLargo("citas_pendientes"),
  atendidos_sin_valor: "Realizadas sin valor vendido",
  atendidos_sin_grain: "Realizadas sin Grain",
  perdidos_con_pagos: "Cierre perdido con pagos registrados",
  compromisos_verbales: nombreLargo("compromisos_verbales"),
  por_cobrar_hoy: nombreLargo("por_cobrar_hoy"),
  deals_por_dueno: nombreLargo("deals_por_dueno"),
  grupo_citas: "Deals con cita ocurrida (grupo de las tasas)",
  grupo_shows: "Realizadas del grupo con cita",
  grupo_vendidos: "Vendidas del grupo con cita",
  grupo_sin_show: "No asistieron del grupo con cita",
  grupo_pendientes: "Citas pasadas sin resultado",
  embudo_comercial_creados: "Deals creados",
  embudo_comercial_agendaron: "Deals que agendaron",
  embudo_comercial_shows: "Deals con cita realizada",
  embudo_comercial_compraron: "Deals que compraron",
  etapa_entraron: "Entraron al embudo",
  etapa_paso: "Llegaron al paso",
  etapa_siguen: "Siguen aquí",
  etapa_perdidos: "Se perdieron aquí",
  etapa_otros: "Tomaron otro camino",
  etapa_tiempo: "Salieron de la etapa",
  etapa_abiertos: "Abiertos en la etapa",
  etapa_sin_dueno: "Abiertos sin dueño",
  no_agendaron: "No agendaron",
  escalera: "Ventas por escalón",
  pauta_meta: "Pauta por anuncio",
} as const;

/**
 * La columna propia de una lista que no es de ventas, según la métrica que la abrió (nunca "Monto"). Null: esa lista no
 * trae dato para la columna y no se pinta. Antes toda lista de deals, citas o leads mostraba «Vendido —» en cada fila.
 */
export function columnaDeImporte(metrica: string): string | null {
  if (metrica === "caja") return "Abono";
  if (metrica === "por_cobrar_hoy") return "Por cobrar";
  // Cada fila de SKUs vendidos es una línea: su dato es qué SKU se vendió, no un importe.
  if (metrica === "skus_vendidos") return "SKU";
  return null;
}

/** Palabras que ninguna cadena visible del Hub puede traer; las caza `tests/hub-vocabulario-guardian.test.ts`. */
export const JERGA_PROHIBIDA_EN_EL_HUB = [
  "Monto", "Contratado", "utm_", "macro", "periodo A", "periodo B",
  // 378: "Meta" sola es ambigua; en pantalla es Objetivo. Estas frases son las que ya se corrigieron.
  "Meta del", "Meta de la", "Meta de leads", "Meta de cupos", "Cumplimiento a la fecha", "Necesarios para llegar",
] as const;
