import type { claseDeGuionEnum } from "@/lib/db/schema";

/** Qué es un guion. En una pregunta el texto es solo la pregunta: la respuesta no está escrita. Sin la base (solo el tipo): lo importa la pantalla. */
export const CLASES_DE_GUION = ["guion", "pregunta", "anuncio"] as const satisfies readonly (typeof claseDeGuionEnum.enumValues)[number][];
export type ClaseDeGuion = (typeof CLASES_DE_GUION)[number];
