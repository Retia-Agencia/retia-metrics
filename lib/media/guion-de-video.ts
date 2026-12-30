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

/** Lo que cabe en una carta sin imagen. */
export const LETRAS_DEL_COMIENZO = 160;

/** Corta en un espacio y marca el corte, para que ninguna palabra quede a medias. */
export function recortar(texto: string, largo: number): string {
  if (texto.length <= largo) return texto;
  const corte = texto.slice(0, largo - 1);
  const espacio = corte.search(/\s\S*$/);
  return `${(espacio > largo / 2 ? corte.slice(0, espacio) : corte).trimEnd()}…`;
}

const enUnaLinea = (texto: string) => texto.replace(/VOZ \d+:/gi, " ").replace(/\s+/g, " ").trim();

/** El título del video o, si no se conoce, cómo empieza el guion. */
export function tituloDelGuion(titulo: string | null, texto: string): string {
  return recortar(titulo?.replace(/\s+/g, " ").trim() || enUnaLinea(texto), LARGO_DEL_TITULO);
}

/** El título es el que salió del mismo texto: donde ya se lee cómo empieza el guion, no dice nada nuevo. */
export const repiteElComienzo = (titulo: string, texto: string | null | undefined) => Boolean(texto) && enUnaLinea(texto!).startsWith(titulo.replace(/…$/, ""));
