import { z } from "zod";

/** El tope de filas de una página en toda herramienta que lista; el de `consultar_hechos`, que ya lo tenía. */
export const TAMANO_MAXIMO_DE_PAGINA_MCP = 200;

export const campoDePagina = z.number().int().min(1).max(1_000_000).default(1).describe("Página pedida, desde 1.");

/** Cada herramienta conserva su tamaño por defecto, así quien no lo pide recibe lo mismo que antes. */
export function campoDeTamanoDePagina(porDefecto: number) {
  return z.number().int().min(1).max(TAMANO_MAXIMO_DE_PAGINA_MCP).default(porDefecto)
    .describe(`Filas por página, de 1 a ${TAMANO_MAXIMO_DE_PAGINA_MCP}; sin pedirlo, ${porDefecto}.`);
}

/** Dónde empieza la página y si hay otra, sobre el total contado antes de paginar. */
export function cortarPagina(pagina: number, tamano: number, total: number): { inicio: number; haySiguiente: boolean } {
  const inicio = (pagina - 1) * tamano;
  return { inicio, haySiguiente: inicio + tamano < total };
}

/**
 * La frase que cierra todo listado paginado: si hay otra página, o que la pedida está pasada del final (con la última), para
 * que una página vacía no se lea como «no hay datos».
 */
export function fraseDeSiguientePagina(pagina: number, tamano: number, total: number): string {
  const { haySiguiente } = cortarPagina(pagina, tamano, total);
  const ultima = Math.max(1, Math.ceil(total / tamano));
  if (pagina > ultima) return `No hay página ${pagina}: la última es la ${ultima}.`;
  return haySiguiente ? `Hay otra página; pide pagina ${pagina + 1}.` : "No hay otra página.";
}
