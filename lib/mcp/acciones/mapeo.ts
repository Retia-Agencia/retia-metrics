import { z } from "zod";
import type { MapeoColumnas } from "@/lib/ingesta/mapeo-de-columnas";
import { entreComillas } from "./resumen";

const texto = z.string().trim().min(1, "Escribe el texto de la pregunta o del encabezado.").max(300, "Máximo 300 caracteres por texto.");

/** Qué pregunta o encabezado alimenta cada campo: la forma de `sources.mapeo_columnas` y de `programs.plantilla_lead`. */
export const argumentoDeMapeo = z.record(
  z.string().trim().min(1, "Falta el nombre del campo.").max(60, "Máximo 60 caracteres por campo."),
  z.union([texto, z.array(texto).min(1, "Falta el texto del campo.").max(20, "Máximo 20 textos por campo.")]),
);

const valorDe = (patron: string | string[]) => [patron].flat().map(entreComillas).join(" o ");

/** Un renglón por campo que cambia: el orden de los campos no es un cambio. */
export function cambiosDeMapeo(antes: MapeoColumnas, despues: MapeoColumnas): string[] {
  return [...new Set([...Object.keys(antes), ...Object.keys(despues)])].sort().flatMap((campo) => {
    const [previo, nuevo] = [antes[campo], despues[campo]].map((patron) => (patron === undefined ? "sin ajuste" : valorDe(patron)));
    return previo === nuevo ? [] : [`${campo}: ${previo} → ${nuevo}`];
  });
}
