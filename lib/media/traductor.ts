import type { Fetcher } from "./transcriptor";

/** La traducción literal de un guion al español (Claude). */

export type Traduccion = { tipo: "texto"; guion: string } | { tipo: "cuenta_detenida"; motivo: string } | { tipo: "reintentar" };

export const ESPERA_DE_TRADUCCION_MS = 90_000;

const INSTRUCCIONES =
  "Eres un traductor literal. Traduce el texto al español neutro de forma fiel y literal: sin reescribir, sin resumir, sin embellecer, " +
  "sin agregar ni quitar nada; conserva el sentido y el orden. Devuelve ÚNICAMENTE el texto traducido, sin comillas ni comentarios.";

type Cuerpo = { content?: { type: string; text?: string }[]; stop_reason?: string; error?: { message?: string } };

export async function traducir(guion: string, fetcher: Fetcher = fetch): Promise<Traduccion> {
  const llave = process.env.ANTHROPIC_API_KEY;
  if (!llave) return { tipo: "cuenta_detenida", motivo: "Falta configurar el servicio que traduce." };
  let respuesta: Response;
  let cuerpo: Cuerpo;
  try {
    respuesta = await fetcher("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": llave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: "claude-haiku-4-5", max_tokens: 16_000, system: INSTRUCCIONES, messages: [{ role: "user", content: guion }] }),
      signal: AbortSignal.timeout(ESPERA_DE_TRADUCCION_MS),
    });
    cuerpo = (await respuesta.json()) as Cuerpo;
  } catch {
    return { tipo: "reintentar" };
  }
  // Sin saldo, la API contesta 400 y solo lo dice en el mensaje.
  const sinSaldo = respuesta.status === 400 && /credit balance/i.test(cuerpo.error?.message ?? "");
  if (sinSaldo || [401, 402, 403].includes(respuesta.status)) {
    return { tipo: "cuenta_detenida", motivo: "La cuenta del servicio que traduce está detenida: revisa su llave y su saldo." };
  }
  const traducido = (cuerpo.content ?? []).map((bloque) => (bloque.type === "text" ? (bloque.text ?? "") : "")).join("").trim();
  // Cualquier otro final (cortada por largo, rechazada) dejaría un guion incompleto con cara de completo.
  if (!respuesta.ok || cuerpo.stop_reason !== "end_turn" || !traducido) return { tipo: "reintentar" };
  return { tipo: "texto", guion: traducido };
}
