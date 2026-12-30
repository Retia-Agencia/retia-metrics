/** Múltiplo de 2, 3, 4, 6 y 8: la última fila de una página queda llena en casi todos los anchos. */
export const CARTAS_POR_PAGINA = 24;

/** La página pedida, dentro de las que hay. */
export function paginaDeCartas(total: number, pedida: string | undefined) {
  const paginas = Math.max(1, Math.ceil(total / CARTAS_POR_PAGINA));
  const pagina = Math.min(paginas, Math.max(1, Math.trunc(Number(pedida)) || 1));
  return { pagina, paginas, desde: (pagina - 1) * CARTAS_POR_PAGINA };
}
