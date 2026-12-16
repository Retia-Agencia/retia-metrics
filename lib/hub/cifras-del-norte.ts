/** El norte recibe los cuatro cuadrantes ya calculados. No sigue los filtros del Hub. Módulo puro (419 E-2). */
import { fecha } from "@/lib/format";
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
/** Los cupos de cada horizonte y los mismos con su precio; cuentan lo mismo que Llevamos (`tests/norte-evidencia.test.ts`). */
type ListasDelHorizonte = Record<"cupos" | "usd", ListaDelNorte>;
export interface ListasDelNorte { mes?: ListasDelHorizonte; cohorte?: ListasDelHorizonte }

/** Lo que una celda del norte necesita además de sus números: el horizonte, sus chips y de dónde sale su meta. */
interface ContextoDeCelda {
  explicaciones: ExplicacionesDelNorte;
  filtros: ReadonlyArray<readonly [string, string]>;
  periodo: string;
  proyectar: boolean;
  conPorDiaHabil: boolean;
  razon: string | null;
  lista?: ListaDelNorte;
  origenDeLaMeta: string;
  dias: string;
  notas?: ReadonlyArray<readonly [string, string]>;
  /**
   * Qué mide cada concepto cuando el texto del registro no describe esta celda: un SKU del desglose tiene que nombrar al
   * SKU, y el USD suma solo cupos. Sin esto se usa el texto del registro.
   */
  textos?: Partial<Record<keyof ExplicacionesDelNorte, Pick<ExplicacionDeConcepto, "que"> & Partial<Pick<ExplicacionDeConcepto, "formula" | "variables">>>>;
}

/**
 * Las cifras de UNA celda (cupos o USD) de un horizonte: la cohorte, el mes o un SKU del desglose (ADR 0151 punto 4).
 * Una sola forma de armarlas, para que el SKU explique sus cifras con las mismas palabras que el total.
 */
function cifrasDeCelda(c: CeldaDeMeta, moneda: boolean, x: ContextoDeCelda): CifrasDeMeta {
  const cifra = (concepto: keyof ExplicacionesDelNorte, valor: number | null, motivo?: string) => armarCifra({
    concepto, explicacion: { ...x.explicaciones[concepto], ...x.textos?.[concepto], unidad: moneda ? "usd" : CUPOS_CON_DECIMAL.has(concepto) ? "decimal" : x.explicaciones[concepto].unidad },
    valor, motivo: valor === null ? motivo ?? (c.meta === null ? "Sin meta configurada" : "Faltan las fechas de la ventana de ventas") : undefined,
    filtros: x.filtros, periodo: x.periodo,
    notas: x.notas,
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

/** El Vendido del norte se compara con una meta de cupos: no es el Vendido de Dinero, que suma también los 1:1. */
const TEXTOS_DEL_USD: NonNullable<ContextoDeCelda["textos"]> = {
  vendido: {
    que: "Cuánto suman, en dólares, los cupos vendidos que cuenta Llevamos: el valor pactado, no lo que ya entró a caja.",
    formula: { forma: "suma", terminos: ["valor vendido de cada cupo"] },
    variables: [{ nombre: "Solo cupos", explicacion: "Un SKU que no ocupa cupo, como un 1:1, no suma aquí. Si hubo ventas de esas, esta cifra es menor que el Vendido de Dinero." }],
  },
};

export function cifrasDelNorte(e: { datos: VamosALlegar; programa: string; explicaciones: ExplicacionesDelNorte; listas?: ListasDelNorte }) {
  const filtros = [["Programa", e.programa]] as const;
  const cuadrante = (q: CuadranteDeMeta, periodo: string, proyectar: boolean, conPorDiaHabil: boolean, razon: string | null, listas?: ListasDelHorizonte) => {
    const contexto: ContextoDeCelda = {
      explicaciones: e.explicaciones, filtros, periodo, proyectar, conPorDiaHabil, razon,
      origenDeLaMeta: "La meta configurada para este horizonte de ventas.", dias: "días hábiles de la ventana de ventas",
    };
    return { cupos: cifrasDeCelda(q.cupos, false, { ...contexto, lista: listas?.cupos }), usd: cifrasDeCelda(q.usd, true, { ...contexto, lista: listas?.usd, textos: TEXTOS_DEL_USD }) };
  };
  return {
    mes: cuadrante(e.datos.mes.cuadrante, `mes de ${e.datos.mes.nombre}`, false, false, null, e.listas?.mes),
    cohorte: e.datos.cohorte ? cuadrante(e.datos.cohorte.cuadrante, `cohorte ${e.datos.cohorte.codigo} hasta hoy`, true, true, e.datos.cohorte.razonProyeccion, e.listas?.cohorte) : null,
  };
}

/** Lo que mide cada cifra de un SKU del desglose, con el SKU como sujeto (el registro habla de la cohorte). */
const TEXTOS_DEL_SKU: NonNullable<ContextoDeCelda["textos"]> = {
  llevamos: {
    que: "Cuántos cupos lleva vendidos el SKU desde que empezó su venta hasta hoy.",
    variables: [{ nombre: "Cupos del SKU", explicacion: "Cada puesto vendido de este SKU. Si una persona compra cinco, suma cinco." }],
  },
  faltan: {
    que: "Cuántos cupos le faltan al SKU para su meta.",
    variables: [{ nombre: "Faltan", explicacion: "No baja de cero. Llevamos son los cupos vendidos del SKU hasta hoy." }],
  },
  esperado_a_hoy: { que: "Cuántos cupos debería llevar el SKU hoy si vendiera parejo en su ventana de ventas." },
  por_dia_habil: { que: "Cuántos cupos del SKU hay que vender por día hábil que le queda para llegar a su meta." },
  proyeccion: { que: "Cuántos cupos tendrá vendidos el SKU al cierre de su venta si se mantiene el ritmo de hoy." },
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
  /** La lista de cupos de cada SKU, por id: sus primeros cupos y su Llevamos (`leerVistaPreviaPorSku`). */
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
        origenDeLaMeta: "La meta de cupos de este SKU. La meta de la cohorte es la suma de las metas de sus SKUs con cupo.",
        dias: ventana ? `días hábiles de la ventana de ventas del SKU (${ventana})` : "días hábiles de la ventana de ventas del SKU",
        notas: [["Ventana del SKU", ventana
          ? `Vende ${ventana}. Esperado a hoy, por día hábil y proyección de este SKU usan solo sus días hábiles, no los de la cohorte.`
          : "Este SKU no tiene fechas de venta: sin ellas no hay esperado a hoy, por día hábil ni proyección."]],
        textos: TEXTOS_DEL_SKU,
      }),
    };
  });
}
