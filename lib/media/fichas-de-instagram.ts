import type { Fetcher } from "@/lib/grain/leer";
import { recortar } from "./guion-de-video";
import { idDeInstagram } from "./links-de-video";

/** El servicio que vende los datos públicos de un video de Instagram (Apify). Nulo en un campo es que no vino, no que sea cero. */

export type FichaComprada = {
  externalId: string;
  titulo: string | null;
  referente: string | null;
  vistas: number | null;
  meGusta: number | null;
  duracionSeg: string | null;
  /** De Meta: vence en unos días y no se guarda. */
  imagen: string | null;
};

export type Compra =
  | { tipo: "fichas"; fichas: FichaComprada[] }
  /** No nos atiende a nosotros (llave, pago o ritmo): no se cobró nada. */
  | { tipo: "detenido"; motivo: string }
  /** Pudo haberse cobrado. */
  | { tipo: "fallo"; motivo: string };

const API = "https://api.apify.com/v2";
export const VIDEOS_POR_COMPRA = 50;
/** El servicio corta su trabajo a este tiempo: uno que siguiera solo se cobraría sin que nadie lo reciba. */
const CORRIDA_SEG = 150;
const ESPERA_DE_COMPRA_MS = (CORRIDA_SEG + 10) * 1000;
/** Lo máximo que Apify sostiene una consulta. */
const ESPERA_POR_CONSULTA_SEG = 60;
const PAUSA_MS = 2_000;
const ESPERA_CORTA_MS = 5_000;
const ESPERA_DE_LECTURA_MS = 15_000;
const TERMINADA = new Set(["SUCCEEDED", "FAILED", "TIMED-OUT", "ABORTED"]);
/** Con holgura: la tarifa publicada llega a 2,70 USD por mil. */
const TOPE_POR_VIDEO_USD = 0.004;
const LARGO_DEL_TITULO = 200;

export const hayLlaveDeFichas = () => Boolean(process.env.APIFY_TOKEN);
const autorizacion = () => ({ authorization: `Bearer ${process.env.APIFY_TOKEN}` });

/** Lo que queda del mes en dólares, o nulo si no se pudo saber. */
export async function cupoLibreUsd(fetcher: Fetcher = fetch): Promise<number | null> {
  try {
    const respuesta = await fetcher(`${API}/users/me/limits`, { headers: autorizacion(), cache: "no-store", signal: AbortSignal.timeout(ESPERA_CORTA_MS) });
    if (!respuesta.ok) return null;
    const { data } = (await respuesta.json()) as { data?: { current?: { monthlyUsageUsd?: unknown }; limits?: { maxMonthlyUsageUsd?: unknown } } };
    const usado = data?.current?.monthlyUsageUsd;
    const tope = data?.limits?.maxMonthlyUsageUsd;
    return typeof usado === "number" && typeof tope === "number" ? tope - usado : null;
  } catch {
    return null;
  }
}

const pausa = (ms: number) => new Promise((resolver) => setTimeout(resolver, ms));
const mensajeDe = (error: unknown) => (error instanceof Error ? error.message : "Apify no respondió");

/** Espera a que la corrida termine, o hasta donde alcance el tiempo. Una consulta que falla no la da por perdida: ya se está cobrando. */
async function esperarCorrida(corrida: string, hasta: number, fetcher: Fetcher): Promise<string> {
  let estado = "sin respuesta";
  for (let falta = hasta - Date.now(); falta > 0; falta = hasta - Date.now()) {
    const espera = Math.min(ESPERA_POR_CONSULTA_SEG, Math.ceil(falta / 1000));
    try {
      const respuesta = await fetcher(`${API}/actor-runs/${corrida}?waitForFinish=${espera}`, {
        headers: autorizacion(), cache: "no-store", signal: AbortSignal.timeout(espera * 1000 + ESPERA_CORTA_MS),
      });
      if (respuesta.ok) estado = ((await respuesta.json()) as { data?: { status?: string } }).data?.status ?? estado;
    } catch (error) {
      estado = mensajeDe(error);
    }
    if (TERMINADA.has(estado)) break;
    await pausa(PAUSA_MS);
  }
  return estado;
}

async function leerCorrida(corrida: string, fetcher: Fetcher): Promise<unknown[]> {
  const respuesta = await fetcher(`${API}/actor-runs/${corrida}/dataset/items`, { headers: autorizacion(), cache: "no-store", signal: AbortSignal.timeout(ESPERA_DE_LECTURA_MS) });
  if (!respuesta.ok) throw new Error(`Apify respondió ${respuesta.status} al leer las fichas`);
  const items: unknown = await respuesta.json();
  if (!Array.isArray(items)) throw new Error("Apify no devolvió una lista");
  return items;
}

/** Compra por el id de la corrida: aunque se corte o falle, lo que alcanzó a traer se lee, porque ya se cobró. */
export async function comprarFichas(urls: readonly string[], fetcher: Fetcher = fetch): Promise<Compra> {
  const hasta = Date.now() + ESPERA_DE_COMPRA_MS;
  // Este servicio cobra por evento: el tope del cobro es `maxTotalChargeUsd`, y `maxItems` no lo limita.
  const limites = new URLSearchParams({ timeout: String(CORRIDA_SEG), maxTotalChargeUsd: (urls.length * TOPE_POR_VIDEO_USD).toFixed(3) });
  try {
    const inicio = await fetcher(`${API}/actors/apify~instagram-scraper/runs?${limites}`, {
      method: "POST",
      headers: { ...autorizacion(), "content-type": "application/json" },
      body: JSON.stringify({ directUrls: urls, resultsType: "posts", resultsLimit: 1, addParentData: false }),
      cache: "no-store",
      signal: AbortSignal.timeout(ESPERA_DE_LECTURA_MS),
    });
    if ([401, 402, 403, 429].includes(inicio.status)) return { tipo: "detenido", motivo: `Apify respondió ${inicio.status}` };
    if (!inicio.ok) return { tipo: "fallo", motivo: `Apify respondió ${inicio.status}` };
    const corrida = ((await inicio.json()) as { data?: { id?: string } }).data?.id;
    if (!corrida) return { tipo: "fallo", motivo: "Apify no dijo cuál es la corrida" };

    const estado = await esperarCorrida(corrida, hasta, fetcher);
    if (estado !== "SUCCEEDED") console.warn("[ficha] la corrida de Apify no terminó bien:", corrida, estado);
    const items = await leerCorrida(corrida, fetcher).catch(() => leerCorrida(corrida, fetcher));
    return { tipo: "fichas", fichas: items.map((item) => leerFicha(item as Record<string, unknown> | null)).filter((ficha) => ficha !== null) };
  } catch (error) {
    return { tipo: "fallo", motivo: mensajeDe(error) };
  }
}

/** Postgres rechaza el carácter nulo dentro de un texto. */
const texto = (valor: unknown) => (typeof valor === "string" && valor.replaceAll("\u0000", "").trim()) || null;
/** Instagram manda -1 en un conteo oculto. */
const positivo = (valor: unknown) => (typeof valor === "number" && Number.isFinite(valor) && valor > 0 ? valor : null);
const entero = (valor: unknown) => {
  const numero = positivo(valor);
  return numero === null ? null : Math.round(numero);
};

/** Nula si el video es privado, lo borraron o no se sabe cuál es. */
function leerFicha(item: Record<string, unknown> | null): FichaComprada | null {
  if (!item || item.error) return null;
  const codigo = texto(item.shortCode);
  const externalId = (codigo && idDeInstagram(codigo)) || texto(item.id);
  if (!externalId) return null;
  const titulo = texto(item.caption)?.split("\n")[0].trim();
  const usuario = texto(item.ownerUsername);
  const duracion = positivo(item.videoDuration);
  return {
    externalId,
    titulo: titulo ? recortar(titulo, LARGO_DEL_TITULO) : null,
    referente: usuario && `@${usuario.replace(/^@/, "")}`,
    // `videoViewCount` llega vacío casi siempre: las reproducciones vienen en `videoPlayCount`.
    vistas: entero(item.videoViewCount) ?? entero(item.videoPlayCount),
    meGusta: entero(item.likesCount),
    duracionSeg: duracion === null ? null : String(duracion),
    imagen: texto(item.displayUrl),
  };
}
