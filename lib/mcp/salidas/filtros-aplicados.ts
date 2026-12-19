import { z } from "zod";
import type { FiltroAplicado } from "@/lib/queries/resolver-filtros";

/**
 * `filtros_aplicados` de toda herramienta: una forma y una derivación. La lista sale de la entrada ya validada, así que un
 * filtro nuevo aparece sin escribirlo en la salida. Una salida con bloques que el filtro no alcanza lo dice en `no_aplica_a`.
 */
export const filtroAplicado = z.object({
  campo: z.string().describe("Argumento de la entrada que filtró, con el nombre con que se pide."),
  id: z.string().nullable().describe("Valor resuelto que llegó a la consulta; null significa que no se restringió."),
  nombre: z.string().describe("Valor tal como se aplicó: a lo que se resolvió el texto pedido (una coincidencia parcial dice aquí el valor completo)."),
  origen: z.enum(["pedido", "por_defecto", "acotado_al_alcance"]).describe(
    "pedido: lo pidió quien consulta. por_defecto: se aplicó sin pedirlo. acotado_al_alcance: se pidió, pero el rol solo ve lo suyo y el filtro no amplía ese alcance.",
  ),
  como_quitarlo: z.string().optional().describe("Cómo cambiar un valor por defecto, o por qué quedó acotado."),
  no_aplica_a: z.array(z.string()).optional().describe("Bloques de la salida que este filtro NO restringe: responden del programa completo (o de la cohorte que diga su rótulo). Ausente, el filtro llega a toda cifra."),
  criterio_de_closer: z.string().optional().describe("Solo en el filtro de closer: a quién se le atribuye cada cifra (quien tomó la llamada, el dueño del deal o quien registró el abono o la devolución)."),
}).strict().describe("Filtro que realmente llegó a la consulta.");

export function salidaDeFiltrosAplicados(descripcion: string) {
  return z.array(filtroAplicado).describe(descripcion);
}

/** Argumentos que dicen qué se consulta o cómo se presenta, nunca qué filas entran. */
export const ARGUMENTOS_QUE_NO_FILTRAN = ["programa", "metrica", "hecho", "agrupar_por", "filtros", "orden", "sentido", "campos", "detalle", "pagina", "tamano_de_pagina"] as const;

/** El periodo de las cifras tiene su propio campo `periodo` en la salida; el de una lista (Leads, tablero) es un filtro más. */
export const ARGUMENTOS_DEL_PERIODO_DE_CIFRAS = ["periodo", "desde", "hasta"] as const;

function textoDe(valor: unknown): string {
  if (typeof valor === "string") return valor;
  if (Array.isArray(valor)) return valor.map(textoDe).join(", ");
  return typeof valor === "object" && valor !== null ? JSON.stringify(valor) : String(valor);
}

/**
 * Los resueltos (cohorte, dueño, SKU…, con su valor resuelto y su origen) y, después, todo otro argumento presente que filtra,
 * tal como llegó. `filtros` de `consultar_hechos` no entra literal: cada dimensión llega ya resuelta.
 */
export function filtrosAplicadosDe(
  entrada: Readonly<Record<string, unknown>>,
  resueltos: readonly FiltroAplicado[] = [],
  opciones: { periodoAparte?: boolean } = {},
): FiltroAplicado[] {
  const fuera = new Set<string>([...ARGUMENTOS_QUE_NO_FILTRAN, ...(opciones.periodoAparte ? ARGUMENTOS_DEL_PERIODO_DE_CIFRAS : [])]);
  const literales = Object.entries(entrada).flatMap(([campo, valor]): FiltroAplicado[] =>
    valor === undefined || fuera.has(campo) || resueltos.some((filtro) => filtro.campo === campo)
      ? []
      : [{ campo, id: textoDe(valor), nombre: textoDe(valor), origen: "pedido" }]);
  return [...resueltos, ...literales];
}

/** El filtro de fecha de una lista (Leads, tablero): sobre qué fecha y qué días. Sin `fecha` pedida, la pantalla usa la primera. */
export function filtroDeFechaAplicado(
  filtro: { campo: string; periodo: { a: { desde: string; hasta: string } } } | null | undefined,
  pedido: string | undefined,
): FiltroAplicado[] {
  if (!filtro) return [];
  const { desde, hasta } = filtro.periodo.a;
  return [{
    campo: "fecha", id: filtro.campo, nombre: `${filtro.campo}, ${desde} a ${hasta}`,
    ...(pedido ? { origen: "pedido" as const } : { origen: "por_defecto" as const, como_quitarlo: "Pide fecha para filtrar por otra fecha." }),
  }];
}
