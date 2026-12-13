import { z } from "zod";
import { cambioDeEtapa } from "@/lib/mcp/acciones/resumen";
import { ETIQUETA_CAMPO } from "@/lib/deshacer/legible";
import { ErrorDeApp } from "@/lib/errors";
import type { LoteDeAccionMcp } from "@/lib/mcp/acciones/tipos";
import { consultarDatosMcp } from "@/lib/mcp/herramientas/datos";
import type { ContextoMcp } from "@/lib/mcp/herramientas/tipos";

/**
 * El lote de `preparar_accion` (ADR 0119 puntos 10 y 12): una lista de argumentos, o un SELECT que la escoge, revisados fila
 * por fila con el esquema de la acción. Ninguna acción sabe que va en lote.
 */

/** Cuántas filas nombra el texto de un lote; el resto va completo en `filas`. */
const FILAS_A_LA_VISTA = 20;
/** La ruta del MCP se corta a los 60 s (`maxDuration`): a los 50 se para, con margen para la fila en curso y la respuesta. */
export const CORTE_DE_LA_CONFIRMACION_MS = 50_000;

export const filaInvalida = z.object({
  fila: z.number().int().positive().describe("Posición de la fila en el lote o en la selección, desde 1."),
  razon: z.string().describe("Por qué sus argumentos no sirven para la acción; la fila no se revisó ni se aplicará."),
}).strict();
export type FilaInvalida = z.output<typeof filaInvalida>;

/** Cómo queda un lote en `mcp_vistas_previas.argumentos`: un objetivo solo guarda sus argumentos tal cual, como siempre. */
const loteGuardado = z.object({
  lote: z.array(z.record(z.string(), z.unknown())),
  invalidas: z.array(filaInvalida),
}).strict();
type LoteGuardado = z.output<typeof loteGuardado>;

export function leerLoteGuardado(argumentos: unknown): LoteGuardado | null {
  const lote = loteGuardado.safeParse(argumentos);
  return lote.success ? lote.data : null;
}

/** Lo que `capacidades` dice de cada acción, para que la IA sepa si puede mandarla en lote. */
export function loteEnPalabras(lote: LoteDeAccionMcp): string {
  return "no" in lote ? `No va en lote: ${lote.no}` : `En lote: hasta ${lote.tope} filas.`;
}

/**
 * Las columnas de una selección contra los argumentos de la acción, antes de revisar fila por fila: sin esto, cada fila
 * fallaría con «campo deal_id» sin decir que la columna se llamaba `id`.
 */
export function exigirColumnas(argumentos: z.ZodObject, columnas: readonly string[], comunes: readonly string[]): void {
  const forma = argumentos.shape as Record<string, z.ZodType>;
  const sobran = columnas.filter((columna) => !(columna in forma));
  const obligatorios = Object.keys(forma).filter((clave) => clave !== "programa_id" && !forma[clave].safeParse(undefined).success);
  const faltan = obligatorios.filter((clave) => !columnas.includes(clave) && !comunes.includes(clave));
  if (sobran.length === 0 && faltan.length === 0) return;
  const opcionales = Object.keys(forma).filter((clave) => clave !== "programa_id" && !obligatorios.includes(clave));
  throw new ErrorDeApp(
    [
      `El SELECT devolvió las columnas ${columnas.join(", ") || "(ninguna)"}.`,
      sobran.length ? `Sobran: ${sobran.join(", ")}.` : null,
      faltan.length ? `Faltan: ${faltan.join(", ")}.` : null,
      `Cada columna se llama como un argumento de la acción, por ejemplo SELECT id AS deal_id. La acción recibe ${obligatorios.join(", ") || "nada obligatorio"}${opcionales.length ? ` (opcionales: ${opcionales.join(", ")})` : ""}; lo que vale igual para todas las filas va en los argumentos comunes.`,
    ].filter(Boolean).join(" "),
    400,
    "seleccion_columnas",
  );
}

/** Los campos de `antes` y `despues` de las acciones que el Historial no nombra. */
const ETIQUETA_DE_LA_ACCION: Readonly<Record<string, string>> = { confirmacion: "Confirmación de la cita", anulado: "Anulado" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INSTANTE = /^\d{4}-\d{2}-\d{2}T/;

function valorEnPalabras(valor: unknown): string {
  if (valor == null) return "vacío";
  if (typeof valor === "boolean") return valor ? "sí" : "no";
  return String(valor);
}

/**
 * Lo que agrupa los cambios de un lote: los campos que cambian, antes → después, sin los datos propios de cada fila (la
 * fecha de su cita). Si un valor es un id, un instante o un objeto, que dirían algo distinto en cada fila o nada a la
 * persona, agrupa por `respaldo`, el resumen de la acción.
 */
export function cambioAgrupable(fila: { antes: Record<string, unknown> | null; despues: Record<string, unknown> | null }, respaldo: string): string {
  const despues = fila.despues ?? {};
  const campos = Object.keys(despues).filter((campo) => JSON.stringify(fila.antes?.[campo] ?? null) !== JSON.stringify(despues[campo] ?? null));
  const valores = campos.flatMap((campo) => [fila.antes?.[campo], despues[campo]]);
  const deLaFila = (valor: unknown) => (typeof valor === "object" && valor !== null) || (typeof valor === "string" && (UUID.test(valor) || INSTANTE.test(valor)));
  if (campos.length === 0 || valores.some(deLaFila)) return respaldo;
  return campos.map((campo) => {
    const etiqueta = ETIQUETA_CAMPO[campo] ?? ETIQUETA_DE_LA_ACCION[campo] ?? campo.replaceAll("_", " ");
    const antes = fila.antes?.[campo];
    return campo === "etapa" && typeof antes === "string" && typeof despues[campo] === "string"
      ? `${etiqueta}: ${cambioDeEtapa(antes, despues[campo])}`
      : `${etiqueta}: ${valorEnPalabras(antes)} → ${valorEnPalabras(despues[campo])}`;
  }).join("; ");
}

/** El tope de la acción para `filas`; falla si va de a una o si se pasa. */
export function exigirLote(lote: LoteDeAccionMcp, filas: number): number {
  if ("no" in lote) throw new ErrorDeApp(`Esta acción no va en lote: ${lote.no}`, 400, "lote_no_admitido");
  if (filas > lote.tope) {
    throw new ErrorDeApp(`Máximo ${lote.tope} filas por lote: divídelo en tandas y prepara cada una aparte.`, 400, "lote_tope");
  }
  return lote.tope;
}

/**
 * Las filas que escoge un SELECT, por la misma puerta de `consultar_datos`: su validación, la conexión de solo lectura y lo
 * que el rol ve en el programa de la acción. Pide una fila más que el tope para saber si se pasa.
 */
export async function filasDeLaSeleccion(contexto: ContextoMcp, programa: string, sql: string, tope: number): Promise<Record<string, unknown>[]> {
  if (!consultarDatosMcp.puede(contexto)) {
    throw new ErrorDeApp("Con esta conexión no se puede escoger filas con un SELECT: manda la lista en lote.", 403, "seleccion_sin_lectura");
  }
  const { estructurado } = await consultarDatosMcp.ejecutar(contexto, { sql, programa, limite: tope + 1 });
  const filas = estructurado.filas as Record<string, unknown>[];
  if (estructurado.truncado_por === "bytes") {
    throw new ErrorDeApp("La selección pesa demasiado: devuelve solo las columnas que son argumentos de la acción.", 422, "seleccion_bytes");
  }
  exigirLote({ tope }, filas.length);
  if (filas.length === 0) throw new ErrorDeApp("La selección no devolvió filas: no hay nada que cambiar.", 404, "seleccion_vacia");
  return filas;
}

interface FilaDeLote {
  se_puede_aplicar: boolean;
  razon: string | null;
}

/** Cuenta por clave, en el orden en que aparece cada una. */
function agrupar<T>(filas: readonly T[], clave: (fila: T) => string): [string, number][] {
  const cuentas = new Map<string, number>();
  for (const fila of filas) cuentas.set(clave(fila), (cuentas.get(clave(fila)) ?? 0) + 1);
  return [...cuentas];
}

const filasEnPalabras = (n: number) => (n === 1 ? "1 fila" : `${n} filas`);

/**
 * El texto de la vista previa de un lote: cuántas se aplican, cuántas no y por qué, los cambios agrupados, los avisos una
 * vez y las primeras filas (todas si `listaTodas`). `describir` es el texto de una fila con su nombre; `cambio`, sin él.
 */
export function textoDeLote<F extends FilaDeLote>(entrada: {
  filas: readonly F[];
  invalidas: readonly FilaInvalida[];
  listaTodas: boolean;
  describir: (fila: F) => string;
  cambio: (fila: F) => string;
  avisos: (fila: F) => string[];
}): string {
  const { filas, invalidas, listaTodas, describir, cambio } = entrada;
  const aplicables = filas.filter((fila) => fila.se_puede_aplicar);
  const rechazadas = filas.filter((fila) => !fila.se_puede_aplicar);
  const avisos = [...new Set(aplicables.flatMap(entrada.avisos))];
  const aLaVista = listaTodas ? filas : filas.slice(0, FILAS_A_LA_VISTA);
  const lineas = [
    `Lote de ${filasEnPalabras(filas.length + invalidas.length)}: ${aplicables.length} se pueden aplicar y ${rechazadas.length + invalidas.length} no.`,
    ...(aplicables.length ? ["Cambios:", ...agrupar(aplicables, cambio).map(([texto, n]) => `- ${texto} (${filasEnPalabras(n)})`)] : []),
    ...(rechazadas.length ? ["No se podrán aplicar:", ...agrupar(rechazadas, (fila) => fila.razon ?? "sin razón").map(([razon, n]) => `- ${razon} (${filasEnPalabras(n)})`)] : []),
    ...(invalidas.length ? ["Filas con argumentos que no sirven:", ...invalidas.map((fila) => `- fila ${fila.fila}: ${fila.razon}`)] : []),
    ...(avisos.length ? ["Avisos:", ...avisos.map((aviso) => `- ${aviso}`)] : []),
    listaTodas ? "Todas las filas:" : `Primeras ${filasEnPalabras(aLaVista.length)}:`,
    ...aLaVista.map((fila) => `- ${describir(fila)}: ${fila.se_puede_aplicar ? "se puede aplicar" : `no se podrá aplicar: ${fila.razon}`}`),
    ...(aLaVista.length < filas.length ? [`Y ${filasEnPalabras(filas.length - aLaVista.length)} más, en el detalle de la vista previa.`] : []),
  ];
  return lineas.join("\n");
}
