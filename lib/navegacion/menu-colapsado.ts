/** Si la persona dejó el menú en solo íconos. Va en una cookie para que el servidor ya lo pinte así, sin salto al cargar. */
export const COOKIE_MENU_COLAPSADO = "menu_colapsado";

/** `null`: la persona nunca lo ha tocado. */
export function leerMenuColapsado(cookie: string | undefined): boolean | null {
  return cookie === undefined ? null : cookie === "1";
}

export function recordarMenuColapsado(colapsado: boolean): void {
  document.cookie = `${COOKIE_MENU_COLAPSADO}=${colapsado ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
}
