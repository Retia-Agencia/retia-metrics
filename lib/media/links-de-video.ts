/** Lee links de Instagram y TikTok de un texto pegado y saca la identidad de cada video. Puro. */

export type RedDeVideo = "instagram" | "tiktok";
export type LinkDeVideo = { red: RedDeVideo; externalId: string; url: string };
export type LinkRechazado = { texto: string; razon: string };

/** La red va adentro: los ids de Instagram y TikTok tienen los mismos 19 dígitos y pueden coincidir. */
export const claveDeVideo = ({ red, externalId }: { red: string; externalId: string }) => `${red}:${externalId}`;

const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** El id de Instagram es el código del link leído en base 64. Con `Number` se redondea y el video deja de reconocerse. */
export function idDeInstagram(codigo: string): string | null {
  let id = BigInt(0);
  for (const letra of codigo) {
    const valor = ALFABETO.indexOf(letra);
    if (valor < 0) return null;
    id = id * BigInt(64) + BigInt(valor);
  }
  return id.toString();
}

const LINK = /https?:\/\/[^\s<>"']+|(?:www\.)?(?:instagram|tiktok)\.com\/[^\s<>"']+/gi;
// El código va hasta la barra o el final: uno a medias sería el id de otro video.
const INSTAGRAM = /instagram\.com\/(?!share\/)(?:[\w.]+\/)?(?:p|reel|reels|tv)\/(?!audio(?:\/|$))([A-Za-z0-9_-]{5,30})(?=\/|$)/i;
const INSTAGRAM_CORTO = /instagram\.com\/share\//i;
const TIKTOK = /tiktok\.com\/@([\w.-]+)\/video\/(\d{5,25})/i;
const TIKTOK_CORTO = /(?:vm\.tiktok\.com\/|tiktok\.com\/t\/)/i;

const sinCola = (link: string) => link.split(/[?#]/)[0].replace(/[.,;:!)\]}>]+$/, "");

function razonDeRechazo(url: string): string {
  if (TIKTOK_CORTO.test(url)) return "Es un link corto de TikTok. Ábrelo y copia el link largo, el que tiene /video/.";
  if (INSTAGRAM_CORTO.test(url)) return "Es un link corto de Instagram. Ábrelo y copia el link largo, el que tiene /p/ o /reel/.";
  if (/instagram\.com/i.test(url)) return "Es de Instagram, pero no de un reel ni de un post.";
  if (/tiktok\.com/i.test(url)) return "Es de TikTok, pero no de un video.";
  return "No es un link de Instagram ni de TikTok.";
}

function identificar(url: string): LinkDeVideo | null {
  const codigo = INSTAGRAM.exec(url)?.[1];
  const id = codigo ? idDeInstagram(codigo) : null;
  if (id) return { red: "instagram", externalId: id, url: `https://www.instagram.com/p/${codigo}/` };
  const tiktok = TIKTOK.exec(url);
  if (tiktok) return { red: "tiktok", externalId: tiktok[2], url: `https://www.tiktok.com/@${tiktok[1]}/video/${tiktok[2]}` };
  return null;
}

export function leerLinks(texto: string): { validos: LinkDeVideo[]; rechazados: LinkRechazado[] } {
  const validos = new Map<string, LinkDeVideo>();
  const rechazados = new Map<string, LinkRechazado>();
  for (const pegado of texto.match(LINK) ?? []) {
    const url = sinCola(pegado);
    const link = identificar(url);
    if (link) validos.set(claveDeVideo(link), validos.get(claveDeVideo(link)) ?? link);
    else rechazados.set(pegado, { texto: pegado, razon: razonDeRechazo(url) });
  }
  return { validos: [...validos.values()], rechazados: [...rechazados.values()] };
}
