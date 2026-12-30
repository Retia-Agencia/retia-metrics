import { sinTildes } from "@/lib/busqueda-sin-tildes";

/** Si un guion ya está escrito. Sin la base: lo preguntan la ventana, mientras se corrige, y el servidor al guardar. */

export type DondeEsta = "aqui" | "libre" | "otra_grabacion";
export interface GuionExistente {
  id: string;
  titulo: string;
  donde: DondeEsta;
  /** Su texto resumido por `claveDelTexto`: el guion completo no viaja. */
  clave: string;
}
export interface Repetido {
  donde: DondeEsta | "documento";
  /** El que ya existe. Nulo si se repite dentro del mismo documento. */
  id: string | null;
  titulo: string;
  /** Falso: solo coincide el título, y el texto puede ser otro. */
  mismoTexto: boolean;
}

const comparable = (texto: string) => sinTildes(texto).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Igual para dos textos que solo cambian en tildes, mayúsculas, signos o espacios. */
export function claveDelTexto(texto: string): string {
  const todo = comparable(texto);
  return `${todo.length}:${todo.slice(0, 200)}`;
}

/** El mismo texto pesa más que el mismo título, y lo que ya está en la grabación más que lo demás. */
const ORDEN: readonly Repetido["donde"][] = ["aqui", "documento", "libre", "otra_grabacion"];

export function buscarRepetido(guion: { titulo: string; texto: string }, existentes: readonly GuionExistente[], antes: readonly { titulo: string; texto: string }[]): Repetido | null {
  const clave = claveDelTexto(guion.texto);
  const titulo = comparable(guion.titulo);
  const candidatos = [
    ...existentes.map((otro): Repetido => ({ donde: otro.donde, id: otro.id, titulo: otro.titulo, mismoTexto: otro.clave === clave })),
    ...antes.map((otro): Repetido => ({ donde: "documento", id: null, titulo: otro.titulo, mismoTexto: claveDelTexto(otro.texto) === clave })),
  ].filter((otro) => otro.mismoTexto || comparable(otro.titulo) === titulo);
  return candidatos.sort((a, b) => Number(b.mismoTexto) - Number(a.mismoTexto) || ORDEN.indexOf(a.donde) - ORDEN.indexOf(b.donde))[0] ?? null;
}
