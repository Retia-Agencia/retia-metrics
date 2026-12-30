/** El bucket privado de las miniaturas de Media: imágenes chicas que se muestran con una dirección firmada que no vence pronto. */

const BUCKET = "miniaturas";
const UN_ANIO_SEG = 365 * 24 * 60 * 60;
const ESPERA_MS = 15_000;

/** El cockpit tiene el suyo, público y con el mismo nombre. */
export const urlDeLaCopiaDelCockpit = (urlDelCockpit: string, nombre: string) => `${urlDelCockpit}/storage/v1/object/public/miniaturas/${nombre}.jpg`;

export function almacenDeMiniaturas(urlBase: string, clave: string) {
  const base = `${urlBase.replace(/\/$/, "")}/storage/v1`;
  const auth = { apikey: clave, Authorization: `Bearer ${clave}` };
  const json = { ...auth, "content-type": "application/json" };
  const pedir = (ruta: string, opciones: RequestInit) => fetch(`${base}/${ruta}`, { ...opciones, signal: AbortSignal.timeout(ESPERA_MS) });
  async function exigir(que: string, ruta: string, opciones: RequestInit): Promise<Response> {
    const respuesta = await pedir(ruta, opciones);
    if (!respuesta.ok) throw new Error(`${que}: el almacén respondió ${respuesta.status}`);
    return respuesta;
  }
  return {
    async crearSiFalta(): Promise<void> {
      if ((await pedir(`bucket/${BUCKET}`, { headers: auth })).ok) return;
      const datos = { id: BUCKET, name: BUCKET, public: false, file_size_limit: 200_000, allowed_mime_types: ["image/webp"] };
      await exigir("crear el bucket", "bucket", { method: "POST", headers: json, body: JSON.stringify(datos) });
    },
    /** La ruta la decide quien llama: con la misma, reemplaza. El navegador la guarda un año. */
    async subir(ruta: string, webp: Uint8Array<ArrayBuffer>): Promise<void> {
      const headers = { ...auth, "content-type": "image/webp", "cache-control": `max-age=${UN_ANIO_SEG}`, "x-upsert": "true" };
      await exigir("subir", `object/${BUCKET}/${ruta}`, { method: "POST", headers, body: webp });
    },
    async firmarPorDiezAnios(ruta: string): Promise<string> {
      const respuesta = await exigir("firmar", `object/sign/${BUCKET}/${ruta}`, { method: "POST", headers: json, body: JSON.stringify({ expiresIn: 10 * UN_ANIO_SEG }) });
      const { signedURL } = (await respuesta.json()) as { signedURL?: string };
      if (!signedURL) throw new Error("firmar: el almacén no devolvió la dirección");
      return `${base}${signedURL}`;
    },
  };
}
