import type { Fetcher } from "@/lib/grain/leer";

/** El servicio que saca el texto de un video (Supadata). Traduce sus respuestas a lo que la cola sabe hacer. */

export type ModoDeTranscripcion = "auto" | "generate";

export type Transcripcion =
  | { tipo: "texto"; guion: string; idioma: string; coberturaSeg: number | null }
  | { tipo: "en_espera"; trabajo: string }
  | { tipo: "sin_texto" }
  | { tipo: "fallo"; motivo: string }
  /** El servicio no nos atiende a nosotros: no es culpa del video. */
  | { tipo: "cuenta_detenida"; motivo: string }
  /** Pide ir más despacio: tampoco es culpa del video. */
  | { tipo: "ritmo"; motivo: string }
  | { tipo: "reintentar"; motivo: string; trabajoPerdido?: true };

const API = "https://api.supadata.ai/v1/transcript";
/** Escuchar el audio de un video ha tomado hasta 91 segundos, y cortar antes es pagar sin recibir. */
export const ESPERA_DE_TRANSCRIPCION_MS = 130_000;
const ESPERA_DE_CONSULTA_MS = 15_000;
const PAUSA_ENTRE_CONSULTAS_MS = 3_000;
const CONSULTANDO_MS = 60_000;

/** El idioma cuando el servicio no lo dice. Se traduce igual: en español queda como estaba. */
export const IDIOMA_DESCONOCIDO = "otro";

const SIN_RESPUESTA = "El servicio que transcribe no respondió.";
/** El corte se cobra: volver a pedirlo solo, sin que nadie lo decida, es pagar dos veces. */
const TARDO_DEMASIADO: Transcripcion = { tipo: "fallo", motivo: "Tardó demasiado en transcribirse. Puedes reintentarlo." };

type Segmento = { text?: unknown; offset?: unknown; duration?: unknown };
type Cuerpo = {
  content?: Segmento[] | string;
  lang?: string;
  jobId?: string;
  status?: string;
  details?: string;
  error?: string | { error?: string };
};

export async function pedirTranscripcion(url: string, modo: ModoDeTranscripcion, fetcher: Fetcher = fetch): Promise<Transcripcion> {
  const respuesta = await llamar(`${API}?${new URLSearchParams({ url, mode: modo })}`, ESPERA_DE_TRANSCRIPCION_MS, fetcher, TARDO_DEMASIADO);
  if ("tipo" in respuesta) return respuesta;
  const { estado, cuerpo } = respuesta;
  if (estado === 202) return cuerpo.jobId ? { tipo: "en_espera", trabajo: cuerpo.jobId } : { tipo: "reintentar", motivo: SIN_RESPUESTA };
  if (estado === 206) return { tipo: "sin_texto" };
  if (estado === 200) return leerTexto(cuerpo);
  if (estado === 403 || estado === 404) return { tipo: "fallo", motivo: "El video es privado o lo borraron." };
  if (estado === 400) return { tipo: "fallo", motivo: "El servicio que transcribe no aceptó este link." };
  return { tipo: "reintentar", motivo: SIN_RESPUESTA };
}

/** Pregunta por un trabajo que quedó en espera, que no cuesta, hasta que termine o pase un minuto. */
export async function consultarTrabajo(trabajo: string, fetcher: Fetcher = fetch): Promise<Transcripcion> {
  const limite = Date.now() + CONSULTANDO_MS;
  for (;;) {
    const respuesta = await llamar(`${API}/${encodeURIComponent(trabajo)}`, ESPERA_DE_CONSULTA_MS, fetcher, { tipo: "reintentar", motivo: SIN_RESPUESTA });
    if ("tipo" in respuesta) return respuesta;
    const { estado, cuerpo } = respuesta;
    // Un trabajo terminado se borra a la hora.
    if (estado === 404) return { tipo: "reintentar", motivo: SIN_RESPUESTA, trabajoPerdido: true };
    if (estado !== 200) return { tipo: "reintentar", motivo: SIN_RESPUESTA };
    if (cuerpo.status === "completed") return leerTexto(cuerpo);
    if (cuerpo.status === "failed") {
      const codigo = typeof cuerpo.error === "string" ? cuerpo.error : cuerpo.error?.error;
      return codigo === "transcript-unavailable" ? { tipo: "sin_texto" } : { tipo: "reintentar", motivo: SIN_RESPUESTA, trabajoPerdido: true };
    }
    if (Date.now() + PAUSA_ENTRE_CONSULTAS_MS >= limite) return { tipo: "reintentar", motivo: "El video sigue en proceso." };
    await new Promise((seguir) => setTimeout(seguir, PAUSA_ENTRE_CONSULTAS_MS));
  }
}

async function llamar(url: string, espera: number, fetcher: Fetcher, siTarda: Transcripcion): Promise<{ estado: number; cuerpo: Cuerpo } | Transcripcion> {
  const llave = process.env.SUPADATA_API_KEY;
  if (!llave) return { tipo: "cuenta_detenida", motivo: "Falta configurar el servicio que transcribe." };
  let estado: number;
  let cuerpo: Cuerpo;
  try {
    const respuesta = await fetcher(url, { headers: { "x-api-key": llave }, signal: AbortSignal.timeout(espera), cache: "no-store" });
    estado = respuesta.status;
    // Un 200 que se corta a la mitad no es un video sin texto; el cuerpo de un error sí puede faltar.
    cuerpo = (await respuesta.json().catch((error) => (estado === 200 ? Promise.reject(error) : {}))) as Cuerpo;
  } catch (error) {
    return error instanceof Error && error.name === "TimeoutError" ? siTarda : { tipo: "reintentar", motivo: SIN_RESPUESTA };
  }
  if (estado === 401) return { tipo: "cuenta_detenida", motivo: "El servicio que transcribe no aceptó nuestra llave." };
  if (estado === 402) return { tipo: "cuenta_detenida", motivo: "La cuenta del servicio que transcribe tiene un pago o un plan pendiente." };
  if (estado === 429 && /usage limit/i.test(cuerpo.details ?? "")) return { tipo: "cuenta_detenida", motivo: "Se acabó el cupo de transcripciones de este mes." };
  if (estado === 429) return { tipo: "ritmo", motivo: "El servicio que transcribe pidió ir más despacio." };
  return { estado, cuerpo };
}

function leerTexto(cuerpo: Cuerpo): Transcripcion {
  const segmentos = Array.isArray(cuerpo.content) ? cuerpo.content : [];
  const texto = typeof cuerpo.content === "string" ? cuerpo.content : segmentos.map((segmento) => String(segmento.text ?? "")).join(" ");
  // Postgres rechaza el carácter nulo dentro de un texto.
  const guion = texto.replaceAll("\u0000", "").trim();
  if (!guion) return { tipo: "sin_texto" };
  const ultimo = segmentos.at(-1);
  const fin = Number(ultimo?.offset) + Number(ultimo?.duration);
  return {
    tipo: "texto",
    guion,
    idioma: cuerpo.lang?.toLowerCase().slice(0, 2) || IDIOMA_DESCONOCIDO,
    coberturaSeg: Number.isFinite(fin) ? Math.round(fin / 100) / 10 : null,
  };
}
