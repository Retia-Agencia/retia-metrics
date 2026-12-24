import { z } from "zod";
import { CAMPOS_DEL_MAPEO } from "@/lib/catalogo/fuentes";
import type { MapeoColumnas } from "@/lib/ingesta/mapeo-de-columnas";
import { entreComillas } from "./resumen";

const texto = z.string().trim().min(1, "Escribe el texto de la pregunta o del encabezado.").max(300, "Máximo 300 caracteres por texto.");

export const CAMPOS_VALIDOS = `Campos válidos: ${CAMPOS_DEL_MAPEO.join(", ")}.`;

/**
 * Qué pregunta o encabezado alimenta cada campo: la forma de `sources.mapeo_columnas` y de `programs.plantilla_lead`. La
 * ingesta ignora en silencio un campo que no conoce, y un modelo no sabe los nombres: aquí se rechaza y se dicen.
 */
export const argumentoDeMapeo = z.partialRecord(
  z.enum(CAMPOS_DEL_MAPEO),
  z.union([texto, z.array(texto).min(1, "Falta el texto del campo.").max(20, "Máximo 20 textos por campo.")]),
  {
    error: (issue: z.core.$ZodRawIssue) => issue.code === "unrecognized_keys"
      ? `El mapeo no tiene ${issue.keys.map((clave) => `«${clave}»`).join(", ")}. ${CAMPOS_VALIDOS}`
      : undefined,
  },
);

const valorDe = (patron: string | string[]) => [patron].flat().map(entreComillas).join(" o ");

/** Un renglón por campo que cambia: el orden de los campos no es un cambio. */
export function cambiosDeMapeo(antes: Partial<MapeoColumnas>, despues: Partial<MapeoColumnas>): string[] {
  return [...new Set([...Object.keys(antes), ...Object.keys(despues)])].sort().flatMap((campo) => {
    const [previo, nuevo] = [antes[campo], despues[campo]].map((patron) => (patron === undefined ? "sin ajuste" : valorDe(patron)));
    return previo === nuevo ? [] : [`${campo}: ${previo} → ${nuevo}`];
  });
}
