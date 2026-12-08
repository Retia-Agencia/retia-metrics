/** El norte recibe los cuatro cuadrantes ya calculados. No sigue los filtros del Hub. Módulo puro (419 E-2). */
import { fecha, num } from "@/lib/format";
import type { DesglosePorSku, FilaDelDesglose } from "@/lib/metas/desglose-por-sku";
import { armarCifra, type CifraDeMetrica, type EntradaDeCifra, type ExplicacionDeConcepto } from "@/lib/metricas/cifra";
import type { CeldaDeMeta, CuadranteDeMeta, VamosALlegar } from "@/lib/queries/vamos-a-llegar";

export const CONCEPTOS_DEL_NORTE = ["llevamos", "vendido", "faltan", "esperado_a_hoy", "por_dia_habil", "proyeccion"] as const;
export type ExplicacionesDelNorte = Record<(typeof CONCEPTOS_DEL_NORTE)[number], ExplicacionDeConcepto>;
export interface CifrasDeMeta {
  llevamos: CifraDeMetrica;
  faltan: CifraDeMetrica;
  esperado: CifraDeMetrica;
  porDiaHabil?: CifraDeMetrica;
  proyeccion: CifraDeMetrica | null;
}

/** Los conceptos de cupos que se escriben con su decimal, como la barra ("de 8,8 · a hoy 4,6"): la misma cantidad, una forma. */
const CUPOS_CON_DECIMAL = new Set<keyof ExplicacionesDelNorte>(["faltan", "esperado_a_hoy", "por_dia_habil"]);
type ListaDelNorte = NonNullable<EntradaDeCifra["lista"]>;
/** La lista de cierres de cada horizonte; cuenta lo mismo que Llevamos (`tests/norte-evidencia.test.ts`). */
export interface ListasDelNorte { mes?: ListaDelNorte; cohorte?: ListaDelNorte }

/** Lo que una celda del norte necesita además de sus números: el horizonte, sus chips y de dónde sale su meta. */
interface ContextoDeCelda {
  explicaciones: ExplicacionesDelNorte;
  filtros: ReadonlyArray<readonly [string, string]>;
  periodo: string;
  proyectar: boolean;
  conPorDiaHabil: boolean;
  razon: string | null;
  lista?: ListaDelNorte;
  ventasSinValorVendido: number;
  origenDeLaMeta: string;
  dias: string;
  notas?: ReadonlyArray<readonly [string, string]>;
  /** Notas solo de Llevamos (y Vendido): lo que su conteo incluye y el resto de la celda no necesita decir. */
  notasDeLlevamos?: ReadonlyArray<readonly [string, string]>;
  /**
   * Qué mide cada concepto cuando la celda no es de la cohorte (un SKU del desglose): el registro dice «la cohorte»,
   * y «Cómo se calcula» de un SKU tiene que nombrar al SKU. Sin esto se usa el texto del registro.
   */
  textos?: Partial<Record<keyof ExplicacionesDelNorte, Pick<ExplicacionDeConcepto, "que"> & Partial<Pick<ExplicacionDeConcepto, "variables">>>>;
}

/**
 * Las cifras de UNA celda (cupos o USD) de un horizonte: la cohorte, el mes o un SKU del desglose (ADR 0151 punto 4).
 * Una sola forma de armarlas, para que el SKU explique sus cifras con las mismas palabras que el total.
 */
function cifrasDeCelda(c: CeldaDeMeta, moneda: boolean, x: ContextoDeCelda): CifrasDeMeta {
  const parcial = moneda && x.ventasSinValorVendido > 0
    ? `${num(x.ventasSinValorVendido)} ventas no tienen valor vendido: el total está incompleto.` : undefined;
  const cifra = (concepto: keyof ExplicacionesDelNorte, valor: number | null, motivo?: string) => armarCifra({
    concepto, explicacion: { ...x.explicaciones[concepto], ...x.textos?.[concepto], unidad: moneda ? "usd" : CUPOS_CON_DECIMAL.has(concepto) ? "decimal" : x.explicaciones[concepto].unidad },
    valor, motivo: valor === null ? motivo ?? (c.meta === null ? "Sin meta configurada" : "Faltan las fechas de la ventana de ventas") : undefined,
    filtros: x.filtros, periodo: x.periodo, parcial: concepto === "esperado_a_hoy" ? undefined : parcial,
    notas: concepto === "llevamos" || concepto === "vendido" ? [...(x.notas ?? []), ...(x.notasDeLlevamos ?? [])] : x.notas,
    ...(concepto === "llevamos" || concepto === "vendido" ? {
      estado: c.esperado === null ? undefined : { fuente: "esperado" as const, llevamos: c.llevamos, esperado: c.esperado },
      avance: c.meta !== null && c.meta > 0 && c.esperado !== null ? {
        llevamos: c.llevamos, meta: c.meta, esperado: c.esperado, fraccionDeTiempo: c.esperado / c.meta,
        de: moneda ? "valor vendido" : "cupos", ambito: x.periodo,
        origenDeLaMeta: x.origenDeLaMeta, dias: x.dias,
      } : undefined,
      linea: c.meta === null ? { antes: "Sin meta configurada" } : undefined,
      lista: x.lista,
    } : {}),
  });
  return {
    llevamos: cifra(moneda ? "vendido" : "llevamos", c.llevamos),
    faltan: cifra("faltan", c.faltan), esperado: cifra("esperado_a_hoy", c.esperado),
    ...(x.conPorDiaHabil ? { porDiaHabil: cifra("por_dia_habil", c.porDiaHabil) } : {}),
    proyeccion: x.proyectar ? cifra("proyeccion", c.proyeccion, x.razon ?? "No hay ritmo suficiente para proyectar") : null,
  };
}

export function cifrasDelNorte(e: { datos: VamosALlegar; programa: string; explicaciones: ExplicacionesDelNorte; listas?: ListasDelNorte }) {
  const filtros = [["Programa", e.programa]] as const;
  const cuadrante = (q: CuadranteDeMeta, periodo: string, proyectar: boolean, conPorDiaHabil: boolean, razon: string | null, lista?: ListaDelNorte) => {
    const contexto: ContextoDeCelda = {
      explicaciones: e.explicaciones, filtros, periodo, proyectar, conPorDiaHabil, razon, lista,
      ventasSinValorVendido: q.ventasSinValorVendido,
      origenDeLaMeta: "La meta configurada para este horizonte de ventas.", dias: "días hábiles de la ventana de ventas",
    };
    return { cupos: cifrasDeCelda(q.cupos, false, contexto), usd: cifrasDeCelda(q.usd, true, contexto) };
  };
  return {
    mes: cuadrante(e.datos.mes.cuadrante, `mes de ${e.datos.mes.nombre}`, false, false, null, e.listas?.mes),
    cohorte: e.datos.cohorte ? cuadrante(e.datos.cohorte.cuadrante, `cohorte ${e.datos.cohorte.codigo} hasta hoy`, true, true, e.datos.cohorte.razonProyeccion, e.listas?.cohorte) : null,
  };
}

/** Lo que mide cada cifra de un SKU del desglose, con el SKU como sujeto (el registro habla de la cohorte). */
const TEXTOS_DEL_SKU: NonNullable<ContextoDeCelda["textos"]> = {
  llevamos: {
    que: "Cuántas ventas lleva el SKU desde que empezó su venta hasta hoy.",
    variables: [{ nombre: "Ventas del SKU", explicacion: "Las ventas que ocupan un cupo de este SKU. La venta de un SKU que no cuenta como cupo, como un 1:1, no suma." }],
  },
  faltan: {
    que: "Cuántas ventas le faltan al SKU para su meta.",
    variables: [{ nombre: "Faltan", explicacion: "No baja de cero. Llevamos son las ventas del SKU hasta hoy." }],
  },
  esperado_a_hoy: { que: "Cuántas ventas debería llevar el SKU hoy si vendiera parejo en su ventana de ventas." },
  por_dia_habil: { que: "Cuántas ventas del SKU hay que cerrar por día hábil que le queda para llegar a su meta." },
  proyeccion: { que: "Cuántas ventas tendrá el SKU al cierre de su venta si se mantiene el ritmo de hoy." },
};

/** Un SKU del desglose con sus cifras de cupos, listas para la tarjeta. */
export interface CifrasDeSku {
  sku: FilaDelDesglose["sku"];
  cupos: CifrasDeMeta;
}

/**
 * Las cifras de cupos de cada SKU del desglose (ADR 0151 punto 4), con la misma explicación que el total más su
 * ventana: «Cómo se calcula» dice que la meta es del SKU y que esperado, por día hábil y proyección se miden con sus
 * propios días hábiles. Vacío si no hay desglose (menos de dos SKUs con cupo).
 */
export function cifrasDelDesglose(e: {
  desglose: DesglosePorSku | null;
  programa: string;
  explicaciones: ExplicacionesDelNorte;
  /** La lista de ventas de cada SKU, por id: sus primeras ventas y su Llevamos (`leerVistaPreviaPorSku`). */
  listas?: ReadonlyMap<string, ListaDelNorte>;
}): CifrasDeSku[] {
  return (e.desglose?.filas ?? []).map((fila) => {
    const { sku } = fila;
    const ventana = sku.inicioVentas && sku.cierreVentas ? `del ${fecha(sku.inicioVentas)} al ${fecha(sku.cierreVentas)}` : null;
    return {
      sku,
      cupos: cifrasDeCelda(fila.cupos, false, {
        explicaciones: e.explicaciones,
        filtros: [["Programa", e.programa], ["SKU", sku.nombre]],
        periodo: `SKU ${sku.nombre} hasta hoy`,
        proyectar: true,
        conPorDiaHabil: true,
        razon: fila.razonProyeccion,
        lista: e.listas?.get(sku.id),
        ventasSinValorVendido: 0,
        origenDeLaMeta: "La meta de cupos de este SKU. La meta de la cohorte es la suma de las metas de sus SKUs con cupo.",
        dias: ventana ? `días hábiles de la ventana de ventas del SKU (${ventana})` : "días hábiles de la ventana de ventas del SKU",
        notas: [["Ventana del SKU", ventana
          ? `Vende ${ventana}. Esperado a hoy, por día hábil y proyección de este SKU usan solo sus días hábiles, no los de la cohorte.`
          : "Este SKU no tiene fechas de venta: sin ellas no hay esperado a hoy, por día hábil ni proyección."]],
        textos: TEXTOS_DEL_SKU,
        notasDeLlevamos: [["Venta con dos SKUs", "Una venta que lleva dos SKUs con cupo de esta cohorte (por ejemplo Virtual y Presencial) ocupa un cupo en cada uno, pero en el total de la cohorte cuenta una sola vez. Por eso lo que llevan los SKUs puede sumar más que lo que lleva la cohorte."]],
      }),
    };
  });
}
