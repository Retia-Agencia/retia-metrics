import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Los secretos de máquina (semáforo, cron, endpoints de integración) se validan aquí y solo aquí. Toda comparación de
 * secretos, firmas o desafíos en el código pasa por `igualEnTiempoConstante`: nadie más llama `timingSafeEqual`.
 */

/** Compara en tiempo constante. Longitudes distintas son `false` (`timingSafeEqual` lanzaría). */
export function igualEnTiempoConstante(a: Buffer | string, b: Buffer | string): boolean {
  const x = typeof a === "string" ? Buffer.from(a) : a;
  const y = typeof b === "string" ? Buffer.from(b) : b;
  return x.length === y.length && timingSafeEqual(x, y);
}

function hash(valor: string): Buffer {
  return createHash("sha256").update(valor).digest();
}

export function secretoDeSemaforoValido(request: Request): boolean {
  return secretoDeMaquinaValido(request, { header: "x-semaforo-secreto", variable: "SEMAFORO_SECRETO" });
}

export function secretoDeMaquinaValido(
  request: Request,
  { header, variable }: { header: string; variable: string },
): boolean {
  const esperado = process.env[variable];
  const recibido = request.headers.get(header);
  return Boolean(esperado && recibido && igualEnTiempoConstante(hash(esperado), hash(recibido)));
}

/** El cron de Vercel manda `Authorization: Bearer ${CRON_SECRET}`. Sin secreto configurado nadie entra. */
export function cronAutorizado(request: Request): boolean {
  const secreto = process.env.CRON_SECRET;
  const recibido = request.headers.get("authorization");
  return Boolean(secreto && recibido && igualEnTiempoConstante(recibido, `Bearer ${secreto}`));
}
