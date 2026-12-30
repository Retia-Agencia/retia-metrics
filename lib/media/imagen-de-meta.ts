import { imageOptimizerTransform } from "next/experimental/image-optimizer-transform";
import type { Fetcher } from "@/lib/grain/leer";
import { esImagenDeMeta } from "./miniatura";

/** El doble de lo que mide una carta: nítida en pantallas densas. */
const ANCHO = 360;
const CALIDAD = 72;
const MAX_BYTES = 8_000_000;
const MAX_PIXELES = 50_000_000;
const MAX_SALTOS = 3;
const ESPERA_MS = 15_000;

/** Cada salto se revisa antes de pedirlo: una redirección no puede sacar al servidor de los dominios de Meta. */
async function pedir(direccion: string, fetcher: Fetcher): Promise<Response> {
  const signal = AbortSignal.timeout(ESPERA_MS);
  let url = direccion;
  for (let salto = 0; salto <= MAX_SALTOS; salto += 1) {
    if (!esImagenDeMeta(url) || new URL(url).protocol !== "https:") throw new Error("la imagen no está en un dominio de Meta");
    const respuesta = await fetcher(url, { redirect: "manual", signal, cache: "no-store" });
    const destino = respuesta.status >= 300 && respuesta.status < 400 ? respuesta.headers.get("location") : null;
    if (!destino) return respuesta;
    await respuesta.body?.cancel();
    url = new URL(destino, url).href;
  }
  throw new Error("la imagen redirige demasiadas veces");
}

/** Cuenta lo que llega y no lo que dice la cabecera. */
async function leerConTope(respuesta: Response): Promise<Buffer> {
  const lector = respuesta.body?.getReader();
  if (!lector) throw new Error("la imagen llegó vacía");
  const partes: Uint8Array[] = [];
  let bytes = 0;
  for (let parte = await lector.read(); !parte.done; parte = await lector.read()) {
    bytes += parte.value.byteLength;
    if (bytes > MAX_BYTES) {
      await lector.cancel();
      throw new Error("la imagen pesa demasiado");
    }
    partes.push(parte.value);
  }
  return Buffer.concat(partes);
}

async function achicar(imagen: Buffer): Promise<Uint8Array<ArrayBuffer>> {
  // Si no puede achicarla devuelve la original sin lanzar error.
  const { buffer, optimized, error } = await imageOptimizerTransform(
    { buffer: imagen, contentType: null, cacheControl: null, etag: "" },
    { href: "miniatura", width: ANCHO, quality: CALIDAD, mimeType: "image/webp" },
    { maxInputPixels: MAX_PIXELES },
  );
  if (!optimized) throw new Error("no se pudo achicar la imagen", { cause: error });
  return new Uint8Array(buffer);
}

const UN_PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
/** Se pregunta antes de pagar por imágenes que este servidor no sabría convertir. */
export const sabeAchicar = () => achicar(Buffer.from(UN_PIXEL, "base64")).then(() => true, (error: unknown) => {
  console.error("[ficha] este servidor no convierte imágenes", error);
  return false;
});

/** La imagen de Instagram en WebP, del tamaño en que la guardamos. */
export async function bajarMiniatura(url: string, fetcher: Fetcher = fetch): Promise<Uint8Array<ArrayBuffer>> {
  const respuesta = await pedir(url, fetcher);
  if (!respuesta.ok || !respuesta.headers.get("content-type")?.startsWith("image/")) {
    await respuesta.body?.cancel();
    throw new Error(`no llegó una imagen (${respuesta.status})`);
  }
  return achicar(await leerConTope(respuesta));
}
