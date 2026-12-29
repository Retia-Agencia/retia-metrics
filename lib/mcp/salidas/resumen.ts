import { z } from "zod";
import type { RazonConCobertura } from "@/lib/cobertura";
import { cajaConMonedaDelPrograma } from "@/lib/queries/dashboard";
import type { VistaDelDashboard } from "@/lib/queries/vista-dashboard";
import type { FilaPautaSemanal } from "@/lib/queries/hechos/pauta-semanal";
import type { VistaDeEscalera } from "@/lib/queries/vista-escalera";
import type { ProyeccionDeCohorte } from "@/lib/queries/proyeccion";
import { notaDeTasaSobreCien } from "@/lib/queries/hechos/pauta-semanal";
import type { FiltroAplicado } from "@/lib/queries/resolver-filtros";
import type { CumplimientoDeCohorteLeido } from "@/lib/metas/cumplimiento-de-cohorte";
import type { DesglosePorSku } from "@/lib/metas/desglose-por-sku";
import type { ProyeccionDeRoas } from "@/lib/queries/proyeccion-roas";
import type { CifrasDelDia, CoberturaDeTasa } from "@/lib/hub/cifras-de-comercial";
import { campoDeMetrica, campoDeTasa, campoPorMoneda, campoSobrepago, criterioDeCloserDeCifras, descripcionDeMetrica } from "./campos";
import { salidaDeFiltrosAplicados } from "./filtros-aplicados";
import { TIPOS_DE_CITA, type TipoDeCita } from "@/lib/deals/tipo-de-cita";
import type { ConteosPorTipoDeCita } from "@/lib/queries/tipo-de-cita";

const programa = z.object({
  nombre: z.string().describe("Nombre legible del programa."),
  slug: z.string().describe("Identificador opaco del programa usado en sus enlaces."),
}).strict().describe("Programa al que pertenecen todas las cifras.");
const periodo = z.object({
  desde: z.string().describe("Primer día incluido, en Bogotá, con formato AAAA-MM-DD."),
  hasta: z.string().describe("Último día incluido, en Bogotá, con formato AAAA-MM-DD."),
}).strict().describe("Periodo de las cifras, en días de Bogotá.");
const numeroNulo = (descripcion: string) => z.number().nullable().describe(`${descripcion}; null significa que no se puede calcular.`);
const partesDeTasa = z.tuple([z.number(), z.number()]).describe("Partes de la tasa en orden: numerador y denominador.");
const coberturaDeTasaDelDia = z.object({
  estado: z.enum(["ok", "parcial", "sin_dato"]).describe("ok: completa; parcial: faltan resultados o el periodo sigue; sin_dato: no se puede calcular."),
  razon: z.string().nullable().describe("Por qué es parcial o no se puede calcular; null cuando es ok."),
}).strict().describe("Cobertura de la tasa con la misma forma que la de Pauta: estado y razón.");
const celdaDePauta = z.object({
  clave: z.string().describe("Clave canónica devuelta por la tabla semanal de Pauta."),
  nombre: z.string().describe("Nombre legible de la fila de Pauta, con el prefijo «Paid ·»: no es la cifra del mismo nombre del bloque principal."),
  unidad: z.enum(["COP", "USD", "conteo", "razon", "porcentaje"]).describe("Unidad original de la fila, sin conversiones."),
  valor: numeroNulo("Valor de la columna Total para el periodo"),
  cobertura: z.object({
    estado: z.enum(["ok", "parcial", "sin_dato"]).describe("Estado de cobertura calculado por Pauta."),
    razon: z.string().nullable().describe("Razón de cobertura parcial o ausencia de dato; null cuando no aplica."),
  }).strict().describe("Cobertura de la cifra según la tabla semanal de Pauta."),
  partes: z.tuple([z.number().nullable(), z.number().nullable()]).readonly().nullable().describe("Numerador y denominador de una tasa de Pauta; null en las filas que no son tasa."),
  nota: z.string().nullable().describe("Aclaración de la celda que no es falta de datos (por ejemplo, por qué una tasa pasa de 100 %); null si no hay."),
}).strict().describe("Fila Total de la tabla semanal de Pauta.");
const notaDeTasa = z.string().nullable().describe("Por qué la tasa pasa de 100 % cuando pasa (las ventas cuentan por su fecha y pueden venir de llamadas o citas de periodos anteriores); null si no.");
const rotulo = (descripcion: string) => z.string().describe(descripcion);
/** Una tasa del grupo de citas con su base, como en `mis_cifras`: sin ella, «0 % de 1 persona» se lee como «sin citas». */
const campoDeTasaDelGrupo = (clave: Parameters<typeof campoDeTasa>[0]) => campoDeTasa(clave).extend({
  base: z.number().int().describe("Casos con dato que sostienen la razón; 0 con valor null es una base vacía."),
  unidad_de_la_base: z.literal("deals").describe("La base cuenta deals con cita ocurrida y con resultado en el periodo (en el cierre, los que tuvieron show), no citas. Una cita cancelada entra en ella (ADR 0079) aunque no cuente en citas: por eso la base puede ser 1 con citas en 0."),
  motivo: z.string().nullable().describe("Razón por la que no se puede calcular o por la que es parcial; null si no hay nada que aclarar."),
}).describe(descripcionDeMetrica(clave));

export const salidaDeResumen = z.object({
  programa,
  enlace: z.string().url().describe("Enlace al Hub del programa para verificar las cifras."),
  periodo,
  filtros_aplicados: salidaDeFiltrosAplicados("Filtros de la barra del Hub, incluida la cohorte por defecto. Cada filtro dice en no_aplica_a los bloques que no alcanza; el de closer dice además a quién se atribuye cada cifra."),
  cifras: z.object({
    ventas: campoDeMetrica("ventas", { unidad: "deals", monedas: [] }),
    skus_vendidos: campoDeMetrica("skus_vendidos", { unidad: "lineas", monedas: [] }),
    vendido: campoDeMetrica("vendido", { unidad: "dinero", monedas: ["usd"] }),
    recaudado: campoDeMetrica("recaudado", { unidad: "dinero", monedas: ["usd"] }),
    por_cobrar: campoDeMetrica("por_cobrar", { unidad: "dinero", monedas: ["usd"] }),
    sobrepago: campoSobrepago,
    citas: campoDeMetrica("citas", { unidad: "citas", monedas: [] }),
    citas_confirmadas: campoDeMetrica("citas_confirmadas", { unidad: "citas", monedas: [] }),
    shows: campoDeMetrica("shows", { unidad: "citas", monedas: [] }),
    realizadas: campoDeMetrica("shows", { unidad: "citas", monedas: [] })
      .describe("Mismo valor que `shows` (Llamadas realizadas), con el nombre de la tasa «% de show»; se conserva por compatibilidad: usa `shows`."),
  }).strict().describe("Cifras principales del periodo, nombradas con el vocabulario del negocio."),
  entro_a_caja: z.array(campoPorMoneda("entro_a_caja", { unidad: "dinero", monedas: ["usd", "cop"] })).describe("Totales que entraron a caja en el periodo, separados por moneda."),
  por_tipo_de_cita: z.array(z.object({
    tipo: z.enum(Object.keys(TIPOS_DE_CITA) as [TipoDeCita, ...TipoDeCita[]]).describe("Valor estable del tipo de cita."),
    nombre: z.string().describe("Nombre legible del tipo."),
    citas: z.number().int().describe("Citas de este tipo."),
  }).strict()).describe("La misma tabla de tipos de cita de Comercial; las Citas suman la cifra principal. El tipo de cita solo clasifica Citas: cómo cierran las ventas lo dice el grupo de cierre (escalera)."),
  tasas: z.object({
    asistencia: campoDeTasaDelGrupo("asistencia"),
    cierre_de_ventas: campoDeTasaDelGrupo("cierre_de_ventas"),
    cita_a_venta: campoDeTasaDelGrupo("cita_a_venta"),
    show_sin_confirmar: campoDeTasaDelGrupo("show_sin_confirmar"),
    show_por_cita: campoDeTasa("show_por_cita").extend({ partes: partesDeTasa, cobertura_detalle: coberturaDeTasaDelDia }).describe(descripcionDeMetrica("show_por_cita")),
    ventas_sobre_llamadas: campoDeTasa("ventas_sobre_llamadas").extend({ partes: partesDeTasa, cobertura_detalle: coberturaDeTasaDelDia, nota: notaDeTasa }).describe(descripcionDeMetrica("ventas_sobre_llamadas")),
    ventas_sobre_citas: campoDeTasa("ventas_sobre_citas").extend({ partes: partesDeTasa, cobertura_detalle: coberturaDeTasaDelDia, nota: notaDeTasa }).describe(descripcionDeMetrica("ventas_sobre_citas")),
  }).strict().describe("Tasas del periodo con su cobertura."),
  pauta: z.array(celdaDePauta).describe("Columna Total de la tabla semanal de Pauta para el mismo periodo y cohorte: cuenta SOLO lo que llegó por Paid, así que sus Ventas, Facturación, % de show y tasas no son las del bloque principal aunque se llamen igual. No aplica closer ni SKU."),
  perdidos: z.array(z.object({
    motivo: z.string().describe("Motivo vigente de cierre perdido."),
    deals: z.number().int().describe("Deals perdidos con este motivo."),
    ticket_perdido_usd: z.number().describe("Suma del ticket perdido, en USD."),
    deals_sin_ticket: z.number().int().describe("Deals del motivo cuyo ticket no se puede calcular."),
  }).strict().describe("Pérdidas agrupadas por motivo.")).describe("Pérdidas del mismo embudo y filtros que muestra Comercial."),
  dias_cita_a_pago: z.object({
    pago_rapido: numeroNulo("Mediana de días hábiles entre la cita y el primer abono para pago rápido"),
    pago_despues: numeroNulo("Mediana de días hábiles entre la cita y el primer abono para pago después"),
    unidad: z.literal("dias_habiles").describe("Unidad de las dos medianas."),
  }).strict().describe("Medianas de cita a pago calculadas por la escalera de Comercial."),
  norte: z.object({
    cohorte: z.object({
      rotulo: z.string().describe("Aviso de que esta cohorte es la activa de HOY, aunque el periodo pedido sea otro."),
      meta: z.number().describe("Meta de cupos declarada para la cohorte activa."),
      vendidos: z.number().describe("Cupos vendidos acumulados de la cohorte activa."),
      faltan: z.number().describe("Cupos que faltan para la meta de la cohorte."),
      ventana: z.object({
        esperado: z.number().describe("Cupos esperados a hoy dentro de la ventana de ventas."),
        meta_dinamica: z.number().describe("Objetivo del día calculado por el Hub."),
        meta_lineal: z.number().describe("Ritmo lineal diario de la meta de la cohorte."),
        habiles_restantes: z.number().int().describe("Días hábiles restantes de la ventana."),
      }).strict().nullable().describe("Ventana de venta; null cuando la cohorte no tiene fechas completas."),
    }).strict().nullable().describe("Cifras directas de la cohorte activa; null cuando no hay cohorte activa."),
    desglose_por_sku: z.array(z.object({
      sku: z.string().describe("Nombre del SKU que cuenta como cupo."),
      meta: numeroNulo("Meta de cupos del SKU (sus metas suman la meta de la cohorte activa)"),
      vendidos: z.number().int().describe("Cupos vendidos de este SKU (uno por línea), acumulados hasta hoy."),
      faltan: numeroNulo("Cupos que le faltan al SKU para su meta"),
      esperado: numeroNulo("Cupos esperados a hoy dentro de la ventana de ventas del SKU"),
      por_dia_habil: numeroNulo("Cupos por día hábil que le quedan al SKU hasta su cierre de ventas"),
      proyeccion: z.object({
        valor: numeroNulo("Cupos proyectados al cierre de ventas del SKU con su propio ritmo"),
        razon: z.string().nullable().describe("Razón cuando la proyección del SKU no se puede calcular."),
      }).strict().describe("Proyección del SKU: sus cupos vendidos más su ritmo por los días hábiles que le quedan."),
      ventana: z.object({
        inicio: z.string().nullable().describe("Primer día de venta del SKU, AAAA-MM-DD en Bogotá."),
        cierre: z.string().nullable().describe("Último día de venta del SKU, AAAA-MM-DD en Bogotá."),
      }).strict().describe("Ventana de ventas del SKU con la que se miden su esperado, su ritmo y su proyección."),
    }).strict()).nullable().describe("Avance de cada SKU con cupo de la cohorte activa, el mismo desglose que muestra el Hub; null cuando la cohorte tiene menos de dos SKUs con cupo o no hay cohorte activa."),
    metas_del_mes: z.object({
      rotulo: z.string().describe("Aviso de que estas metas son del MES EN CURSO, aunque el periodo pedido sea otro (D-8)."),
      mes_en_curso: z.string().describe("El mes al que pertenecen estas metas, AAAA-MM en Bogotá."),
      meta_cupos: z.number().describe("Objetivo de cupos del mes."),
      meta_usd: z.number().nullable().describe("Objetivo monetario del mes, en USD; null si la cohorte no tiene precio."),
      vendidos: z.number().describe("Cupos vendidos acumulados del mes."),
      esperado: z.number().describe("Cupos esperados a hoy para el mes."),
      deuda: z.number().describe("Cupos de atraso frente a lo esperado del mes."),
      objetivo_semana: numeroNulo("Objetivo compensado de la semana"),
      por_dia_habil: numeroNulo("Cupos diarios requeridos para compensar la cohorte activa"),
    }).strict().describe("Metas del mes ya calculadas por la vista del Hub."),
  }).strict().describe("Cifras de norte disponibles directamente en VistaDelDashboard, sin recalcularlas."),
  cifras_derivadas: z.object({
    comision: z.object({
      total_usd: numeroNulo("Comisión por pagar de lo que entró a caja en el periodo: variable más fijo en USD"),
      detalle: z.object({
        variable_usd: numeroNulo("La parte variable: lo recaudado por el porcentaje de cada closer, en USD"),
        fijo_usd: z.number().describe("Fijos mensuales causados en el periodo, en USD. Cero con cohorte, SKU o canal elegidos: el fijo no se reparte."),
        fijo_cop: z.number().describe("Fijos mensuales causados en el periodo, en COP. No están en total_usd ni se convierten."),
        recaudado_sin_regla_usd: z.number().describe("Recaudado de closers sin regla de comisión para ese mes: no suma comisión hasta que gerencia la fije."),
        recaudado_sin_dueno_usd: z.number().describe("Recaudado de deals sin dueño: no le paga a nadie."),
        lineas_en_otra_moneda: z.number().int().describe("Líneas cobradas en otra moneda: no se convierten ni suman."),
      }).strict().nullable().describe("De qué se compone el total. null si tu rol no audita la comisión del equipo."),
    }).strict().describe("La comisión del equipo, la misma de Hub, Dinero."),
    descuento: z.object({
      promedio_usd: numeroNulo("Descuento promedio por venta, en USD"),
      promedio_porcentaje: numeroNulo("Descuento promedio como porcentaje"),
      ventas: z.number().int().describe("Ventas que participan en el promedio de descuento."),
    }).strict().describe("Descuentos calculados por la vista del Hub."),
    leads: z.object({
      total: numeroNulo("Personas deduplicadas por correo en el periodo"),
      objetivo_por_dia: numeroNulo("Objetivo declarado de leads por día"),
      objetivo_del_rango: numeroNulo("Objetivo de leads para el rango"),
      razon: z.string().nullable().describe("Por qué el total es null; null cuando hay total."),
    }).strict().describe("Leads y sus objetivos ya calculados por la vista del Hub."),
  }).strict().describe("Cifras ya derivadas por VistaDelDashboard; el MCP no repite sus fórmulas."),
  proyeccion: z.object({
    rotulo: rotulo("Aviso de que este bloque (salvo roas_proy) es de la cohorte activa a hoy, no del periodo ni de la cohorte, el closer o el SKU pedidos."),
    cohorte: z.string().nullable().describe("Código de la cohorte activa de la que salen las proyecciones; null si no hay cohorte activa con fechas de venta."),
    conversion: z.object({
      origen: z.enum(["objetivo_cohorte", "cohorte_anterior", "cohorte_en_curso", "sin_conversion"]).describe("De dónde sale la conversión: el objetivo agenda a venta declarado en la cohorte, la medición de la cohorte anterior o la de la cohorte en curso, o ninguna."),
      cohorte: z.string().nullable().describe("Cohorte de la que se midió la conversión; null con objetivo declarado o sin conversión."),
      objetivo_agenda_a_venta: numeroNulo("Objetivo agenda a venta declarado; cuando existe, manda sobre las tasas medidas"),
      show: numeroNulo("% de show medido que usa la proyección"),
      cierre: numeroNulo("% de cierre medido que usa la proyección"),
      agendas_por_registro: numeroNulo("Agendadas por cada lead que entró en la ventana del ritmo"),
    }).strict().describe("Supuestos de leads_que_hacen_falta: ventas requeridas ÷ conversión = agendas requeridas, ÷ agendas por registro = leads. No es el objetivo de leads del programa (cifras_derivadas.leads.objetivo_por_dia), que es una meta declarada."),
    dias_del_ritmo: z.object({
      valor: z.number().int().describe("Días hábiles escogidos para medir el ritmo."),
      unidad: z.literal("dias_habiles").describe("Unidad de la ventana de ritmo."),
    }).strict().describe("Ventana de ritmo usada por la proyección del Hub."),
    citas_minimas: z.object({
      valor: z.number().int().describe("Muestra mínima configurada para confiar en las tasas."),
      unidad: z.literal("personas").describe("Unidad de la muestra mínima."),
    }).strict().describe("Muestra mínima usada por la proyección del Hub."),
    ventas: z.object({
      valor: numeroNulo("Ventas proyectadas al cierre de la cohorte"),
      razon: z.string().nullable().describe("Razón cuando la proyección no se puede calcular."),
      unidad: z.literal("cupos").describe("Unidad de la proyección: cupos vendidos."),
    }).strict().describe("Proyección de cierre calculada por Planeación."),
    leads_que_hacen_falta: z.object({
      valor: numeroNulo("Leads requeridos por día"),
      razon: z.string().nullable().describe("Razón cuando los leads requeridos no se pueden calcular."),
      unidad: z.literal("personas_por_dia_habil").describe("Unidad de los leads requeridos."),
    }).strict().describe("Necesidad diaria de leads calculada por Planeación."),
    presupuesto: z.object({
      valor: numeroNulo("Presupuesto consumido"),
      meta: numeroNulo("Presupuesto total declarado"),
      razon: z.string().nullable().describe("Razón cuando no hay presupuesto calculable."),
      unidad: z.literal("dinero").describe("Unidad del presupuesto."),
      moneda: z.literal("COP").describe("Moneda del presupuesto, sin conversiones."),
    }).strict().describe("Presupuesto de la cohorte calculado por Cumplimiento."),
    agendas_dia: z.object({
      valor: numeroNulo("Agendas por día hábil"),
      razon: z.string().nullable().describe("Razón cuando el promedio no se puede calcular."),
      unidad: z.literal("citas_por_dia_habil").describe("Unidad del promedio de agendas."),
    }).strict().describe("Ritmo real de agendas calculado por Cumplimiento."),
    agendas_req: z.object({
      valor: numeroNulo("Agendas por día necesarias"),
      razon: z.string().nullable().describe("Razón cuando las agendas requeridas no se pueden calcular."),
      unidad: z.literal("citas_por_dia_habil").describe("Unidad de las agendas requeridas."),
    }).strict().describe("Agendas por día necesarias, calculadas por Cumplimiento."),
    inversion_req: z.object({
      valor: numeroNulo("Inversión requerida por día"),
      razon: z.string().nullable().describe("Razón cuando la inversión requerida no se puede calcular."),
      unidad: z.literal("dinero_por_dia_habil").describe("Unidad de la inversión requerida."),
      moneda: z.literal("COP").describe("Moneda de la inversión requerida, sin conversiones."),
    }).strict().describe("Inversión diaria requerida calculada por Cumplimiento."),
    roas_proy: z.object({
      valor: numeroNulo("ROAS proyectado al terminar las citas pendientes"),
      razon: z.string().nullable().describe("Razón cuando el ROAS proyectado no se puede calcular."),
      unidad: z.literal("veces").describe("Unidad del ROAS proyectado."),
      rotulo: rotulo("Aviso de que, a diferencia del resto del bloque, este valor sí sigue el periodo y la cohorte pedidos (no el closer ni el SKU)."),
    }).strict().describe("ROAS proyectado calculado por la vista de Pauta."),
  }).strict().describe("Proyecciones y ritmos devueltos por los mismos módulos que usa el Hub."),
}).strict();

type ProgramaDeResumen = { nombre: string; slug: string };
type ExtrasDeResumen = {
  /** Sin esta capacidad la respuesta trae solo el total de la comisión, no sus partes. */
  auditaComision: boolean;
  /** El día de hoy en Bogotá: de él sale el mes en curso al que pertenecen las metas (D-8). */
  hoy: string;
  pauta: readonly FilaPautaSemanal[];
  escalera: VistaDeEscalera;
  planeacion: ProyeccionDeCohorte;
  cumplimiento: CumplimientoDeCohorteLeido;
  roasProyectado: ProyeccionDeRoas;
  conteosDeCitas: ConteosPorTipoDeCita;
  /** El desglose por SKU de la cohorte activa, de `leerDesglosePorSku` (la misma lectura de la tarjeta del Hub). */
  desglose: DesglosePorSku | null;
};

function baseDeLaRazon({ base, motivo }: RazonConCobertura) {
  return { base, unidad_de_la_base: "deals" as const, motivo };
}

function tasaDelDia(valor: number | null, { cobertura, estado, razon }: CoberturaDeTasa, partes: readonly [number, number]) {
  return { valor, cobertura, parcial: estado === "parcial", partes: [partes[0], partes[1]] as [number, number], cobertura_detalle: { estado, razon } };
}

/** Traduce las vistas canónicas del Hub a un contrato de negocio sin repetir ninguna proyección. */
export function aSalidaDeResumen(vista: VistaDelDashboard, elDia: CifrasDelDia, extras: ExtrasDeResumen, programaVisible: ProgramaDeResumen, enlace: string, filtrosAplicados: z.infer<typeof salidaDeResumen>["filtros_aplicados"]) {
  const grupo = vista.embudo.grupo;
  const dias = (escalon: "pago_rapido" | "pago_despues") => extras.escalera.principal.celdas[escalon].diasMedianos;
  const { planeacion, cumplimiento, roasProyectado } = extras;
  const requeridos = cumplimiento.requeridos;
  const razonSinRequeridos = !cumplimiento.cohorte
    ? "No hay una cohorte abierta para calcular el ritmo requerido."
    : cumplimiento.cohorte.cerrada
      ? "La cohorte ya cerró."
      : "No hay datos suficientes para calcular el ritmo requerido.";
  return {
    programa: programaVisible,
    enlace,
    periodo: { desde: vista.periodo.a.desde, hasta: vista.periodo.a.hasta },
    filtros_aplicados: filtrosAplicados,
    cifras: {
      ventas: { valor: elDia.ventas.valor, unidad: "deals" as const },
      skus_vendidos: { valor: vista.dinero.lineas, unidad: "lineas" as const },
      vendido: { valor: vista.dinero.vendido, unidad: "dinero" as const, moneda: "USD" as const },
      recaudado: { valor: vista.dinero.recaudado, unidad: "dinero" as const, moneda: "USD" as const },
      por_cobrar: { valor: vista.dinero.porCobrar, unidad: "dinero" as const, moneda: "USD" as const },
      sobrepago: { valor: vista.dinero.sobrepago, unidad: "dinero" as const, moneda: "USD" as const },
      citas: { valor: elDia.citas.valor, unidad: "citas" as const },
      citas_confirmadas: { valor: elDia.confirmadas.valor, unidad: "citas" as const },
      shows: { valor: vista.embudo.llamadasConShow, unidad: "citas" as const },
      realizadas: { valor: elDia.realizadas.valor, unidad: "citas" as const },
    },
    entro_a_caja: cajaConMonedaDelPrograma(vista.caja).map(({ moneda, total }) => ({ moneda, total })),
    por_tipo_de_cita: (Object.keys(TIPOS_DE_CITA) as TipoDeCita[]).map((tipo) => ({
      tipo,
      nombre: TIPOS_DE_CITA[tipo].nombre,
      citas: extras.conteosDeCitas[tipo],
    })),
    tasas: {
      asistencia: { valor: vista.embudo.razonShow.valor, cobertura: grupo.cobertura, parcial: grupo.parcial, ...baseDeLaRazon(vista.embudo.razonShow) },
      cierre_de_ventas: { valor: vista.embudo.razonCierre.valor, cobertura: grupo.cobertura, parcial: grupo.parcial, ...baseDeLaRazon(vista.embudo.razonCierre) },
      cita_a_venta: { valor: vista.embudo.agendaAVenta, cobertura: grupo.cobertura, parcial: grupo.parcial, ...baseDeLaRazon(grupo.razonAgendaAVenta) },
      show_sin_confirmar: { valor: vista.embudo.razonShowSinConfirmar.valor, cobertura: grupo.cobertura, parcial: grupo.parcial, ...baseDeLaRazon(vista.embudo.razonShowSinConfirmar) },
      show_por_cita: tasaDelDia(elDia.showPorCita.valor, elDia.coberturas.showPorCita, elDia.partes.showPorCita),
      ventas_sobre_llamadas: { ...tasaDelDia(elDia.ventasSobreLlamadas.valor, elDia.coberturas.ventasSobreLlamadas, elDia.partes.ventasSobreLlamadas), nota: notaDeTasaSobreCien(elDia.ventasSobreLlamadas.valor, "llamadas") },
      ventas_sobre_citas: { ...tasaDelDia(elDia.ventasSobreCitas.valor, elDia.coberturas.ventasSobreCitas, elDia.partes.ventasSobreCitas), nota: notaDeTasaSobreCien(elDia.ventasSobreCitas.valor, "citas") },
    },
    pauta: extras.pauta.map(({ clave, nombre, unidad, celdas: { total } }) => ({
      clave, nombre: `Paid · ${nombre}`, unidad, valor: total.valor, cobertura: total.cobertura,
      partes: total.partes ?? null, nota: total.nota ?? null,
    })),
    perdidos: vista.embudoEtapas.motivosDePerdida.map((fila) => ({ motivo: fila.motivo, deals: fila.deals, ticket_perdido_usd: fila.ticketPerdidoUsd, deals_sin_ticket: fila.dealsSinTicket })),
    dias_cita_a_pago: { pago_rapido: dias("pago_rapido"), pago_despues: dias("pago_despues"), unidad: "dias_habiles" as const },
    norte: {
      cohorte: vista.cohorte ? {
        rotulo: "De la cohorte activa a hoy, no del periodo pedido.",
        meta: vista.cohorte.meta, vendidos: vista.cohorte.vendidos, faltan: vista.cohorte.faltan,
        ventana: vista.cohorte.ventana ? {
          esperado: vista.cohorte.ventana.esperado,
          meta_dinamica: vista.cohorte.ventana.metaDinamica,
          meta_lineal: vista.cohorte.ventana.metaLineal,
          habiles_restantes: vista.cohorte.ventana.habilesRestantes,
        } : null,
      } : null,
      desglose_por_sku: extras.desglose?.filas.map(({ sku, cupos, razonProyeccion }) => ({
        sku: sku.nombre,
        meta: cupos.meta,
        vendidos: cupos.llevamos,
        faltan: cupos.faltan,
        esperado: cupos.esperado,
        por_dia_habil: cupos.porDiaHabil,
        proyeccion: { valor: cupos.proyeccion, razon: razonProyeccion },
        ventana: { inicio: sku.inicioVentas, cierre: sku.cierreVentas },
      })) ?? null,
      metas_del_mes: {
        rotulo: "Del mes en curso, no del periodo pedido.",
        mes_en_curso: extras.hoy.slice(0, 7),
        meta_cupos: vista.metasDelMes.metaCupos, meta_usd: vista.metasDelMes.metaUsd,
        vendidos: vista.metasDelMes.vendidos, esperado: vista.metasDelMes.esperado, deuda: vista.metasDelMes.deuda,
        objetivo_semana: vista.metasDelMes.compensacionSemanal?.meta ?? null,
        por_dia_habil: vista.metasDelMes.compensacionCohorte?.porDia ?? null,
      },
    },
    cifras_derivadas: {
      comision: {
        total_usd: vista.comision.totalUsd,
        detalle: extras.auditaComision ? {
          variable_usd: vista.comision.variableUsd,
          fijo_usd: vista.comision.fijoUsd,
          fijo_cop: vista.comision.fijoCop,
          recaudado_sin_regla_usd: vista.comision.sinReglaUsd,
          recaudado_sin_dueno_usd: vista.comision.sinDuenoUsd,
          lineas_en_otra_moneda: vista.comision.lineasEnOtraMoneda,
        } : null,
      },
      descuento: { promedio_usd: vista.descuento.promedioUsd, promedio_porcentaje: vista.descuento.promedioPct, ventas: vista.descuento.ventas },
      leads: {
        total: vista.leads.leads, objetivo_por_dia: vista.leads.metaLeadsDia, objetivo_del_rango: vista.leads.metaDelRango,
        razon: vista.leads.leads === null ? "Los leads no se atribuyen a un closer: quita el filtro de closer para verlos." : null,
      },
    },
    proyeccion: {
      rotulo: "De la cohorte activa a hoy, no del periodo ni de los filtros pedidos (salvo roas_proy).",
      cohorte: planeacion.cohorte?.codigo ?? null,
      conversion: {
        origen: planeacion.supuestos.conversion.origen,
        cohorte: planeacion.supuestos.conversion.cohorteCodigo,
        objetivo_agenda_a_venta: planeacion.supuestos.conversion.objetivoAgendaAVenta,
        show: planeacion.supuestos.conversion.razonShow.valor,
        cierre: planeacion.supuestos.conversion.razonCierre.valor,
        agendas_por_registro: planeacion.supuestos.agendasPorRegistro,
      },
      dias_del_ritmo: { valor: planeacion.supuestos.ventanaDiasHabiles, unidad: "dias_habiles" as const },
      citas_minimas: { valor: planeacion.supuestos.muestraMinima, unidad: "personas" as const },
      ventas: { ...planeacion.proyeccion, unidad: "cupos" as const },
      leads_que_hacen_falta: { ...planeacion.leadsRequeridosDia, unidad: "personas_por_dia_habil" as const },
      presupuesto: {
        valor: cumplimiento.inversion?.llevamos ?? null,
        meta: cumplimiento.inversion?.meta ?? null,
        razon: cumplimiento.inversion ? null : "La cohorte no tiene un presupuesto de inversión activo.",
        unidad: "dinero" as const,
        moneda: "COP" as const,
      },
      agendas_dia: {
        valor: cumplimiento.agendasPorDia?.valor ?? null,
        razon: cumplimiento.agendasPorDia
          ? cumplimiento.agendasPorDia.valor === null ? "La venta abrió hoy y todavía no hay un día hábil completo." : null
          : "La cohorte no tiene una ventana de ventas abierta para calcular el promedio.",
        unidad: "citas_por_dia_habil" as const,
      },
      agendas_req: {
        valor: requeridos?.agendasDia.valor ?? null,
        razon: requeridos?.agendasDia.razon ?? (requeridos ? null : razonSinRequeridos),
        unidad: "citas_por_dia_habil" as const,
      },
      inversion_req: {
        valor: requeridos?.inversionDiaMeta ?? null,
        razon: requeridos?.inversionDiaMeta !== null && requeridos?.inversionDiaMeta !== undefined
          ? null
          : requeridos?.agendasDia.valor === null
            ? requeridos.agendasDia.razon ?? "No hay agendas requeridas con qué calcular la inversión."
            : requeridos ? "La cohorte no tiene un costo por agenda objetivo activo." : razonSinRequeridos,
        unidad: "dinero_por_dia_habil" as const,
        moneda: "COP" as const,
      },
      roas_proy: { valor: roasProyectado.valor, razon: roasProyectado.motivo, unidad: "veces" as const, rotulo: "Del periodo y la cohorte pedidos, como la tabla de Pauta." },
    },
  };
}

/** Los bloques de la proyección que responden de la cohorte activa (todo el bloque salvo roas_proy). */
const PROYECCION_DE_LA_COHORTE_ACTIVA = ["proyeccion.ventas", "proyeccion.leads_que_hacen_falta", "proyeccion.presupuesto", "proyeccion.agendas_dia", "proyeccion.agendas_req", "proyeccion.inversion_req"];

/**
 * Los bloques del resumen que cada filtro de la barra no alcanza (557, H-MET-4): Pauta y su ROAS no reciben closer, SKU ni canal;
 * Norte y la proyección son de la cohorte activa; las pérdidas son del equipo (ADR 0023) y los leads no tienen closer.
 */
export const BLOQUES_QUE_NO_FILTRA: Readonly<Record<"cohorte" | "closer" | "nombre_del_sku" | "canal", readonly string[]>> = {
  cohorte: ["norte", ...PROYECCION_DE_LA_COHORTE_ACTIVA],
  closer: ["pauta", "perdidos", "norte", "cifras_derivadas.leads", "proyeccion"],
  nombre_del_sku: ["pauta", "norte", "proyeccion"],
  canal: ["pauta", "norte", "proyeccion"],
};

/** Las cifras del resumen filtrables por closer, de las que sale su criterio de atribución. */
const CIFRAS_CON_CLOSER = ["citas", "shows", "ventas", "vendido", "recaudado", "por_cobrar", "entro_a_caja", "comision"] as const;

/** `filtros_aplicados` del resumen con los bloques que cada filtro restringido no alcanza y el criterio del closer. */
export function filtrosPorBloqueDelResumen(filtros: readonly FiltroAplicado[]): FiltroAplicado[] {
  return filtros.map((filtro) => {
    const bloques = filtro.id === null ? undefined : BLOQUES_QUE_NO_FILTRA[filtro.campo as keyof typeof BLOQUES_QUE_NO_FILTRA];
    return {
      ...filtro,
      ...(bloques ? { no_aplica_a: [...bloques] } : {}),
      ...(filtro.campo === "closer" && filtro.id !== null ? { criterio_de_closer: criterioDeCloserDeCifras(CIFRAS_CON_CLOSER) } : {}),
    };
  });
}
