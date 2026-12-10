import { z } from "zod";
import { ErrorDeApp } from "@/lib/errors";
import { atajosDePeriodo, esquemaDeMes, type AtajoDePeriodo } from "@/lib/periodo";

const PERIODOS_MCP = [
  ...(Object.keys(atajosDePeriodo) as AtajoDePeriodo[]),
  "custom",
] as const;

const fechaBogota = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Usa una fecha AAAA-MM-DD de Bogotá.");

export const camposDePeriodoMcp = {
  // La regla es la de la pantalla (377, `elegirCohorteDelHub`): «Desde el inicio» arranca en lo primero de la cohorte
  // elegida y, sin elegir, de la activa. Se dice aquí, en el campo que comparten todas las herramientas, para que nadie
  // lo lea como la historia completa del programa.
  periodo: z.union([z.enum(PERIODOS_MCP), esquemaDeMes]).describe(
    "Un atajo, `custom` (con desde y hasta) o un mes AAAA-MM. `desde_el_inicio` empieza en lo primero que pasó en la "
      + "cohorte del filtro o, sin filtro, en la cohorte activa del programa: no es toda la historia. Para toda la "
      + "historia usa `custom` desde la fecha más antigua.",
  ),
  desde: fechaBogota.optional(),
  hasta: fechaBogota.optional(),
};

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

export function busquedaDePeriodoMcp(entrada: EntradaDePeriodoMcp) {
  if (entrada.periodo === "custom" && (!entrada.desde || !entrada.hasta)) {
    throw new ErrorDeApp("Un periodo custom necesita desde y hasta.", 400, "periodo_custom_sin_fechas");
  }
  if (entrada.periodo !== "custom" && (entrada.desde || entrada.hasta)) {
    throw new ErrorDeApp("Desde y hasta solo se usan con el periodo custom.", 400, "periodo_fechas_sin_custom");
  }
  return {
    periodo: entrada.periodo,
    ...(entrada.desde ? { a_desde: entrada.desde } : {}),
    ...(entrada.hasta ? { a_hasta: entrada.hasta } : {}),
    comparar: "no",
  };
}
