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
const CORRIDA_SEG = 170;
const ESPERA_DE_COMPRA_MS = (CORRIDA_SEG + 10) * 1000;
const ESPERA_DEL_CUPO_MS = 5_000;
const LARGO_DEL_TITULO = 200;

export const hayLlaveDeFichas = () => Boolean(process.env.APIFY_TOKEN);
const autorizacion = () => ({ authorization: `Bearer ${process.env.APIFY_TOKEN}` });

/** Lo que queda del mes en dólares, o nulo si no se pudo saber. */
export async function cupoLibreUsd(fetcher: Fetcher = fetch): Promise<number | null> {
  try {
    const respuesta = await fetcher(`${API}/users/me/limits`, { headers: autorizacion(), cache: "no-store", signal: AbortSignal.timeout(ESPERA_DEL_CUPO_MS) });
    if (!respuesta.ok) return null;
    const { data } = (await respuesta.json()) as { data?: { current?: { monthlyUsageUsd?: unknown }; limits?: { maxMonthlyUsageUsd?: unknown } } };
    const usado = data?.current?.monthlyUsageUsd;
    const tope = data?.limits?.maxMonthlyUsageUsd;
    return typeof usado === "number" && typeof tope === "number" ? tope - usado : null;
  } catch {
    return null;
  }
}

export async function comprarFichas(urls: readonly string[], fetcher: Fetcher = fetch): Promise<Compra> {
  // `maxItems` es el tope de lo que se cobra.
  const limites = new URLSearchParams({ timeout: String(CORRIDA_SEG), maxItems: String(urls.length) });
  try {
    const respuesta = await fetcher(`${API}/acts/apify~instagram-scraper/run-sync-get-dataset-items?${limites}`, {
      method: "POST",
      headers: { ...autorizacion(), "content-type": "application/json" },
      body: JSON.stringify({ directUrls: urls, resultsType: "posts", resultsLimit: 1, addParentData: false }),
      cache: "no-store",
      signal: AbortSignal.timeout(ESPERA_DE_COMPRA_MS),
    });
    if ([401, 402, 403, 429].includes(respuesta.status)) return { tipo: "detenido", motivo: `Apify respondió ${respuesta.status}` };
    if (!respuesta.ok) return { tipo: "fallo", motivo: `Apify respondió ${respuesta.status}` };
    const items: unknown = await respuesta.json();
    if (!Array.isArray(items)) return { tipo: "fallo", motivo: "Apify no devolvió una lista" };
    return { tipo: "fichas", fichas: items.map(leerFicha).filter((ficha) => ficha !== null) };
  } catch (error) {
    return { tipo: "fallo", motivo: error instanceof Error ? error.message : "Apify no respondió" };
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
