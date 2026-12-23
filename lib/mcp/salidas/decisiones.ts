import { z } from "zod";
import { estadoDeCobertura } from "@/lib/cobertura";
import { ONBOARDING_STUDENTS, VALORES_ORDEN_STUDENTS } from "@/lib/queries/estudiantes";
import { NIVELES_PAUTA, type NivelPauta, type RenglonRoas, type VistaRoasDePauta } from "@/lib/queries/roas-de-pauta";
import type { CarteraVencida } from "@/lib/queries/cartera";
import type { VistaOrigen } from "@/lib/queries/origen";
import { descripcionDeMetrica } from "./campos";

const programa = z.object({
  nombre: z.string().describe("Nombre legible del programa."),
  slug: z.string().describe("Identificador opaco del programa usado en sus enlaces."),
}).strict().describe("Programa al que pertenecen todas las cifras y filas.");

const periodo = z.object({
  desde: z.string().describe("Primer día incluido, en Bogotá, con formato AAAA-MM-DD."),
  hasta: z.string().describe("Último día incluido, en Bogotá, con formato AAAA-MM-DD."),
}).strict().describe("Periodo de las cifras, en días de Bogotá.");

const dinero = (descripcion: string) => z.object({
  valor: z.number().describe("Valor monetario sin formato."),
  moneda: z.string().min(3).max(3).describe("Moneda del valor, sin conversiones."),
  legible: z.string().describe("Valor monetario listo para mostrar, con su moneda."),
}).strict().describe(descripcion);

export const salidaDeCarteraVencida = z.object({
  programa,
  fecha_de_corte: z.string().describe("Fecha de corte en Bogotá, con formato AAAA-MM-DD."),
  filtros: z.object({
    cohorte: z.string().describe("Identificadores opacos de las cohortes elegidas separados por coma, o todas."),
    onboarding: z.enum(ONBOARDING_STUDENTS).nullable().describe("Estado de onboarding aplicado, o null cuando se incluyen ambos."),
    busqueda: z.string().nullable().describe("Texto de búsqueda aplicado, o null cuando no se filtró por texto."),
    orden: z.enum(VALORES_ORDEN_STUDENTS).describe("Orden aplicado a las filas."),
  }).strict().describe("Filtros resueltos con los mismos criterios de Students."),
  total: z.number().int().describe("Cantidad de deals en cartera vencida que cumplen los filtros."),
  saldo_vencido_total: z.array(dinero("Saldo vencido sumado en una moneda.")).describe("Saldo vencido de todas las páginas, una suma por moneda y sin convertir; un saldo sin moneda no entra a ninguna."),
  pagina: z.number().int().describe("Página devuelta."),
  hay_otra_pagina: z.boolean().describe("Indica si quedan filas en otra página."),
  filas: z.array(z.object({
    id_del_deal: z.string().describe("Identificador opaco del deal."),
    id_de_la_persona: z.string().describe("Identificador opaco de la persona."),
    nombre: z.string().nullable().describe("Nombre de la persona, cuando está disponible."),
    email: z.string().describe("Correo principal de la persona."),
    saldo: dinero("Saldo vencido del deal; siempre conserva su moneda.").nullable().describe("Saldo vencido, o null cuando no se puede expresar con moneda."),
    fecha_limite: z.string().describe("Fecha límite de pago con formato AAAA-MM-DD."),
    fecha_definida_en_el_deal: z.boolean().describe("Indica si la fecha límite fue definida en el deal y no heredada de la cohorte."),
    dias_de_atraso: z.number().int().describe("Días calendario transcurridos desde la fecha límite."),
    acuerdo_de_pago: z.string().nullable().describe("Acuerdo de pago registrado, cuando existe."),
    enlace: z.string().url().nullable().describe("Enlace al deal en el CRM; null si quien consulta no puede abrir ese deal (el de otro closer), como en Students."),
    enlace_de_la_persona: z.string().url().describe("Enlace a la ficha de la persona en el CRM."),
  }).strict().describe("Deal con saldo vencido.")).describe("Deals de la cartera vencida."),
}).strict();

type ProgramaVisible = { nombre: string; slug: string };
const redondear = (valor: number) => Math.round(valor * 100) / 100;
type FiltrosCartera = { cohorte: string; onboarding: (typeof ONBOARDING_STUDENTS)[number] | null; busqueda: string | null; orden: (typeof VALORES_ORDEN_STUDENTS)[number] };

export function aSalidaDeCarteraVencida(
  cartera: CarteraVencida,
  programaVisible: ProgramaVisible,
  fechaDeCorte: string,
  filtros: FiltrosCartera,
  enlaces: { deal: (fila: CarteraVencida["vencidos"][number]) => string | null; persona: (id: string) => string },
  dineroLegible: (valor: number, moneda: string) => string,
  todos: CarteraVencida["vencidos"] = cartera.vencidos,
) {
  const porMoneda = new Map<string, number>();
  for (const fila of todos) if (fila.moneda !== null) porMoneda.set(fila.moneda, (porMoneda.get(fila.moneda) ?? 0) + fila.saldo);
  const saldoVencidoTotal = [...porMoneda].map(([moneda, valor]) => ({ valor: redondear(valor), moneda, legible: dineroLegible(redondear(valor), moneda) }));
  const filas = cartera.vencidos.map((fila) => ({
    id_del_deal: fila.dealId,
    id_de_la_persona: fila.leadId,
    nombre: fila.nombreLead,
    email: fila.emailLead,
    saldo: fila.moneda === null ? null : { valor: fila.saldo, moneda: fila.moneda, legible: dineroLegible(fila.saldo, fila.moneda) },
    fecha_limite: fila.fechaLimite,
    fecha_definida_en_el_deal: fila.fechaPropia,
    dias_de_atraso: fila.diasDeAtraso,
    acuerdo_de_pago: fila.acuerdoPago,
    enlace: enlaces.deal(fila),
    enlace_de_la_persona: enlaces.persona(fila.leadId),
  }));
  return { programa: programaVisible, fecha_de_corte: fechaDeCorte, filtros, total: todos.length, saldo_vencido_total: saldoVencidoTotal, filas };
}

const roas = z.object({
  valor: z.number().nullable().describe("Retorno por cada dólar gastado; null significa que no se puede calcular."),
  base: z.number().int().describe("Ventas con valor vendido que sí cubren el cálculo."),
  faltan: z.number().int().describe("Ventas sin valor vendido que impiden completar el cálculo."),
  motivo: z.string().nullable().describe("Razón por la que el cálculo es parcial o no calculable, cuando aplica."),
  agendas_pendientes: z.number().int().describe("Citas de días posteriores a hoy (Bogotá) de deals abiertos sin venta, que aún pueden subir el ROAS; con alguna, el estado es parcial. Una cita de más tarde hoy ya no es pendiente: cuenta como cita sin marcar, igual que en la tabla semanal de Pauta."),
  estado: z.enum(["completa", "parcial", "no_calculable"]).describe("Estado de cobertura del cálculo."),
  legible: z.string().describe("ROAS listo para mostrar, o — cuando no se puede calcular."),
}).strict().describe("ROAS con su cobertura explícita.");

/** Por qué columna se ordena la lista de un nivel de pauta, de mayor a menor. */
export const ORDENES_DE_ROAS = ["gasto", "roas"] as const;
export type OrdenDeRoas = (typeof ORDENES_DE_ROAS)[number];

const desgloseDeRoas = z.object({
  nivel: z.enum(NIVELES_PAUTA).describe("Nivel de las filas."),
  orden: z.enum(ORDENES_DE_ROAS).describe("Orden de las filas, de mayor a menor; lo que no se puede calcular va al final."),
  total: z.number().int().describe("Cantidad de filas del nivel con envíos, ventas o gasto en el periodo."),
  pagina: z.number().int().describe("Página devuelta."),
  hay_otra_pagina: z.boolean().describe("Indica si quedan filas en otra página."),
  filas: z.array(z.object({
    identificador: z.string().describe("Identificador opaco; con él y el mismo nivel se pide el detalle de esta fila."),
    nombre: z.string().describe("Nombre legible de la fila."),
    campana: z.string().nullable().describe("Nombre de la campaña que contiene la fila (conjunto o anuncio), o null si no aplica. Dos anuncios con el mismo nombre en campañas distintas son anuncios distintos."),
    conjunto: z.string().nullable().describe("Nombre del conjunto que contiene la fila (anuncio), o null si no aplica."),
    envios: z.number().int().describe("Cantidad de envíos atribuidos."),
    agendadas: z.number().int().describe(descripcionDeMetrica("agendadas")),
    realizadas: z.number().int().describe(descripcionDeMetrica("shows")),
    ventas: z.number().int().describe(descripcionDeMetrica("ventas")),
    vendido_usd: z.number().describe("Valor vendido en USD."),
    gasto_usd: z.number().nullable().describe("Gasto en USD, o null cuando no está disponible; null nunca es 0. En el nivel canal siempre es null: Meta da el gasto por anuncio, no por canal."),
    roas: z.number().nullable().describe("Retorno por cada dólar gastado; null significa que no se puede calcular."),
    motivo: roas.shape.motivo,
    estado: roas.shape.estado,
  }).strict()).describe("Filas de la página."),
}).strict();

export const salidaDePautaRoas = z.object({
  programa,
  periodo,
  nivel: z.enum(NIVELES_PAUTA).describe("Nivel de la jerarquía de pauta consultado."),
  identificador: z.string().nullable().describe("Identificador opaco del nivel consultado, o null para el total."),
  nombre: z.string().describe("Nombre legible del nivel consultado."),
  envios: z.number().int().describe("Cantidad de envíos atribuidos a este nivel."),
  agendadas: z.number().int().describe(descripcionDeMetrica("agendadas")),
  realizadas: z.number().int().describe(descripcionDeMetrica("shows")),
  no_asistio: z.number().int().describe(descripcionDeMetrica("no_asistio")),
  ventas: z.number().int().describe("Ventas de la cohorte de registro: personas cuyo envío de pauta fue del periodo y que compraron. No son las Ventas del Hub (por fecha de venta); ver conciliacion."),
  vendido: dinero("Vendido de la cohorte de registro, en USD: lo vendido a esas mismas personas. No es el Vendido del Hub."),
  gasto: dinero("Gasto de pauta convertido a USD para el periodo.").nullable().describe("Gasto en USD, o null cuando no está disponible (por canal: Meta da el gasto por anuncio); null nunca es 0."),
  roas,
  precision_del_origen: z.object({
    hasta_el_anuncio: z.number().int().describe("Envíos atribuidos hasta un anuncio exacto."),
    hasta_campana_o_conjunto: z.number().int().describe("Envíos atribuidos a campaña o conjunto, pero no a un anuncio."),
    solo_pauta: z.number().int().describe("Envíos identificados como pauta sin campaña."),
  }).strict().describe("Precisión con la que se pudo atribuir el origen de los envíos."),
  conciliacion: z.object({
    ventas_del_periodo_por_fecha: z.number().int().describe("Ventas del periodo por su fecha de venta, como Ventas del Hub (todos los orígenes)."),
    atribuidas_por_cohorte_en_el_periodo: z.number().int().describe("De esas, las que el ROAS también atribuye a un envío de pauta de su cohorte de registro."),
    sin_envio_de_pauta_o_de_otro_periodo: z.number().int().describe("La diferencia: ventas sin envío de pauta de origen o cuyo registro fue de otro periodo."),
    de_la_cohorte_vendidas_despues_del_periodo: z.number().int().describe("Ventas de la cohorte de registro con fecha de venta posterior al periodo: atribuidas_por_cohorte_en_el_periodo más esta cifra dan las ventas del total de pauta."),
  }).strict().describe("Por qué las ventas del ROAS no son las del Hub, para el total del programa en el periodo. Las ventas de la cohorte incluyen las vendidas después del periodo; las atribuidas en el periodo, solo las vendidas dentro de él."),
  desglose: desgloseDeRoas.nullable().describe("Las filas del nivel pedido sin id; null cuando se pidió una sola fila. Con desglose, las cifras de arriba son el total de pauta."),
  enlace: z.string().url().describe("Enlace a Pauta en el Hub del programa."),
}).strict();

export type DesgloseDeRoas = z.infer<typeof desgloseDeRoas>;

/** Una página de los renglones de un nivel, en el orden pedido. */
export function aDesgloseDeRoas(args: {
  vista: VistaRoasDePauta; renglones: readonly RenglonRoas[]; nivel: NivelPauta; orden: OrdenDeRoas; pagina: number; tamano: number;
}): DesgloseDeRoas {
  const { vista, renglones, nivel, orden, pagina, tamano } = args;
  const valor = (fila: RenglonRoas) => (orden === "roas" ? fila.roas.valor : fila.gastoUsd) ?? -1;
  const ordenados = [...renglones].sort((a, b) => valor(b) - valor(a) || b.registros - a.registros || a.nombre.localeCompare(b.nombre, "es"));
  const campanas = new Map(vista.campanas.map((fila) => [fila.id, fila.nombre]));
  const conjuntos = new Map(vista.conjuntos.map((fila) => [fila.id, fila]));
  const contenedores = (fila: RenglonRoas) => {
    if (nivel === "conjunto" || nivel === "anuncio_sin_identificar") return { campana: campanas.get(fila.padreId) ?? null, conjunto: null };
    if (nivel !== "anuncio") return { campana: null, conjunto: null };
    const conjunto = conjuntos.get(fila.padreId);
    return { campana: campanas.get(conjunto ? conjunto.padreId : fila.padreId) ?? null, conjunto: conjunto?.nombre ?? null };
  };
  const inicio = (pagina - 1) * tamano;
  return {
    nivel, orden, total: ordenados.length, pagina, hay_otra_pagina: inicio + tamano < ordenados.length,
    filas: ordenados.slice(inicio, inicio + tamano).map((fila) => ({
      identificador: fila.id!, nombre: fila.nombre, ...contenedores(fila),
      envios: fila.registros, agendadas: fila.agendas, realizadas: fila.shows, ventas: fila.ventas,
      vendido_usd: fila.valorVendidoUsd, gasto_usd: fila.gastoUsd, roas: fila.roas.valor, motivo: fila.roas.motivo, estado: estadoDeCobertura(fila.roas),
    })),
  };
}

export function aSalidaDePautaRoas(args: {
  programa: ProgramaVisible; periodo: { desde: string; hasta: string }; fila: RenglonRoas;
  vista: VistaRoasDePauta; estado: "completa" | "parcial" | "no_calculable"; roasLegible: string;
  desglose: DesgloseDeRoas | null; enlace: string; dineroLegible: (valor: number, moneda: string) => string;
}) {
  const { fila } = args;
  // La llave interna va en snake_case al contrato; copiarla tal cual la rechaza el `.strict()` (403 F0).
  const { agendasPendientes, ...roasSinPendientes } = fila.roas;
  return {
    programa: args.programa, periodo: args.periodo, nivel: fila.nivel, identificador: fila.id, nombre: fila.nombre,
    envios: fila.registros, agendadas: fila.agendas, realizadas: fila.shows, no_asistio: fila.noShows, ventas: fila.ventas,
    vendido: { valor: fila.valorVendidoUsd, moneda: "USD", legible: args.dineroLegible(fila.valorVendidoUsd, "USD") },
    gasto: fila.gastoUsd === null ? null : { valor: fila.gastoUsd, moneda: "USD", legible: args.dineroLegible(fila.gastoUsd, "USD") },
    roas: { ...roasSinPendientes, agendas_pendientes: agendasPendientes ?? 0, estado: args.estado, legible: args.roasLegible },
    precision_del_origen: {
      hasta_el_anuncio: args.vista.cobertura.anuncio,
      hasta_campana_o_conjunto: args.vista.cobertura.soloCampanaOConjunto,
      solo_pauta: args.vista.cobertura.sinCampana,
    },
    conciliacion: {
      ventas_del_periodo_por_fecha: args.vista.reconciliacion.ventasDelPeriodoPorFecha,
      atribuidas_por_cohorte_en_el_periodo: args.vista.reconciliacion.atribuidasPorCohorteEnPeriodo,
      sin_envio_de_pauta_o_de_otro_periodo: args.vista.reconciliacion.sinEnvioDePautaODeOtroPeriodo,
      de_la_cohorte_vendidas_despues_del_periodo: args.vista.reconciliacion.deLaCohorteVendidasDespuesDelPeriodo,
    },
    desglose: args.desglose,
    enlace: args.enlace,
  };
}

export const salidaDeOrigenDelPrograma = z.object({
  programa,
  periodo,
  total_de_envios: z.number().int().describe("Cantidad total de envíos completos del periodo (los parciales no cuentan); no es la cifra de leads del Hub ni el total de consultar_hechos con completos y parciales."),
  canales: z.array(z.object({
    nombre: z.string().describe("Nombre legible del origen."),
    envios: z.number().int().describe("Cantidad de envíos de este origen."),
    agendadas: z.number().int().describe(descripcionDeMetrica("agendadas")),
    porcentaje_del_total: z.number().nullable().describe("Proporción de todos los envíos del periodo; null solo si el periodo no tiene envíos."),
    porcentaje_de_agendadas: z.number().nullable().describe("Agendadas de este origen ÷ envíos de este mismo origen (no es la parte que este origen aporta de todas las agendadas); null cuando no se puede calcular."),
  }).strict().describe("Resumen de un origen visible en el Hub.")).describe("Orígenes del periodo."),
  precision_de_pauta: z.array(z.object({
    titulo: z.string().describe("Nivel legible de precisión."),
    detalle: z.string().describe("Explicación de lo que se conoce en este nivel."),
    envios: z.number().int().describe("Cantidad de envíos con este nivel de precisión."),
  }).strict()).describe("Desglose de la precisión disponible para los envíos de pauta."),
  envios_sin_pieza_reconocida: z.number().int().describe("Envíos de contenido cuya pieza no se pudo reconocer."),
  enlace: z.string().url().describe("Enlace a Origen en el Hub del programa."),
}).strict();

export function aSalidaDeOrigenDelPrograma(args: {
  programa: ProgramaVisible; periodo: { desde: string; hasta: string }; vista: VistaOrigen;
  canales: { nombre: string; registros: number; agendas: number; porcentajeDelTotal: number | null; porcentajeAgenda: number | null }[];
  precision: { nivel: "N1" | "N2" | "N3"; titulo: string; detalle: string; registros: number }[]; enlace: string;
}) {
  const detallePorNivel = {
    N3: "Se sabe el anuncio exacto que trajo el envío.",
    N2: "Se sabe la campaña o el conjunto, pero no el anuncio.",
    N1: "Llegó por pauta, pero sin datos para ubicar la campaña.",
  } as const;
  return {
    programa: args.programa, periodo: args.periodo, total_de_envios: args.vista.totalEnvios,
    canales: args.canales.map((fila) => ({
      nombre: fila.nombre, envios: fila.registros, agendadas: fila.agendas,
      porcentaje_del_total: fila.porcentajeDelTotal, porcentaje_de_agendadas: fila.porcentajeAgenda,
    })),
    precision_de_pauta: args.precision.map((fila) => ({
      titulo: fila.titulo,
      detalle: detallePorNivel[fila.nivel],
      envios: fila.registros,
    })),
    envios_sin_pieza_reconocida: args.vista.piezasDesconocidas.envios,
    enlace: args.enlace,
  };
}
