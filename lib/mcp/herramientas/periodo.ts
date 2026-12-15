import { z } from "zod";
import { diasEntre } from "@/lib/dias-habiles";
import { ErrorDeApp } from "@/lib/errors";
import { atajosDePeriodo, esquemaDeMes, type AtajoDePeriodo } from "@/lib/periodo";
import { esFecha } from "@/lib/rangos";

const PERIODOS_MCP = [
  ...(Object.keys(atajosDePeriodo) as AtajoDePeriodo[]),
  "custom",
] as const;

const fechaBogota = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Usa una fecha AAAA-MM-DD de Bogotá.");

/** El periodo de toda herramienta: un atajo, `custom` con sus dos fechas o un mes AAAA-MM. */
const campoDePeriodoMcp = z.union([z.enum(PERIODOS_MCP), esquemaDeMes]);

export const camposDePeriodoMcp = {
  // La regla es la de la pantalla (377, `elegirCohorteDelHub`): «Desde el inicio» arranca en lo primero de la cohorte
  // elegida y, sin elegir, de la activa. Se dice aquí, en el campo que comparten todas las herramientas, para que nadie
  // lo lea como la historia completa del programa.
  periodo: campoDePeriodoMcp.describe(
    "Un atajo, `custom` (con desde y hasta) o un mes AAAA-MM. `desde_el_inicio` empieza en lo primero que pasó en la "
      + "cohorte del filtro o, sin filtro, en la cohorte activa del programa: no es toda la historia. Para toda la "
      + "historia usa `custom` desde la fecha más antigua.",
  ),
  desde: fechaBogota.optional(),
  hasta: fechaBogota.optional(),
};

/** El filtro de fecha de Leads y del tablero: el mismo periodo, con las fechas que usa la URL de su pantalla. */
export const camposDeFiltroDeFechaMcp = {
  periodo: campoDePeriodoMcp.optional().describe("Un atajo, `custom` (con a_desde y a_hasta) o un mes AAAA-MM. Sin él, a_desde y a_hasta juntos son un periodo custom."),
  a_desde: fechaBogota.optional(),
  a_hasta: fechaBogota.optional(),
};

/**
 * Diez años. El Hub dibuja un punto por día: medido en local, `resumen_del_hub` tarda ~0,4 s con 11 años, ~4 s con 100 y
 * más de 40 s con 1.100 (1900 a 2999, que termina en error interno). El negocio tiene pocos años de datos.
 */
export const MAXIMO_DE_DIAS_DE_UN_RANGO_MCP = 3660;

/** La pantalla vuelve a Hoy con un aviso cuando la fecha no existe; el MCP no inventa un periodo: falla con la causa. */
export function revisarRangoDeFechasMcp(desde: string, hasta: string, campos: readonly [string, string] = ["desde", "hasta"]): void {
  for (const [campo, valor] of [[campos[0], desde], [campos[1], hasta]] as const) {
    if (!esFecha(valor)) throw new ErrorDeApp(`${campo} (${valor}) no es una fecha que exista. Usa AAAA-MM-DD de Bogotá.`, 422, "fecha_imposible");
  }
  if (desde > hasta) throw new ErrorDeApp(`${campos[0]} (${desde}) es posterior a ${campos[1]} (${hasta}).`, 422, "rango_invertido");
  const dias = diasEntre(desde, hasta) + 1;
  if (dias > MAXIMO_DE_DIAS_DE_UN_RANGO_MCP) {
    throw new ErrorDeApp(`El rango tiene ${dias} días y el máximo es ${MAXIMO_DE_DIAS_DE_UN_RANGO_MCP} (10 años). Pide un rango más corto.`, 422, "rango_muy_largo");
  }
}

/** Los nombres de las dos fechas de un periodo `custom`: `desde`/`hasta` en las cifras, `a_desde`/`a_hasta` en los filtros de las listas. */
export type FechasDelPeriodo = readonly [string, string];

/** Las fechas que usa una entrada con periodo, o null si la herramienta no tiene periodo. */
export function fechasDelPeriodo(forma: Record<string, unknown>): FechasDelPeriodo | null {
  if (!("periodo" in forma)) return null;
  return "a_desde" in forma ? ["a_desde", "a_hasta"] : ["desde", "hasta"];
}

/**
 * La única revisión del periodo pedido; `ejecutarHerramienta` la corre antes de toda herramienta con periodo, así que ninguna
 * la puede olvidar. Las fechas van con `custom` y solo con él (sin periodo, en los filtros, las dos juntas son un custom).
 */
export function revisarPeriodoMcp(entrada: Record<string, unknown>, [campoDesde, campoHasta]: FechasDelPeriodo): void {
  const periodo = entrada.periodo as string | undefined;
  const desde = entrada[campoDesde] as string | undefined;
  const hasta = entrada[campoHasta] as string | undefined;
  if (periodo === "custom" && (!desde || !hasta)) {
    throw new ErrorDeApp(`Un periodo custom necesita ${campoDesde} y ${campoHasta}.`, 400, "periodo_custom_sin_fechas");
  }
  if (periodo !== undefined && periodo !== "custom" && (desde || hasta)) {
    throw new ErrorDeApp(`${campoDesde} y ${campoHasta} solo se usan con el periodo custom.`, 400, "periodo_fechas_sin_custom");
  }
  if (!desde !== !hasta) throw new ErrorDeApp(`${campoDesde} y ${campoHasta} van juntos.`, 400, "periodo_custom_sin_fechas");
  if (desde && hasta) revisarRangoDeFechasMcp(desde, hasta, [campoDesde, campoHasta]);
}

export interface EntradaDePeriodoMcp {
  /** Un atajo, `custom` (con desde y hasta) o un mes concreto `AAAA-MM`. */
  periodo: (typeof PERIODOS_MCP)[number] | string;
  desde?: string;
  hasta?: string;
}

/** El atajo que la vista dibuja: un mes concreto es un periodo `custom`. */
export function presetDePeriodoMcp(entrada: EntradaDePeriodoMcp): AtajoDePeriodo | "custom" {
  return (PERIODOS_MCP as readonly string[]).includes(entrada.periodo)
    ? (entrada.periodo as AtajoDePeriodo | "custom")
    : "custom";
}

/** El periodo ya revisado (`revisarPeriodoMcp`) en la forma de la URL del Hub. */
export function busquedaDePeriodoMcp(entrada: EntradaDePeriodoMcp) {
  return {
    periodo: entrada.periodo,
    ...(entrada.desde ? { a_desde: entrada.desde } : {}),
    ...(entrada.hasta ? { a_hasta: entrada.hasta } : {}),
    comparar: "no",
  };
}

/** Por qué un rango que toca el pasado trae menos horas de las que parece: Calendly nunca ofrece una hora que ya pasó. */
export function avisoDelRango(desde: string, hasta: string, hoy: string): string | null {
  if (hasta < hoy) return "Todo el rango ya pasó: Calendly no ofrece horas pasadas, por eso no hay ninguna. Consulta desde hoy.";
  if (desde <= hoy) return "Las horas de hoy que ya pasaron, y los días anteriores a hoy, no se ofrecen.";
  return null;
}
