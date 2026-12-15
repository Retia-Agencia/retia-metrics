import { z } from "zod";
import { cambioDeEtapa } from "@/lib/mcp/acciones/resumen";
import { ETIQUETA_AL_DESHACER } from "@/lib/deshacer/legible";
import { ErrorDeApp } from "@/lib/errors";
import type { LlaveDeRepetidoMcp, LoteDeAccionMcp } from "@/lib/mcp/acciones/tipos";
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
/** Preparar para antes: tras revisar le queda guardar la vista previa, y una fila pesada (un ensayo) puede tomar varios segundos. */
export const CORTE_DE_LA_PREPARACION_MS = 45_000;

/**
 * Preparar no guarda nada a medias: si el lote no alcanza a revisarse, falla con la tanda que sí cabe. Las revisadas tardaron
 * el corte entero, así que la tanda es el 80 % de ellas, para el margen que dejan la latencia y la fila más lenta.
 */
export function exigirTiempoDePreparacion(inicio: number, revisadas: number): void {
  if (revisadas === 0 || Date.now() - inicio < CORTE_DE_LA_PREPARACION_MS) return;
  const tanda = Math.max(1, Math.floor(revisadas * 0.8));
  throw new ErrorDeApp(`El lote es muy grande para revisarlo de una vez: divídelo en tandas de ${tanda} filas y prepara cada una aparte.`, 400, "lote_lento");
}

/** Dos filas de un lote que cambian lo mismo: `que` dice qué repiten («la llamada») si no es el objetivo mismo. */
export function errorDeLoteRepetido(anterior: number, fila: number, que?: string): ErrorDeApp {
  return new ErrorDeApp(
    `Las filas ${anterior} y ${fila} del lote son del mismo registro${que ? `: repiten ${que}` : ""}. Cada uno va una sola vez por lote, porque aplicar la primera cambia lo que la vista previa revisó de la segunda. Junta esos cambios en una fila o prepáralos en otro lote.`,
    400,
    "lote_repetido",
  );
}

/**
 * Anota las llaves de una fila (`llaveDeRepetido` de la acción) y rechaza el lote si otra fila ya trajo una: `vistas` guarda, por
 * llave, la fila que la trajo primero. Una fila repite consigo misma sin falla (el deal y su llamada son dos llaves distintas).
 */
export function exigirLlavesSinRepetir(vistas: Map<string, number>, llaves: readonly LlaveDeRepetidoMcp[], fila: number): void {
  for (const { nombre, valor } of llaves) {
    const clave = `${nombre}\u0000${valor}`;
    const anterior = vistas.get(clave);
    if (anterior !== undefined && anterior !== fila) throw errorDeLoteRepetido(anterior, fila, nombre);
    vistas.set(clave, fila);
  }
}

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

type DefDeZod = { type: string; innerType?: z.ZodType; in?: z.ZodType; element?: z.ZodType };

/**
 * El objeto o la lista que espera un argumento, sin opcional, nulable, valor por defecto ni transformación; nulo si espera
 * otra cosa. Un objeto o una lista llegan del SELECT como texto JSON.
 */
function esquemaJson(esquema: z.ZodType): { forma: "objeto" | "lista"; esquema: z.ZodType } | null {
  const def = esquema.def as DefDeZod;
  if (def.type === "array") return { forma: "lista", esquema };
  if (def.type === "object" || def.type === "record") return { forma: "objeto", esquema };
  const interno = def.innerType ?? def.in;
  return interno ? esquemaJson(interno) : null;
}

const obligatoriosDe = (forma: Record<string, z.ZodType>) =>
  Object.keys(forma).filter((clave) => clave !== "programa_id" && !forma[clave].safeParse(undefined).success);

/** Cómo se arma en SQL la columna de un argumento objeto o lista, con sus llaves obligatorias: `json_build_object('deal_id', …)`. */
function comoArmarColumna(clave: string, esquema: z.ZodType): string | null {
  const json = esquemaJson(esquema);
  if (!json) return null;
  const elemento = json.forma === "lista" ? (json.esquema.def as DefDeZod).element : json.esquema;
  const llaves = elemento instanceof z.ZodObject ? obligatoriosDe(elemento.shape as Record<string, z.ZodType>) : [];
  const objeto = `json_build_object(${llaves.map((llave) => `'${llave}', …`).join(", ") || "…"})`;
  return json.forma === "lista"
    ? `${clave} es una lista: SELECT json_build_array(${objeto}) AS ${clave}`
    : `${clave} es un objeto: SELECT ${objeto} AS ${clave}`;
}

/**
 * Las columnas de una selección contra los argumentos de la acción, antes de revisar fila por fila: sin esto, cada fila
 * fallaría con «campo deal_id» sin decir que la columna se llamaba `id`.
 */
export function exigirColumnas(argumentos: z.ZodObject, columnas: readonly string[], comunes: readonly string[]): void {
  const forma = argumentos.shape as Record<string, z.ZodType>;
  const sobran = columnas.filter((columna) => !(columna in forma));
  const obligatorios = obligatoriosDe(forma);
  const faltan = obligatorios.filter((clave) => !columnas.includes(clave) && !comunes.includes(clave));
  if (sobran.length === 0 && faltan.length === 0) return;
  const opcionales = Object.keys(forma).filter((clave) => clave !== "programa_id" && !obligatorios.includes(clave));
  const comoArmar = faltan.map((clave) => comoArmarColumna(clave, forma[clave])).filter(Boolean);
  throw new ErrorDeApp(
    [
      `El SELECT devolvió las columnas ${columnas.join(", ") || "(ninguna)"}.`,
      sobran.length ? `Sobran: ${sobran.join(", ")}.` : null,
      faltan.length ? `Faltan: ${faltan.join(", ")}.` : null,
      `Cada columna se llama como un argumento de la acción, por ejemplo SELECT id AS deal_id. La acción recibe ${obligatorios.join(", ") || "nada obligatorio"}${opcionales.length ? ` (opcionales: ${opcionales.join(", ")})` : ""}; lo que vale igual para todas las filas va en los argumentos comunes.`,
      comoArmar.length ? `${comoArmar.join(". ")}.` : null,
    ].filter(Boolean).join(" "),
    400,
    "seleccion_columnas",
  );
}

/**
 * Una fila de la selección con sus columnas objeto o lista ya leídas: `consultar_datos` las devuelve como texto JSON. Solo
 * se leen las columnas del SELECT cuyo argumento es objeto o lista; un texto que no es JSON deja la fila inválida con su razón.
 */
export function leerColumnasJson(argumentos: z.ZodObject, fila: Record<string, unknown>): { fila: Record<string, unknown> } | { error: z.ZodError } {
  const forma = argumentos.shape as Record<string, z.ZodType>;
  const leida = { ...fila };
  for (const [clave, valor] of Object.entries(fila)) {
    if (typeof valor !== "string" || !(clave in forma) || !esquemaJson(forma[clave])) continue;
    try {
      leida[clave] = JSON.parse(valor);
    } catch {
      const como = comoArmarColumna(clave, forma[clave]);
      return { error: new z.ZodError([{ code: "custom", path: [clave], input: valor, message: `La columna ${clave} no es JSON. ${como}.` }]) };
    }
  }
  return { fila: leida };
}

/** Las etiquetas del Historial y del deshacer, más los campos de `antes` y `despues` que solo dicen las acciones. */
const ETIQUETA_EN_EL_LOTE: Readonly<Record<string, string>> = { ...ETIQUETA_AL_DESHACER, anulado: "Anulado", anulada: "Anulada", pendiente: "Pendiente" };
/** Lo que dice la fila cuando uno de esos campos está vacío. */
const VACIO_EN_EL_LOTE: Readonly<Record<string, string>> = { confirmacion: "sin confirmar", anulado: "no", anulada: "no", pendiente: "sin pendiente" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INSTANTE = /^\d{4}-\d{2}-\d{2}T/;

function valorEnPalabras(campo: string, valor: unknown): string {
  if (valor == null) return VACIO_EN_EL_LOTE[campo] ?? "sin valor";
  if (typeof valor === "boolean") return valor ? "sí" : "no";
  return String(valor);
}

/**
 * Lo que agrupa los cambios de un lote: los campos que cambian, antes → después, sin los datos propios de cada fila. De un
 * monto (número) solo dice que cambia: cada fila tiene el suyo, y su línea ya lo dice con su moneda. Si queda un id, un instante o un
 * objeto, que dirían algo distinto en cada fila o nada a la persona, agrupa por `respaldo`, el resumen de la acción.
 */
export function cambioAgrupable(fila: { antes: Record<string, unknown> | null; despues: Record<string, unknown> | null }, respaldo: string): string {
  const despues = fila.despues ?? {};
  const antesDe = (campo: string) => fila.antes?.[campo] ?? null;
  const campos = Object.keys(despues).filter((campo) => JSON.stringify(antesDe(campo)) !== JSON.stringify(despues[campo] ?? null));
  const esMonto = (campo: string) => typeof antesDe(campo) === "number" || typeof despues[campo] === "number";
  const valores = campos.filter((campo) => !esMonto(campo)).flatMap((campo) => [antesDe(campo), despues[campo]]);
  const deLaFila = (valor: unknown) => (typeof valor === "object" && valor !== null) || (typeof valor === "string" && (UUID.test(valor) || INSTANTE.test(valor)));
  if (campos.length === 0 || valores.some(deLaFila)) return respaldo;
  return campos.map((campo) => {
    const etiqueta = ETIQUETA_EN_EL_LOTE[campo] ?? campo.replaceAll("_", " ");
    const antes = antesDe(campo);
    if (esMonto(campo)) return `${etiqueta}: cambia`;
    return campo === "etapa" && typeof antes === "string" && typeof despues[campo] === "string"
      ? `${etiqueta}: ${cambioDeEtapa(antes, despues[campo])}`
      : `${etiqueta}: ${valorEnPalabras(campo, antes)} → ${valorEnPalabras(campo, despues[campo])}`;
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
 * El error de Postgres de un SELECT mal escrito, en palabras del negocio y nunca crudo: columna que no existe (42703) o valor que
 * la columna no admite (22P02). Cualquier otro error pasa tal cual (los de la app ya vienen en español).
 */
export function traducirErrorDeLaBase(error: unknown): unknown {
  if (error instanceof ErrorDeApp) return error;
  const codigo = (error as { code?: string; cause?: { code?: string } } | null)?.code ?? (error as { cause?: { code?: string } } | null)?.cause?.code;
  const mensaje = error instanceof Error ? error.message : "";
  if (codigo === "42703" || /column .* does not exist/.test(mensaje)) {
    return new ErrorDeApp("El SELECT usa una columna que no existe. Mira las columnas de cada vista con definiciones_de_metricas, o las de una tabla con capacidades (tabla: deals, por ejemplo).", 400, "seleccion_columna");
  }
  if (codigo === "22P02" || /invalid input (value for enum|syntax for type)/.test(mensaje)) {
    return new ErrorDeApp("El SELECT compara una columna con un valor que no admite (por ejemplo una etapa que no existe). Los valores válidos de cada filtro salen de opciones_de_filtros, y los de una columna, de definiciones_de_metricas.", 400, "seleccion_valor");
  }
  return error;
}

/**
 * Las filas que escoge un SELECT, por la misma puerta de `consultar_datos`: su validación, la conexión de solo lectura y lo
 * que el rol ve en el programa de la acción. Pide una fila más que el tope para saber si se pasa.
 */
export async function filasDeLaSeleccion(contexto: ContextoMcp, programa: string, sql: string, tope: number): Promise<Record<string, unknown>[]> {
  if (!consultarDatosMcp.puede(contexto)) {
    throw new ErrorDeApp("Con esta conexión no se puede escoger filas con un SELECT: manda la lista en lote.", 403, "seleccion_sin_lectura");
  }
  const { estructurado } = await consultarDatosMcp.ejecutar(contexto, { sql, programa, limite: tope + 1 }).catch((error: unknown) => {
    throw traducirErrorDeLaBase(error);
  });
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
    `Lote de ${filasEnPalabras(filas.length + invalidas.length)}: ${aplicables.length} ${aplicables.length === 1 ? "se puede" : "se pueden"} aplicar y ${rechazadas.length + invalidas.length} no.`,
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
