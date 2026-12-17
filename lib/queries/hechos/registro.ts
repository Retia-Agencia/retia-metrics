import * as abono from "@/lib/queries/hechos/abono";
import * as agenda from "@/lib/queries/hechos/agenda";
import * as cita from "@/lib/queries/hechos/cita";
import * as deal from "@/lib/queries/hechos/deal";
import * as envio from "@/lib/queries/hechos/envio";
import * as gasto from "@/lib/queries/hechos/gasto";
import * as linea from "@/lib/queries/hechos/linea";
import * as venta from "@/lib/queries/hechos/venta";
import type { DimensionAbono, MedidaAbono } from "@/lib/queries/hechos/abono";
import type { DimensionAgenda, MedidaAgenda } from "@/lib/queries/hechos/agenda";
import type { DimensionCita, MedidaCita } from "@/lib/queries/hechos/cita";
import type { DimensionDeal, MedidaDeal } from "@/lib/queries/hechos/deal";
import type { DimensionEnvio, MedidaEnvio } from "@/lib/queries/hechos/envio";
import type { DimensionGasto, MedidaGasto } from "@/lib/queries/hechos/gasto";
import type { DimensionLinea, MedidaLinea } from "@/lib/queries/hechos/linea";
import type { DimensionVenta, MedidaVenta } from "@/lib/queries/hechos/venta";
import type { Db } from "@/lib/db/tipos";
import type { ConsultaAgrupada, ConsultaDeLista, ListaPaginada } from "@/lib/queries/hechos/dimensiones";
import { FILTROS_DE_SKU } from "@/lib/queries/filtros-de-sku";
import { VALORES_DE_RESULTADO_DE_CITA, VALORES_DE_TIPO_DE_CITA } from "@/lib/queries/hechos/cita";
import { AREAS, NOMBRE_DE_AREA } from "@/lib/atribucion/canal";
import { ETAPAS, NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { MONEDAS_GUARDADAS } from "@/lib/monedas";
import { GRUPOS_DE_VENTA } from "@/lib/queries/escalera";
import { NOMBRE_DE_GRUPO_DE_CIERRE } from "@/lib/escalones";

export type HechoConsultable = "envio" | "agenda" | "cita" | "venta" | "abono" | "gasto" | "linea" | "deal";

function listaExacta<U extends string>() {
  return <A extends readonly U[]>(valores: A & (Exclude<U, A[number]> extends never ? unknown : never)) => valores;
}

/** Lo que el MCP llama «envíos»: completos y parciales sin completar. Cada fila declara el universo (`tipo` los separa). */
export const UNIVERSO_DE_ENVIO_CONSULTABLE = "completos_y_parciales" as const;
const envioConsultable = {
  agrupar: (db: Db, o: Parameters<typeof envio.agrupar>[1] extends infer T ? Omit<T & object, "universo"> : never) => envio.agrupar(db, { ...(o as object), universo: UNIVERSO_DE_ENVIO_CONSULTABLE } as Parameters<typeof envio.agrupar>[1]),
  contarGrupos: (db: Db, o: Parameters<typeof envio.contarGrupos>[1] extends infer T ? Omit<T & object, "universo"> : never) => envio.contarGrupos(db, { ...(o as object), universo: UNIVERSO_DE_ENVIO_CONSULTABLE } as Parameters<typeof envio.contarGrupos>[1]),
  listar: (db: Db, o: Parameters<typeof envio.listar>[1] extends infer T ? Omit<T & object, "universo"> : never) => envio.listar(db, { ...(o as object), universo: UNIVERSO_DE_ENVIO_CONSULTABLE } as Parameters<typeof envio.listar>[1]),
};

const dimensionesEnvio = listaExacta<DimensionEnvio>()(["tipo", "dia", "semana", "mes", "area", "canal", "cuenta", "campana", "fuente", "utm_source", "utm_medium", "conjunto", "anuncio", "categoria"] as const);
const dimensionesAgenda = [...listaExacta<DimensionAgenda>()(["dia", "semana", "mes", "hora", "area", "canal", "cuenta", "campana", "utm_source", "utm_medium", "conjunto", "anuncio", "categoria", "tiene_envio", "dueno", "cohorte", "etapa"] as const), ...FILTROS_DE_SKU];
const dimensionesCita = [...listaExacta<DimensionCita>()(["dia", "semana", "mes", "area", "canal", "cuenta", "dueno", "cohorte", "etapa", "ocurrio", "resultado", "tipo"] as const), ...FILTROS_DE_SKU];
const dimensionesVenta = [...listaExacta<DimensionVenta>()(["dia", "semana", "mes", "area", "canal", "cuenta", "campana", "conjunto", "anuncio", "dueno", "cohorte", "grupo_de_cierre"] as const), ...FILTROS_DE_SKU];
const dimensionesAbono = [...listaExacta<DimensionAbono>()(["dia", "semana", "mes", "moneda", "plataforma", "registrado_por", "dueno", "cohorte"] as const), ...FILTROS_DE_SKU];
const dimensionesLinea = [...listaExacta<Exclude<DimensionLinea, (typeof FILTROS_DE_SKU)[number]>>()(["dia", "semana", "mes", "dueno", "cohorte"] as const), ...FILTROS_DE_SKU];
const dimensionesDeal = [...listaExacta<DimensionDeal>()(["dia", "semana", "mes", "area", "canal", "cuenta", "dueno", "cohorte", "etapa"] as const), ...FILTROS_DE_SKU];
const dimensionesGasto = listaExacta<DimensionGasto>()(["dia", "semana", "mes", "moneda", "objeto_de_pauta", "cuenta_meta"] as const);

type ValorDeDimension = { valor: string; etiqueta: string };

const SI_NO: ValorDeDimension[] = [{ valor: "si", etiqueta: "Sí" }, { valor: "no", etiqueta: "No" }];
const AREAS_DE_ORIGEN: ValorDeDimension[] = AREAS.map((area) => ({ valor: area, etiqueta: NOMBRE_DE_AREA[area] }));
// Un deal sin envío de origen no tiene UTM que clasificar: agenda, cita, venta y deal lo dicen con este valor.
const AREAS_CON_DEAL_SIN_ENVIO: ValorDeDimension[] = [...AREAS_DE_ORIGEN, { valor: "sin_envio_origen", etiqueta: "Sin envío de origen" }];
const ETAPAS_DEL_DEAL: ValorDeDimension[] = ETAPAS.map((etapa) => ({ valor: etapa, etiqueta: NOMBRE_DE_ETAPA[etapa] }));
const HORAS_DEL_DIA: ValorDeDimension[] = Array.from({ length: 24 }, (_, hora) => String(hora).padStart(2, "0")).map((hora) => ({ valor: hora, etiqueta: `${hora}:00` }));
const MONEDAS_DEL_DINERO: ValorDeDimension[] = MONEDAS_GUARDADAS.map((moneda) => ({ valor: moneda, etiqueta: moneda }));

interface DefinicionDeHecho {
  dimensiones: readonly string[];
  medidas: readonly string[];
  camposDeLista: readonly string[];
  /** Las dimensiones de enum cerrado y sus valores en el código: un valor pedido fuera de ellos falla con la lista, nunca filtra a cero. */
  valoresDeDimensiones?: Readonly<Record<string, ReadonlyArray<ValorDeDimension>>>;
  modulo: {
    listar(db: Db, opciones: ConsultaDeLista<string, string>): Promise<ListaPaginada<Record<string, unknown>>>;
    agrupar(db: Db, opciones: ConsultaAgrupada<string, string>): Promise<Record<string, unknown>[]>;
    contarGrupos(db: Db, opciones: ConsultaAgrupada<string, string>): Promise<number>;
  };
}

/** El cast de `HECHOS_CONSULTABLES` no ve si a un módulo le falta una función: aquí falla el typecheck. */
type DefinicionFuente = Omit<DefinicionDeHecho, "modulo"> & {
  modulo: Record<keyof DefinicionDeHecho["modulo"], (db: Db, opciones: never) => Promise<unknown>>;
};

const definiciones = {
  envio: {
    dimensiones: dimensionesEnvio,
    medidas: ["envios"] as const satisfies readonly MedidaEnvio[],
    camposDeLista: ["id_del_envio", ...dimensionesEnvio],
    valoresDeDimensiones: { tipo: [{ valor: "completo", etiqueta: "Completo" }, { valor: "parcial", etiqueta: "Parcial" }], area: AREAS_DE_ORIGEN },
    modulo: envioConsultable,
  },
  agenda: {
    dimensiones: dimensionesAgenda,
    medidas: ["agendas"] as const satisfies readonly MedidaAgenda[],
    camposDeLista: ["id_de_la_llamada", "id_del_deal", "hora_minuto", ...dimensionesAgenda],
    valoresDeDimensiones: { area: AREAS_CON_DEAL_SIN_ENVIO, hora: HORAS_DEL_DIA, tiene_envio: SI_NO, etapa: ETAPAS_DEL_DEAL },
    modulo: agenda,
  },
  cita: {
    dimensiones: dimensionesCita,
    medidas: ["citas", "shows"] as const satisfies readonly MedidaCita[],
    camposDeLista: ["id_de_la_llamada", "id_del_deal", ...dimensionesCita],
    valoresDeDimensiones: { tipo: VALORES_DE_TIPO_DE_CITA, resultado: VALORES_DE_RESULTADO_DE_CITA, area: AREAS_CON_DEAL_SIN_ENVIO, ocurrio: SI_NO, etapa: ETAPAS_DEL_DEAL },
    modulo: cita,
  },
  venta: {
    dimensiones: dimensionesVenta,
    medidas: ["ventas"] as const satisfies readonly MedidaVenta[],
    // El grupo de cierre se agrupa y se filtra; la fila de la lista no lo trae (se calcula sobre toda la escalera del programa).
    camposDeLista: ["id_del_deal", ...dimensionesVenta.filter((dimension) => dimension !== "grupo_de_cierre")],
    valoresDeDimensiones: { area: AREAS_CON_DEAL_SIN_ENVIO, grupo_de_cierre: GRUPOS_DE_VENTA.map((grupo) => ({ valor: grupo, etiqueta: NOMBRE_DE_GRUPO_DE_CIERRE[grupo] })) },
    modulo: venta,
  },
  abono: {
    dimensiones: dimensionesAbono,
    medidas: ["abonos", "monto"] as const satisfies readonly MedidaAbono[],
    camposDeLista: ["id_del_abono", "id_del_deal", "monto", ...dimensionesAbono],
    valoresDeDimensiones: { moneda: MONEDAS_DEL_DINERO },
    modulo: abono,
  },
  linea: {
    dimensiones: dimensionesLinea,
    medidas: ["cupos", "lineas", "vendido"] as const satisfies readonly MedidaLinea[],
    camposDeLista: ["id_de_la_linea", "id_del_deal", ...dimensionesLinea, "cupos", "vendido"],
    modulo: linea,
  },
  deal: {
    dimensiones: dimensionesDeal,
    medidas: ["deals"] as const satisfies readonly MedidaDeal[],
    camposDeLista: ["id_del_deal", ...dimensionesDeal],
    valoresDeDimensiones: { area: AREAS_CON_DEAL_SIN_ENVIO, etapa: ETAPAS_DEL_DEAL },
    modulo: deal,
  },
  gasto: {
    dimensiones: dimensionesGasto,
    medidas: ["monto"] as const satisfies readonly MedidaGasto[],
    camposDeLista: ["monto", ...dimensionesGasto],
    valoresDeDimensiones: { moneda: MONEDAS_DEL_DINERO },
    modulo: gasto,
  },
} as const satisfies Record<HechoConsultable, DefinicionFuente>;

type DimensionConsultable = typeof definiciones[keyof typeof definiciones]["dimensiones"][number];

/**
 * Las dimensiones cuyos valores salen de los datos (no de un enum del código): un valor pedido se busca entre los que
 * existen, porque uno mal escrito filtraría a cero sin aviso. Dueño, cohorte y SKU tienen su propio resolvedor.
 */
export const DIMENSIONES_DE_VALOR_ABIERTO = ["canal", "cuenta", "campana", "fuente", "utm_source", "utm_medium", "conjunto", "anuncio", "categoria", "plataforma", "objeto_de_pauta", "cuenta_meta"] as const satisfies readonly DimensionConsultable[];

/** Dimensiones que describen el trabajo individual del equipo comercial. */
export const DIMENSIONES_DEL_EQUIPO_COMERCIAL = ["dueno", "registrado_por"] as const satisfies readonly DimensionConsultable[];

/** Las dimensiones de un hecho que puede usar quien ve (o no) el trabajo del equipo comercial. */
export function dimensionesVisibles(dimensiones: readonly string[], veEquipo: boolean): string[] {
  return dimensiones.filter((dimension) => veEquipo || !(DIMENSIONES_DEL_EQUIPO_COMERCIAL as readonly string[]).includes(dimension));
}

// Los módulos conservan dimensiones genéricas más estrechas; el registro valida aquí una sola vez
// el contrato común que consume la herramienta, sin repartir casts entre sus llamadores.
export const HECHOS_CONSULTABLES = definiciones as unknown as Record<HechoConsultable, DefinicionDeHecho>;
