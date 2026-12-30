import { sinTildes } from "@/lib/busqueda-sin-tildes";
import type { ClaseDeGuion } from "./clases-de-guion";
import { leerLinks } from "./links-de-video";

/** Si un guion ya está escrito. Sin la base: lo preguntan la ventana, mientras se corrige, y el servidor al guardar. */

export type DondeEsta = "aqui" | "libre" | "otra_grabacion";
export interface GuionExistente {
  id: string;
  titulo: string;
  clase: ClaseDeGuion;
  donde: DondeEsta;
  /** Su texto resumido por `claveDelTexto`: el guion completo no viaja. */
  clave: string;
  /** El video de referencia, por `claveDeVideo`. */
  video: string | null;
  /** Las que tiene en esta grabación. Nulo en los demás: las suyas son de otra y no pasan a esta. */
  notas: string | null;
}
export interface Repetido {
  donde: DondeEsta | "documento";
  /** El que ya existe. Nulo si se repite dentro del mismo documento. */
  id: string | null;
  titulo: string;
  /** En qué coincide. Solo con el mismo texto es seguro que es el mismo guion. */
  por: "texto" | "video" | "titulo";
}

const comparable = (texto: string) => sinTildes(texto).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Igual para dos textos que solo cambian en tildes, mayúsculas, signos o espacios. Resume el texto entero: dos versiones pueden cambiar solo al final. */
export function claveDelTexto(texto: string): string {
  const todo = comparable(texto);
  let [a, b] = [7, 11];
  for (let i = 0; i < todo.length; i++) {
    a = Math.imul(a ^ todo.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ todo.charCodeAt(i), 0x5bd1e995);
  }
  return `${todo.length}:${a >>> 0}:${b >>> 0}`;
}

/** El mismo texto pesa más que el mismo video, y este más que el título; después, lo que ya está en la grabación. */
const ORDEN: readonly Repetido["donde"][] = ["aqui", "documento", "libre", "otra_grabacion"];
const PESO: readonly Repetido["por"][] = ["texto", "video", "titulo"];

/** El primer video de Instagram o TikTok que aparece en las notas de un guion. */
export const videoDeReferencia = (notas: readonly string[]) => leerLinks(notas.join("\n")).validos[0] ?? null;

export interface GuionPorRevisar {
  titulo: string;
  texto: string;
  video: string | null;
}

export function buscarRepetido(guion: GuionPorRevisar, existentes: readonly GuionExistente[], antes: readonly GuionPorRevisar[]): Repetido | null {
  const clave = claveDelTexto(guion.texto);
  const titulo = comparable(guion.titulo);
  const en = (otro: { titulo: string; clave: string; video: string | null }): Repetido["por"] | null =>
    otro.clave === clave ? "texto" : guion.video !== null && otro.video === guion.video ? "video" : comparable(otro.titulo) === titulo ? "titulo" : null;
  const candidatos = [
    ...existentes,
    ...antes.map((otro) => ({ ...otro, donde: "documento" as const, id: null, clave: claveDelTexto(otro.texto) })),
  ].flatMap((otro): Repetido[] => {
    const por = en(otro);
    return por ? [{ donde: otro.donde, id: otro.id, titulo: otro.titulo, por }] : [];
  });
  return candidatos.sort((a, b) => PESO.indexOf(a.por) - PESO.indexOf(b.por) || ORDEN.indexOf(a.donde) - ORDEN.indexOf(b.donde))[0] ?? null;
}
