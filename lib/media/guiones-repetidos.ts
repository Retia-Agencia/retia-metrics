import { sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { sinTildes } from "@/lib/busqueda-sin-tildes";
import type { ClaseDeGuion } from "./clases-de-guion";
import { leerLinks } from "./links-de-video";
import { md5 } from "./md5";

/** Si un guion ya está escrito. No consulta la base: lo preguntan la ventana, mientras se corrige, y el servidor al guardar. */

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

/**
 * Igual para dos textos que solo cambian en tildes, mayúsculas, signos o espacios. Resume el texto entero: dos versiones pueden
 * cambiar solo al final. Solo cuentan letras latinas sin tilde y números: es lo único que Postgres y el
 * navegador limpian igual. Un signo separa, no se borra: «1,5» no es «15».
 */
export const claveDelTexto = (texto: string) =>
  md5(texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim());

/** Gemela SQL de `claveDelTexto`: el guion no sale de la base para compararlo. */
export const claveDelTextoSql = (texto: SQLWrapper): SQL<string> =>
  sql<string>`md5(trim(regexp_replace(lower(regexp_replace(normalize(${texto}, NFD), '[\\u0300-\\u036f]', '', 'g') collate "C"), '[^a-z0-9]+', ' ', 'g')))`;

/** El mismo texto pesa más que el mismo video, y este más que el título; después, lo que ya está en la grabación. */
const ORDEN: readonly Repetido["donde"][] = ["aqui", "documento", "libre", "otra_grabacion"];
const PESO: readonly Repetido["por"][] = ["texto", "video", "titulo"];

/** El primer video de Instagram o TikTok que aparece en las notas de un guion. */
export const videoDeReferencia = (notas: readonly string[]) => leerLinks(notas.join("\n")).validos[0] ?? null;

/** Trae su `claveDelTexto` ya sacada: al comparar todos contra todos, se saca una vez por guion. */
export interface GuionPorComparar {
  titulo: string;
  clave: string;
  video: string | null;
}

export function buscarRepetido(guion: GuionPorComparar, existentes: readonly GuionExistente[], antes: readonly GuionPorComparar[]): Repetido | null {
  const titulo = comparable(guion.titulo);
  const en = (otro: { titulo: string; clave: string; video: string | null }): Repetido["por"] | null =>
    otro.clave === guion.clave ? "texto" : guion.video !== null && otro.video === guion.video ? "video" : comparable(otro.titulo) === titulo ? "titulo" : null;
  const candidatos = [
    ...existentes,
    ...antes.map((otro) => ({ ...otro, donde: "documento" as const, id: null })),
  ].flatMap((otro): Repetido[] => {
    const por = en(otro);
    return por ? [{ donde: otro.donde, id: otro.id, titulo: otro.titulo, por }] : [];
  });
  return candidatos.sort((a, b) => PESO.indexOf(a.por) - PESO.indexOf(b.por) || ORDEN.indexOf(a.donde) - ORDEN.indexOf(b.donde))[0] ?? null;
}
