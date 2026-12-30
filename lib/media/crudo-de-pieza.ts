import { textoDelTramo } from "./minutos";

/** Dónde está una pieza en el crudo: la carpeta, el video de esa carpeta si se sabe cuál, y sus segundos. */
export interface CrudoDePieza {
  url: string;
  video: { id: string; nombre: string } | null;
  desdeSeg: number | null;
  hastaSeg: number | null;
}

type Fila = { crudoUrl: string | null; crudoVideoId: string | null; crudoVideoNombre: string | null; crudoDesdeSeg: number | null; crudoHastaSeg: number | null };

export const videoDePieza = ({ crudoVideoId: id, crudoVideoNombre: nombre }: Pick<Fila, "crudoVideoId" | "crudoVideoNombre">) => (id !== null && nombre !== null ? { id, nombre } : null);

export const crudoDePieza = (fila: Fila): CrudoDePieza | null =>
  fila.crudoUrl === null ? null : { url: fila.crudoUrl, video: videoDePieza(fila), desdeSeg: fila.crudoDesdeSeg, hastaSeg: fila.crudoHastaSeg };

export const linkDelVideo = (id: string) => `https://drive.google.com/file/d/${id}/view`;

/** El video si se sabe cuál es; si no, la carpeta. */
export const linkDelCrudo = ({ url, video }: Pick<CrudoDePieza, "url" | "video">) =>
  video ? { href: linkDelVideo(video.id), texto: "Abrir el video" } : { href: url, texto: "Abrir la carpeta" };

/** «C1133.MP4 · Del minuto 06:00 al 06:50», con lo que se sepa. */
export const dondeEstaEnElCrudo = ({ video, desdeSeg, hastaSeg }: Omit<CrudoDePieza, "url">) =>
  [video?.nombre, textoDelTramo(desdeSeg, hastaSeg)].filter(Boolean).join(" · ") || null;
