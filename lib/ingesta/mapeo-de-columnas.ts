/**
 * Resolucion de columnas: que encabezado de la hoja alimenta que campo.
 *
 * El mapeo se guarda por fuente en `sources.mapeoColumnas` y se resuelve **por
 * coincidencia de texto en el encabezado**, no por posicion. Los tres formularios
 * de personas (uno de los programas aporta dos, el otro uno) tienen el mismo
 * esquema pero redaccion distinta en las preguntas, asi que buscar por fragmento
 * aguanta esas diferencias sin un mapeo por hoja.
 *
 * Si un campo obligatorio no encuentra columna, el sync falla ruidosamente.
 * Nunca se adivina.
 */

import { ErrorDeApp } from "@/lib/errors";

export type MapeoColumnas = Record<string, string | string[]>;

/** Quita acentos y baja a minusculas, para comparar encabezados sin sorpresas. */
export function normalizarTexto(v: unknown): string {
  return String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

export class MapeoInvalidoError extends ErrorDeApp {
  constructor(
    readonly campo: string,
    readonly buscado: string[],
    readonly encabezados: string[],
  ) {
    // 422: el mensaje dice que columna falto y que encabezados venian, y eso es
    // exactamente lo que hace falta para arreglar el mapeo sin abrir los logs.
    super(
      `No encontre columna para "${campo}". Busque: ${buscado.join(" | ")}. ` +
        `Encabezados reales: ${encabezados.filter(Boolean).join(" · ")}`,
      422,
    );
  }
}

/**
 * Devuelve el indice de columna de cada campo del mapeo.
 * `obligatorios` son los que, de faltar, detienen el sync.
 */
export function resolverColumnas(
  encabezados: string[],
  mapeo: MapeoColumnas,
  obligatorios: string[] = [],
): Record<string, number> {
  const normalizados = encabezados.map(normalizarTexto);
  const indices: Record<string, number> = {};

  for (const [campo, patron] of Object.entries(mapeo)) {
    const buscados = (Array.isArray(patron) ? patron : [patron]).map(normalizarTexto);

    // Exacto primero, parcial despues. Con solo `includes`, un patron de una sola
    // palabra como "estado" agarra "estado de la llamada" nada mas que por estar
    // mas a la izquierda, y el error es invisible.
    let i = normalizados.findIndex((h) => h !== "" && buscados.includes(h));
    if (i < 0) i = normalizados.findIndex((h) => h !== "" && buscados.some((b) => h.includes(b)));

    if (i >= 0) indices[campo] = i;
    else if (obligatorios.includes(campo)) {
      throw new MapeoInvalidoError(campo, buscados, encabezados);
    }
  }

  return indices;
}

/**
 * Combinacion del mapeo de columnas campo por campo (ADR 0019, ticket 016).
 *
 * Modulo PURO, sin base: la decision vive aparte de la escritura. Quien llama
 * (`lib/ingesta/mapeo-webhook.ts`, `lib/sheets/probar-fuente.ts`) le pasa lo que ya
 * cargo (el `mapeoColumnas` de la fuente y el `plantillaLead` del programa); esta
 * funcion no toca la base.
 *
 * Un programa puede tener varias hojas que preguntan lo mismo con otra redaccion.
 * En vez de repetir el mapeo entero por hoja, la plantilla se escribe UNA vez en el
 * programa y cada fuente solo ajusta los campos que su hoja redacta distinto. El
 * mapeo efectivo es la union campo por campo con esta precedencia:
 *
 *   fuente  gana sobre  programa  gana sobre  defecto (MAPEO_FORMULARIO)
 *
 * Antes el sync elegia todo-o-nada con un ternario: si la fuente traia CUALQUIER
 * campo, se usaba SOLO su mapeo y se ignoraba el defecto entero. Combinar campo por
 * campo es un no-op para los datos de hoy (las tres fuentes activas mapean los
 * mismos 14 campos que MAPEO_FORMULARIO, sin huecos ni extras), pero deja que una
 * hoja nueva ajuste un solo campo sin volver a escribir el resto.
 */

/** De que nivel salio cada campo del mapeo combinado. Lo usa la pantalla. */
export type OrigenDelCampo = "fuente" | "programa" | "defecto";

export interface MapeoCombinado {
  /** El mapeo efectivo: el patron que gano para cada campo. */
  mapeo: MapeoColumnas;
  /** Para cada campo del mapeo, de que nivel salio su patron. */
  origen: Record<string, OrigenDelCampo>;
}

/**
 * Combina fuente, programa y defecto campo por campo con la precedencia del ADR
 * 0019. Un nivel nulo o vacio simplemente no aporta campos; nunca rompe.
 *
 * El defecto lo pasa quien llama (hoy `MAPEO_FORMULARIO`, de `lib/sheets/mapeo.ts`):
 * este modulo no conoce titulos de preguntas.
 */
export function combinarMapeo(
  fuente: MapeoColumnas | null | undefined,
  programa: MapeoColumnas | null | undefined,
  defecto: MapeoColumnas,
): MapeoCombinado {
  const mapeo: MapeoColumnas = {};
  const origen: Record<string, OrigenDelCampo> = {};

  // Del nivel de menor a mayor precedencia: cada nivel superior pisa al anterior,
  // asi que fuente termina ganando. `origen` refleja quien escribio el valor final.
  aplicarNivel(mapeo, origen, defecto, "defecto");
  aplicarNivel(mapeo, origen, programa, "programa");
  aplicarNivel(mapeo, origen, fuente, "fuente");

  return { mapeo, origen };
}

/**
 * Vuelca los campos de un nivel sobre el acumulado, marcando su origen. Un patron
 * vacio ("" o []) no cuenta como ajuste: no aporta campo ni pisa al de abajo.
 */
function aplicarNivel(
  mapeo: MapeoColumnas,
  origen: Record<string, OrigenDelCampo>,
  nivel: MapeoColumnas | null | undefined,
  quien: OrigenDelCampo,
): void {
  if (!nivel) return;
  for (const [campo, patron] of Object.entries(nivel)) {
    if (esPatronVacio(patron)) continue;
    mapeo[campo] = patron;
    origen[campo] = quien;
  }
}

/** Un patron vacio no ajusta nada: cadena en blanco o arreglo sin elementos utiles. */
function esPatronVacio(patron: string | string[]): boolean {
  if (Array.isArray(patron)) {
    return patron.every((p) => String(p ?? "").trim() === "");
  }
  return String(patron ?? "").trim() === "";
}
