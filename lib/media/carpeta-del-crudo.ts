import { google } from "googleapis";
import { clienteGoogle, credencialesCuentaServicio } from "@/lib/sheets/auth";
import type { LeerBytes } from "./audio-del-crudo";

/** De dónde salen los videos de un crudo: el Drive de audiovisual, con la cuenta de servicio de la app y permiso de solo lectura. */

/** `huella` identifica el contenido: el mismo video copiado en otra carpeta tiene la misma. */
export type VideoDelCrudo = { id: string; nombre: string; huella: string; bytes: number };

/** Un video ya revisado. Si no trae un audio que sepamos leer, `ilegible` dice por qué y los demás siguen. */
export type ArchivoDelCrudo = VideoDelCrudo & { duracionSeg: number; ilegible: string | null };

export interface FuenteDeCrudos {
  videos(url: string): Promise<VideoDelCrudo[]>;
  abrir(video: VideoDelCrudo): LeerBytes;
}

/** El link no sirve como está: lo arregla una persona, no otro intento. El mensaje se le muestra. */
export class CrudoInaccesible extends Error {}

const SOLO_LECTURA = ["https://www.googleapis.com/auth/drive.readonly"];
const CARPETA = "application/vnd.google-apps.folder";
/**
 * Drive da 325.000 unidades por minuto a cada cuenta y cada pedazo cuesta 200: unos 27 por segundo
 * (https://developers.google.com/workspace/drive/api/guides/limits). Se pide un poco por debajo.
 */
const ENTRE_PEDIDOS_MS = 42;
const INTENTOS = 4;
const ESPERA_MS = 10_000;

const idDelLink = (url: string) => /\/(?:folders|d)\/([\w-]{15,})/.exec(url)?.[1] ?? /[?&]id=([\w-]{15,})/.exec(url)?.[1];

const sinPermiso = () => new CrudoInaccesible(`No pudimos abrir ese link. Comparte la carpeta con ${credencialesCuentaServicio().client_email}, como lector.`);

/** Un 403 puede ser falta de permiso o de cupo, y solo el texto lo dice: el cupo vuelve solo. */
const esDePermiso = (estado: number | undefined, detalle: string) => estado === 404 || (estado === 403 && !/rateLimit|quota/i.test(detalle));

const pausa = (ms: number) => new Promise((seguir) => setTimeout(seguir, ms));

/** Reparte los pedidos en el tiempo, entre todos los que leen a la vez. */
function crearRitmo(cadaMs: number) {
  let libre = 0;
  return async () => {
    const ahora = Date.now();
    libre = Math.max(libre + cadaMs, ahora);
    if (libre > ahora) await pausa(libre - ahora);
  };
}

export function crudosDeDrive(): FuenteDeCrudos {
  const auth = clienteGoogle(SOLO_LECTURA);
  const drive = google.drive({ version: "v3", auth });
  const turno = crearRitmo(ENTRE_PEDIDOS_MS);

  return {
    async videos(url) {
      const id = idDelLink(url);
      if (!id) throw new CrudoInaccesible("Ese link no es de una carpeta de Drive. Corrígelo en la grabación.");
      const campos = "id, name, mimeType, size, md5Checksum";
      const raiz = await drive.files.get({ fileId: id, supportsAllDrives: true, fields: campos }, { timeout: ESPERA_MS }).catch((error: unknown) => {
        const { response } = error as { response?: { status?: number; data?: unknown } };
        throw esDePermiso(response?.status, JSON.stringify(response?.data ?? "")) ? sinPermiso() : error;
      });
      const hijos = [];
      if (raiz.data.mimeType !== CARPETA) hijos.push(raiz.data);
      else {
        for (let pageToken: string | undefined; ; ) {
          const { data } = await drive.files.list({
            q: `'${id}' in parents and trashed = false`,
            supportsAllDrives: true,
            includeItemsFromAllDrives: true,
            orderBy: "name",
            pageSize: 1000,
            pageToken,
            fields: `nextPageToken, files(${campos})`,
          }, { timeout: ESPERA_MS });
          hijos.push(...(data.files ?? []));
          if (!data.nextPageToken) break;
          pageToken = data.nextPageToken;
        }
      }
      const videos = hijos
        .filter((hijo) => hijo.id && hijo.mimeType?.startsWith("video/"))
        .map((hijo) => ({ id: hijo.id!, nombre: hijo.name ?? "Sin nombre", huella: hijo.md5Checksum ?? hijo.id!, bytes: Number(hijo.size) }));
      if (videos.length > 0) return videos;
      // Oír las dos cámaras es pagar dos veces lo mismo: la persona dice cuál.
      throw new CrudoInaccesible(
        hijos.some((hijo) => hijo.mimeType === CARPETA) ? "Ese link tiene carpetas adentro. Pega el de la carpeta de una sola cámara." : "Esa carpeta no tiene videos.",
      );
    },

    abrir: (video) => async (desde, hasta) => {
      let fallo = "";
      for (let intento = 0; intento < INTENTOS; intento += 1) {
        if (intento > 0) await pausa(500 * 2 ** (intento - 1));
        await turno();
        try {
          const { token } = await auth.getAccessToken();
          const respuesta = await fetch(`https://www.googleapis.com/drive/v3/files/${video.id}?alt=media&supportsAllDrives=true`, {
            headers: { authorization: `Bearer ${token}`, range: `bytes=${desde}-${hasta - 1}` },
            signal: AbortSignal.timeout(ESPERA_MS),
            cache: "no-store",
          });
          if (respuesta.status === 206) {
            const bytes = Buffer.from(await respuesta.arrayBuffer());
            if (bytes.length === hasta - desde) return bytes;
            fallo = "respuesta incompleta";
            continue;
          }
          fallo = String(respuesta.status);
          // Un 200 sería el video entero, y no se baja.
          if (respuesta.ok) await respuesta.body?.cancel();
          else if (esDePermiso(respuesta.status, await respuesta.text())) throw sinPermiso();
        } catch (error) {
          if (error instanceof CrudoInaccesible) throw error;
          fallo = error instanceof Error ? error.name : "sin red";
        }
      }
      throw new Error(`Drive no entregó el audio (${fallo}).`);
    },
  };
}
