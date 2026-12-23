import { z } from "zod";
import { ETAPAS_EN_ORDEN } from "@/lib/deals/etapas";
import { BUCKETS_DE_ANTIGUEDAD, esMetricaDeEmbudo } from "@/lib/queries/embudo-con-filas";
import { PASOS_DE_CONVERSION } from "@/lib/queries/embudo-etapas";
import { TRAMOS_POR_COBRAR } from "@/lib/queries/cartera";
import { TRAMOS_DE_COMPROMISO } from "@/lib/queries/compromisos-verbales";
import { ESCALONES, GRUPOS_DE_CIERRE } from "@/lib/queries/escalera";
import type { Metrica } from "@/lib/queries/metricas-con-filas";
import { camposMcpDeFiltrosDeSku, filtrosDeSkuDeLaUrl } from "@/lib/queries/filtros-de-sku";
import type { EntradaDeLista } from "@/lib/queries/vista-metrica";
import { TIPOS_DE_CITA } from "@/lib/deals/tipo-de-cita";
import type { FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";

export const METRICAS_DE_LISTA = [
  "caja", "agendas", "canceladas", "citas_debidas", "citas_sin_marcar", "shows", "no_shows",
  "shows_sin_grain", "cierres", "skus_vendidos", "cortesias", "leads", "deals_creados", "deals_por_dueno", "deals_que_agendaron",
  "deals_desde_completo", "deals_desde_parcial", "completos_que_agendaron", "parciales_que_agendaron",
  "agendas_creadas", "registros", "agendas_futuras", "contratado", "sin_resultado", "atendidos_sin_valor",
  "atendidos_sin_grain", "perdidos_con_pagos", "compromisos_verbales", "por_cobrar_hoy", "grupo_citas", "grupo_shows", "grupo_vendidos", "grupo_sin_show",
  "grupo_pendientes", "embudo_comercial_creados", "embudo_comercial_agendaron", "embudo_comercial_shows",
  "embudo_comercial_compraron", "etapa_entraron", "etapa_paso", "etapa_siguen", "etapa_perdidos",
  "etapa_otros", "etapa_tiempo", "etapa_abiertos", "etapa_sin_dueno", "no_agendaron", "pauta_meta", "escalera",
] as const satisfies readonly Metrica[];

type Iguales<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Exigir<T extends true> = T;
type _MetricasCubiertasEnAmbasDirecciones = Exigir<
  Iguales<Metrica, (typeof METRICAS_DE_LISTA)[number]>
>;

/** Los tramos que cada foto de plata por perseguir admite en `tramo`. */
const TRAMOS_DE_LA_FOTO: Partial<Record<(typeof METRICAS_DE_LISTA)[number], readonly string[]>> = {
  compromisos_verbales: TRAMOS_DE_COMPROMISO.map((tramo) => tramo.clave),
  por_cobrar_hoy: TRAMOS_POR_COBRAR.map((tramo) => tramo.clave),
};

export const camposDeFiltrosDeLista = {
  ...camposMcpDeFiltrosDeSku,
  etapa: z.enum([...new Set([...ETAPAS_EN_ORDEN, ...PASOS_DE_CONVERSION, "ganado"])] as [string, ...string[]]).optional(),
  antiguedad: z.enum(BUCKETS_DE_ANTIGUEDAD as [string, ...string[]]).optional(),
  closer: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  moneda: z.string().regex(/^[A-Z]{3}$/).optional(),
  origen: z.enum(["completo", "parcial", "manual"]).optional(),
  source: z.string().max(300).optional(),
  medium: z.string().max(300).optional(),
  tipo: z.enum(["completo", "parcial"]).optional(),
  /** Solo las líneas que ocupan un cupo: la lista de toda cifra de cupos (`FiltrosDeMetrica.soloCupo`). */
  cupo: z.enum(["ocupa"]).optional()
    .describe("Solo skus_vendidos y contratado: con «ocupa» deja las líneas que ocupan un cupo, una por puesto vendido, las que cuenta el objetivo de cupos. Sin él también salen las que no ocupan cupo, como un 1:1."),
  tipo_de_cita: z.enum(Object.keys(TIPOS_DE_CITA) as [keyof typeof TIPOS_DE_CITA, ...(keyof typeof TIPOS_DE_CITA)[]]).optional(),
  confirmacion: z.enum(["confirmada"]).optional(),
  categoria: z.enum(["con_utm", "sin_utm", "macro", "pieza_desconocida"]).optional(),
  area: z.enum(["paid", "organico", "referidos", "sin_utm"]).optional(),
  canal: z.string().max(300).optional(),
  campaign: z.string().max(300).optional(),
  resultado: z.enum(["show", "no_show"]).optional(),
  orden: z.enum(["envio", "actividad"]).optional(),
  escalon: z.enum([...ESCALONES, "ventas", "despues", "cita_sin_resultado"]).optional(),
  grupo: z.enum(Object.keys(GRUPOS_DE_CIERRE) as [keyof typeof GRUPOS_DE_CIERRE, ...(keyof typeof GRUPOS_DE_CIERRE)[]]).optional(),
  pago: z.enum(["completo", "parcial"]).optional(),
  calidad: z.string().max(100).optional(),
  nivel: z.enum(["proposito", "campana", "conjunto", "anuncio", "anuncio_sin_identificar", "sin_anuncio", "canal", "total"]).optional(),
  id: z.string().max(100).optional(),
  paso: z.enum(["registro", "agenda", "show", "no_show", "venta", "pendiente"]).optional(),
  tramo: z.enum([...new Set([...TRAMOS_DE_COMPROMISO, ...TRAMOS_POR_COBRAR].map((tramo) => tramo.clave))] as [string, ...string[]]).optional()
    .describe("Solo compromisos_verbales y por_cobrar_hoy: el tramo de la foto. Compromisos: vencidos, hoy, proximos_7_dias, mas_adelante, sin_fecha. Por cobrar: al_dia, vencido_1_a_7, vencido_8_a_30, vencido_mas_de_30, sin_fecha. Sin él, la lista trae todos."),
};

export type FiltrosDeLista = { metrica: (typeof METRICAS_DE_LISTA)[number] }
  & z.infer<z.ZodObject<typeof camposDeFiltrosDeLista>>;

export function tipoDeLista({ metrica, source, medium, campaign, categoria }: FiltrosDeLista) {
  const tieneOrigen = source !== undefined || medium !== undefined || campaign !== undefined || categoria !== undefined;
  const esListaDePauta = metrica === "pauta_meta";
  const esListaDeOrigen = metrica === "registros" || metrica === "agendas_creadas"
    || (metrica === "escalera" && tieneOrigen);
  return { tieneOrigen, esListaDePauta, esListaDeOrigen };
}

/** Qué subconjunto exige cada métrica del embudo: sin él, la lista no existe. */
const SUBCONJUNTO_DEL_EMBUDO = {
  etapa_entraron: null,
  etapa_paso: "etapa",
  etapa_siguen: "etapa",
  etapa_perdidos: "etapa",
  etapa_otros: "etapa",
  etapa_tiempo: "etapa",
  etapa_abiertos: "etapa",
  etapa_sin_dueno: "antiguedad",
} as const;

/** Listas que no son de origen y aceptan el filtro de área por la regla central de deals. */
const METRICAS_CON_AREA: readonly string[] = [
  "cierres", "skus_vendidos", "contratado", "embudo_comercial_creados", "embudo_comercial_agendaron",
  "embudo_comercial_shows", "embudo_comercial_compraron", "agendas", "citas_debidas", "citas_sin_marcar", "shows",
];
/** Las listas del grupo de citas aceptan solo el área Paid (`grupoDeCitas`), la de la tabla semanal de Pauta. */
const METRICAS_DE_GRUPO_CON_AREA: readonly string[] = ["grupo_citas", "grupo_shows", "grupo_vendidos", "grupo_sin_show", "grupo_pendientes"];

/**
 * Las listas que no son de origen y aceptan el canal del deal (`FiltroDeDeals`). Los grupos y los embudos no están: su
 * lista no filtra por canal, así que su cifra con canal no lleva enlace (`listaAdmiteCanal`).
 */
const METRICAS_CON_CANAL: readonly string[] = [
  "deals_creados", "deals_por_dueno", "agendas", "canceladas", "citas_debidas", "citas_sin_marcar", "shows", "no_shows", "agendas_futuras",
  "cierres", "skus_vendidos", "contratado", "caja", "compromisos_verbales", "por_cobrar_hoy", "escalera",
];
/** Las listas de origen filtran el canal del propio envío. */
const METRICAS_DE_ORIGEN_CON_CANAL: readonly string[] = ["registros", "agendas_creadas"];

/** La única respuesta a «¿esta lista se puede abrir filtrada por canal?»: la regla de la combinación y la de todo enlace con canal. */
export function listaAdmiteCanal(metrica: Metrica): boolean {
  return METRICAS_CON_CANAL.includes(metrica) || METRICAS_DE_ORIGEN_CON_CANAL.includes(metrica);
}

export function combinacionDeFiltrosValida(filtros: FiltrosDeLista, { esAdmin }: { esAdmin: boolean }): boolean {
  const { metrica, tramo, tipo, tipo_de_cita, resultado, area, canal, pago, source, medium, campaign, categoria, closer, orden, nivel, id, paso, escalon, grupo, calidad, moneda, origen, etapa, antiguedad } = filtros;
  const { esListaDePauta, esListaDeOrigen } = tipoDeLista(filtros);
  if (tipo !== undefined && metrica !== "registros") return false;
  if (tipo_de_cita !== undefined && metrica !== "agendas") return false;
  if (filtros.confirmacion !== undefined && metrica !== "agendas") return false;
  if (tramo !== undefined && !TRAMOS_DE_LA_FOTO[metrica]?.includes(tramo)) return false;
  if (filtros.cupo !== undefined && metrica !== "skus_vendidos" && metrica !== "contratado") return false;
  if (resultado !== undefined && metrica !== "agendas_creadas") return false;
  if (metrica === "escalera" && area !== undefined) return false;
  if (pago !== undefined && metrica !== "escalera") return false;
  if (!esListaDeOrigen && metrica !== "escalera" && (source !== undefined || medium !== undefined || campaign !== undefined || categoria !== undefined)) return false;
  if (canal !== undefined && !listaAdmiteCanal(metrica)) return false;
  // El área sola sí la aplican las listas de ventas (419): la misma regla que la cifra de ventas de esa área.
  if (area !== undefined && !esListaDeOrigen && !METRICAS_CON_AREA.includes(metrica)
    && !(METRICAS_DE_GRUPO_CON_AREA.includes(metrica) && area === "paid")) return false;
  if (esListaDeOrigen && !esAdmin && closer !== undefined) return false;
  if (esListaDePauta && closer !== undefined) return false;
  if (metrica !== "no_agendaron" && orden !== undefined) return false;
  if (metrica === "pauta_meta" ? (!nivel || !paso || ((nivel === "sin_anuncio" || nivel === "total") ? id !== undefined : id === undefined)) : (nivel !== undefined || id !== undefined || paso !== undefined)) return false;
  if (metrica !== "escalera" && (escalon !== undefined || grupo !== undefined || calidad !== undefined)) return false;
  if (escalon !== undefined && grupo !== undefined) return false;
  if (moneda && metrica !== "caja") return false;
  if (origen && !metrica.startsWith("embudo_comercial_")) return false;
  const pide = esMetricaDeEmbudo(metrica) ? SUBCONJUNTO_DEL_EMBUDO[metrica] : null;
  // Deals creados se abre por la etapa de hoy del deal, que es opcional; un paso del embudo no es una etapa.
  if (metrica === "deals_creados" && etapa !== undefined) return (ETAPAS_EN_ORDEN as readonly string[]).includes(etapa) && antiguedad === undefined;
  return (pide === "etapa") === (etapa !== undefined)
    && (pide === "antiguedad") === (antiguedad !== undefined);
}

type ClaveDeFiltro = keyof typeof camposDeFiltrosDeLista;
const CLAVES_DE_FILTRO = Object.keys(camposDeFiltrosDeLista) as ClaveDeFiltro[];

/** Los juegos mínimos de filtros con los que la lista de una métrica existe. */
function juegosMinimos(metrica: FiltrosDeLista["metrica"]): Partial<FiltrosDeLista>[] {
  if (metrica === "pauta_meta") return [{ nivel: "total", paso: "venta" }, { nivel: "campana", id: "x", paso: "venta" }];
  const pide = esMetricaDeEmbudo(metrica) ? SUBCONJUNTO_DEL_EMBUDO[metrica] : null;
  return [pide ? { [pide]: valoresDe(pide)[0] } : {}];
}

function valoresDe(clave: ClaveDeFiltro): readonly string[] {
  const campo: z.ZodType = camposDeFiltrosDeLista[clave].unwrap();
  return campo instanceof z.ZodEnum ? campo.options as string[] : ["x"];
}

/** Por qué una combinación no tiene lista y qué filtros sí caben: prueba variantes contra `combinacionDeFiltrosValida`, sin repetir su regla. */
export function porQueNoHayLista(filtros: FiltrosDeLista, quien: { esAdmin: boolean }): string {
  const { metrica } = filtros;
  const juegos = juegosMinimos(metrica);
  const vale = (variante: Partial<FiltrosDeLista>) => combinacionDeFiltrosValida({ metrica, ...variante }, quien);
  const cabe = (clave: ClaveDeFiltro, valor: string) => juegos.some((juego) => vale({ ...juego, [clave]: valor }));
  const admitidos = CLAVES_DE_FILTRO.filter((clave) => valoresDe(clave).some((valor) => cabe(clave, valor)));
  const dados = CLAVES_DE_FILTRO.filter((clave) => filtros[clave] !== undefined);
  const sobran = dados.filter((clave) => !cabe(clave, filtros[clave]!));
  const faltan = CLAVES_DE_FILTRO.filter((clave) => filtros[clave] === undefined && juegos.every((juego) => clave in juego));
  const alQuitar = dados.filter((clave) => vale({ ...filtros, [clave]: undefined }));
  const alAgregar = CLAVES_DE_FILTRO.filter((clave) => filtros[clave] === undefined && valoresDe(clave).some((valor) => vale({ ...filtros, [clave]: valor })));
  // Las listas donde la etapa sí cabe: sin ellas, «no admite etapa» no dice a dónde ir.
  const listasQueLoAdmiten = (clave: ClaveDeFiltro) => {
    if (clave !== "etapa") return "";
    const listas = METRICAS_DE_LISTA.filter((otra) => otra !== metrica
      && juegosMinimos(otra).some((juego) => combinacionDeFiltrosValida({ ...juego, metrica: otra, [clave]: filtros[clave] }, quien)));
    return listas.length > 0 && listas.length <= 8 ? ` (la admiten: ${listas.join(", ")})` : "";
  };
  const motivos = [
    ...sobran.map((clave) => `no admite ${clave}${admitidos.includes(clave) ? ` ${filtros[clave]}` : ""}${listasQueLoAdmiten(clave)}`),
    ...faltan.map((clave) => `necesita ${clave}`),
  ];
  if (motivos.length === 0) {
    motivos.push(alAgregar.length > 0 ? `con esos filtros necesita ${alAgregar.join(" o ")}`
      : alQuitar.length > 1 ? `no admite juntos ${alQuitar.join(" y ")}` : `con esos filtros no admite ${alQuitar.join()}`);
  }
  return `La lista de ${metrica} ${motivos.join(", ")}. Filtros que admite, además del periodo y la cohorte: ${admitidos.join(", ")}.`;
}

export function normalizarFiltrosDeOrigen<T extends Pick<FiltrosDeLista, "source" | "medium" | "canal" | "campaign">>(filtros: T) {
  return {
    source: filtros.source === "__null__" ? null : filtros.source,
    medium: filtros.medium === "__null__" ? null : filtros.medium,
    canal: filtros.canal === "__null__" ? null : filtros.canal,
    campaign: filtros.campaign === "__null__" ? null : filtros.campaign,
  };
}

/** Listas de la tabla de Pauta que admiten el corte de Meta con el filtro de área de la tabla. */
export function listaDeTablaAdmiteCorte(metrica: Metrica, area: string | undefined): boolean {
  return area === "paid" && ["agendas_creadas", "cierres", "agendas", "citas_debidas", "citas_sin_marcar", "shows"].includes(metrica);
}

/**
 * Las cuatro listas del embudo comercial admiten el corte de pauta (campaña o anuncio): la tabla por
 * campaña y anuncio de «¿Qué trae ventas?» abre cada celda con su corte (458). A diferencia de la tabla
 * semanal de Pauta, el corte no exige el filtro de área.
 */
export function listaDelEmbudoComercialAdmiteCorte(metrica: Metrica): boolean {
  return metrica.startsWith("embudo_comercial_");
}

/**
 * Los filtros de la URL de una lista, ya validados, en la forma que lee `vistaDeLista`. La pantalla y su CSV arman la
 * entrada aquí, así que el archivo exporta exactamente lo que la persona ve: un filtro que la pantalla lea y el CSV no
 * (el SKU por nombre lo era) no puede volver a pasar. El SKU sale de `filtrosDeSkuDeLaUrl` (514: solo por nombre).
 */
export function entradaDeLaUrl(
  filtros: FiltrosDeLista & { cohorte?: FiltroDeCohorte },
  busqueda: Record<string, unknown>,
): Omit<EntradaDeLista, "programId" | "hoy" | "pagina" | "busqueda"> {
  const origen = normalizarFiltrosDeOrigen(filtros);
  return {
    metrica: filtros.metrica,
    codigoCloser: filtros.closer,
    moneda: filtros.moneda,
    cohorteId: filtros.cohorte,
    ...filtrosDeSkuDeLaUrl(busqueda),
    soloCupo: filtros.cupo === "ocupa",
    origenDeal: filtros.origen,
    tipoDeCita: filtros.tipo_de_cita,
    confirmacion: filtros.confirmacion,
    etapa: filtros.etapa,
    antiguedad: filtros.antiguedad,
    source: origen.source,
    medium: origen.medium,
    campaign: origen.campaign,
    resultado: filtros.resultado,
    categoria: filtros.categoria,
    tipo: filtros.tipo,
    orden: filtros.orden,
    area: filtros.area,
    canal: origen.canal,
    escalon: filtros.escalon,
    grupo: filtros.grupo,
    calidad: filtros.calidad,
    pago: filtros.pago,
    nivel: filtros.nivel,
    idMeta: filtros.id,
    paso: filtros.paso,
    tramo: filtros.tramo,
  };
}
