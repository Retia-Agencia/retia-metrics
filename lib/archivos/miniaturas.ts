import { esUrlLocal } from "@/lib/db/es-local";
import type { Fetcher } from "@/lib/grain/leer";

/** El bucket privado de las miniaturas de Media: imágenes chicas que se muestran con una dirección firmada que no vence pronto. */

const BUCKET = "miniaturas";
const UN_ANIO_SEG = 365 * 24 * 60 * 60;
const ESPERA_MS = 15_000;

export interface AlmacenDeMiniaturas {
  /** Se pregunta antes de pagar por una imagen que no habría dónde guardar. */
  responde(): Promise<boolean>;
  /** Con la misma ruta, reemplaza. Devuelve la dirección que ve el navegador. */
  guardar(ruta: string, webp: Uint8Array<ArrayBuffer>): Promise<string>;
}

/** Nulo con una base local: el `SUPABASE_URL` de los devs es el de producción. */
export function almacenDeMiniaturas(fetcher: Fetcher = fetch): AlmacenDeMiniaturas | null {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: clave, DATABASE_URL: laBase } = process.env;
  if (!url || !clave || esUrlLocal(laBase ?? "")) return null;
  const base = `${url.replace(/\/$/, "")}/storage/v1`;
  const auth = { apikey: clave, Authorization: `Bearer ${clave}` };
  const pedir = (ruta: string, opciones: RequestInit) => fetcher(`${base}/${ruta}`, { ...opciones, cache: "no-store", signal: AbortSignal.timeout(ESPERA_MS) });
  async function exigir(que: string, ruta: string, opciones: RequestInit): Promise<Response> {
    const respuesta = await pedir(ruta, opciones);
    if (!respuesta.ok) throw new Error(`${que}: el almacén respondió ${respuesta.status}`);
    return respuesta;
  }
  return {
    responde: () => pedir(`bucket/${BUCKET}`, { headers: auth }).then((respuesta) => respuesta.ok, () => false),
    async guardar(ruta, webp) {
      const deImagen = { ...auth, "content-type": "image/webp", "cache-control": `max-age=${UN_ANIO_SEG}`, "x-upsert": "true" };
      await exigir("subir la miniatura", `object/${BUCKET}/${ruta}`, { method: "POST", headers: deImagen, body: webp });
      const firma = await exigir("firmar la miniatura", `object/sign/${BUCKET}/${ruta}`, {
        method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify({ expiresIn: 10 * UN_ANIO_SEG }),
      });
      const { signedURL } = (await firma.json()) as { signedURL?: string };
      if (!signedURL) throw new Error("firmar la miniatura: el almacén no devolvió la dirección");
      return `${base}${signedURL}`;
    },
  };
}
