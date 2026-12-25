import type { ESTADOS_DE_TRANSCRIPCION } from "@/lib/db/schema";
import { num } from "@/lib/format";
import { claveDeVideo, type LinkDeVideo, type LinkRechazado } from "./links-de-video";

/** Las reglas de transcribir links que comparten el servidor y la pantalla, sin base. */

export type EstadoDeTranscripcion = (typeof ESTADOS_DE_TRANSCRIPCION)[number];

/** Los videos que terminaron sin guion. */
export const ESTADOS_SIN_GUION = ["fallo", "sin_transcript"] as const satisfies readonly EstadoDeTranscripcion[];

export const sePuedeAbandonar = (estado: EstadoDeTranscripcion) => ESTADOS_SIN_GUION.some((uno) => uno === estado);

/** Lo que pide la atención de alguien: no salió, o salió y quedó sin traducir. */
export const necesitaAtencion = ({ estado, sinTraducir }: { estado: EstadoDeTranscripcion; sinTraducir: boolean }) =>
  sePuedeAbandonar(estado) || (estado === "listo" && sinTraducir);

export const sePuedeReintentar = (video: { estado: EstadoDeTranscripcion; sinTraducir: boolean }) =>
  video.estado === "abandonado" || necesitaAtencion(video);

export const LARGO_DEL_NOMBRE = 120;

export type ConteoDeTanda = {
  total: number;
  listos: number;
  sinTraducir: number;
  enCola: number;
  sinGuion: number;
  fallaron: number;
  abandonados: number;
};

const contar = (n: number, uno: string, varios: string) => (n === 0 ? null : `${num(n)} ${n === 1 ? uno : varios}`);

/** Solo lo que hay: un «0 fallaron» hace buscar un problema que no existe. */
export function resumenDeTanda(conteo: ConteoDeTanda): string {
  const partes = [
    contar(conteo.listos, "listo", "listos"),
    contar(conteo.enCola, "en cola", "en cola"),
    contar(conteo.sinTraducir, "sin traducir", "sin traducir"),
    contar(conteo.sinGuion, "sin guion", "sin guion"),
    contar(conteo.fallaron, "falló", "fallaron"),
    contar(conteo.abandonados, "abandonado", "abandonados"),
  ];
  return partes.filter(Boolean).join(" · ") || "Sin videos";
}

export const nombreDeTanda = (titulo: string | null, total: number) => titulo ?? `${num(total)} ${total === 1 ? "link" : "links"}`;

const nombresDeIdioma = new Intl.DisplayNames("es", { type: "language" });

/** De qué idioma se tradujo, o en cuál quedó. En español no hay nada que decir. */
export function idiomaDelVideo(codigo: string | null): string | null {
  if (!codigo || codigo === "es") return null;
  return /^[a-z]{2}$/.test(codigo) ? (nombresDeIdioma.of(codigo) ?? "otro idioma") : "otro idioma";
}

export type YaTranscrito = { id: string; red: string; externalId: string; estado: EstadoDeTranscripcion };
export type LinkConocido = LinkDeVideo & { id: string };

/** Cada link cae en un solo grupo; solo los nuevos se transcriben. */
export type Revision = {
  grabados: (LinkDeVideo & { guionId?: string })[];
  fallaron: LinkConocido[];
  transcritos: LinkConocido[];
  enCola: LinkConocido[];
  nuevos: LinkDeVideo[];
  rechazados: LinkRechazado[];
};

export function repartirLinks(
  { validos, rechazados }: { validos: readonly LinkDeVideo[]; rechazados: LinkRechazado[] },
  grabados: readonly { red: string; externalId: string }[],
  transcritos: readonly YaTranscrito[],
): Revision {
  const yaGrabados = new Set(grabados.map(claveDeVideo));
  const conocidos = new Map(transcritos.map((fila) => [claveDeVideo(fila), fila]));
  const revision: Revision = { grabados: [], fallaron: [], transcritos: [], enCola: [], nuevos: [], rechazados };
  for (const link of validos) {
    const fila = conocidos.get(claveDeVideo(link));
    if (yaGrabados.has(claveDeVideo(link))) revision.grabados.push({ ...link, guionId: fila?.estado === "listo" ? fila.id : undefined });
    else if (!fila) revision.nuevos.push(link);
    else if (fila.estado === "listo") revision.transcritos.push({ ...link, id: fila.id });
    else if (fila.estado === "pendiente") revision.enCola.push({ ...link, id: fila.id });
    else revision.fallaron.push({ ...link, id: fila.id });
  }
  return revision;
}
