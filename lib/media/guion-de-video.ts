import type { EstadoDeTranscripcion } from "./tandas-de-links";

/** Las reglas para sacar un guion de un video de una colección. Puro: lo usan el servidor y la pantalla. */

export const LARGO_DE_COLECCION = 80;
const LARGO_DEL_TITULO = 80;

export type EstadoDelVideo = "limpio" | "listo" | "sin_traducir" | "en_cola" | "sin_guion" | "sin_transcribir";

export type LoQueHayDelVideo = { limpio: boolean; transcripcion: { estado: EstadoDeTranscripcion; sinTraducir: boolean } | null };

/** Un guion sin traducir no sirve: lo que se graba va siempre en español. */
export function estadoDelVideo({ limpio, transcripcion }: LoQueHayDelVideo): EstadoDelVideo {
  if (limpio) return "limpio";
  if (!transcripcion) return "sin_transcribir";
  if (transcripcion.estado === "pendiente") return "en_cola";
  if (transcripcion.estado !== "listo") return "sin_guion";
  return transcripcion.sinTraducir ? "sin_traducir" : "listo";
}

export const sirveComoGuion = (estado: EstadoDelVideo) => estado === "limpio" || estado === "listo";

/** El título del video o, si no se conoce, cómo empieza el guion. */
export function tituloDelGuion(titulo: string | null, texto: string): string {
  const base = (titulo?.trim() || texto.replace(/VOZ \d+:/gi, " ")).replace(/\s+/g, " ").trim();
  if (base.length <= LARGO_DEL_TITULO) return base;
  const corte = base.slice(0, LARGO_DEL_TITULO - 1);
  const espacio = corte.lastIndexOf(" ");
  return `${(espacio > LARGO_DEL_TITULO / 2 ? corte.slice(0, espacio) : corte).trimEnd()}…`;
}
