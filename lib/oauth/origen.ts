function sinBarraFinal(valor: string): string {
  return valor.replace(/\/+$/, "");
}

/** Única lectura de `AUTH_URL`: vacía o en blanco cuenta como ausente (A-197: `AUTH_URL=` en `.env.local`). */
export function origenDeLaApp(): string {
  return sinBarraFinal(process.env.AUTH_URL?.trim() || "http://localhost:3000");
}

export function urlDelRecurso(): string {
  return `${origenDeLaApp()}/api/mcp`;
}

export const issuer = origenDeLaApp;
