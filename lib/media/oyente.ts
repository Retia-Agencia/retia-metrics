import type { Palabra } from "./cruzar-guiones";

/** El servicio que pasa a texto el audio de un crudo, con la hora de cada palabra. Cualquiera entra por aquí; hoy es Groq. */

export type Escucha =
  /** Sin palabras también es una respuesta: nadie habló. */
  | { tipo: "palabras"; palabras: Palabra[]; costoUsd: number }
  /** No nos atiende a nosotros (llave, pago, cupo o ritmo): no es culpa del audio y no cuenta intento. */
  | { tipo: "detenido"; motivo: string }
  | { tipo: "reintentar"; motivo: string };

export interface Oyente {
  nombre: string;
  /** Recibe un WAV mono de 16 kHz. Tiene que responder antes de `ESPERA_DEL_OYENTE_MS`. */
  oir(wav: Buffer): Promise<Escucha>;
}

export const ESPERA_DEL_OYENTE_MS = 45_000;

const API = "https://api.groq.com/openai/v1/audio/transcriptions";
const MODELO = "whisper-large-v3";
/** https://console.groq.com/docs/speech-to-text: menos de 10 segundos se cobra como 10. */
const USD_POR_HORA = 0.111;
const MINIMO_COBRADO_SEG = 10;
const BYTES_POR_SEGUNDO = 32_000;
const CABECERA_WAV = 44;

const SIN_RESPUESTA: Escucha = { tipo: "reintentar", motivo: "El servicio que transcribe no respondió." };

const esPalabra = (p: { word?: unknown; start?: unknown; end?: unknown }): p is { word: string; start: number; end: number } =>
  typeof p.word === "string" && Number.isFinite(p.start) && Number.isFinite(p.end);

async function oirConGroq(llave: string, wav: Buffer): Promise<Escucha> {
  const pedido = new FormData();
  pedido.set("file", new Blob([new Uint8Array(wav)], { type: "audio/wav" }), "tramo.wav");
  pedido.set("model", MODELO);
  pedido.set("language", "es");
  pedido.set("temperature", "0");
  pedido.set("response_format", "verbose_json");
  pedido.set("timestamp_granularities[]", "word");
  try {
    const respuesta = await fetch(API, {
      method: "POST",
      headers: { authorization: `Bearer ${llave}` },
      body: pedido,
      signal: AbortSignal.timeout(ESPERA_DEL_OYENTE_MS),
      cache: "no-store",
    });
    const { status } = respuesta;
    if (status === 401 || status === 403) return { tipo: "detenido", motivo: "El servicio que transcribe no aceptó nuestra llave." };
    if (status === 402) return { tipo: "detenido", motivo: "La cuenta del servicio que transcribe tiene un pago pendiente." };
    if (status === 429) return { tipo: "detenido", motivo: "El servicio que transcribe llegó a su cupo. Sigue solo cuando se libere." };
    if (!respuesta.ok) return SIN_RESPUESTA;
    const { text, words } = (await respuesta.json()) as { text?: string; words?: { word?: unknown; start?: unknown; end?: unknown }[] };
    const palabras = (words ?? []).filter(esPalabra).map(({ word, start, end }): Palabra => [word, start, end]);
    // Texto sin la hora de cada palabra no es silencio: guardarlo vacío daría por perdidos los guiones que sí se dijeron.
    if (palabras.length === 0 && text?.trim()) return { tipo: "detenido", motivo: "El servicio que transcribe no dio la hora de cada palabra." };
    const segundos = Math.max(MINIMO_COBRADO_SEG, (wav.length - CABECERA_WAV) / BYTES_POR_SEGUNDO);
    return { tipo: "palabras", palabras, costoUsd: (segundos / 3600) * USD_POR_HORA };
  } catch {
    return SIN_RESPUESTA;
  }
}

/** Nulo si no está la llave: nada se encola y nada se manda afuera. */
export function oyenteDeLaApp(): Oyente | null {
  const llave = process.env.GROQ_API_KEY;
  return llave ? { nombre: `groq ${MODELO}`, oir: (wav) => oirConGroq(llave, wav) } : null;
}
