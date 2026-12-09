import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Los secretos de máquina (semáforo, cron, endpoints de integración) se validan aquí y solo aquí. Toda comparación de
 * secretos, firmas o desafíos en el código pasa por `igualEnTiempoConstante`: nadie más llama `timingSafeEqual`.
 */

/**
 * Compara en tiempo constante. Cada entrada se reduce primero a su sha256 (32 bytes siempre) y se comparan los hashes:
 * ni el contenido ni el largo del secreto se pueden medir por el tiempo de respuesta, y `timingSafeEqual` nunca lanza
 * por longitudes distintas.
 */
export function igualEnTiempoConstante(a: Buffer | string, b: Buffer | string): boolean {
  return timingSafeEqual(hash(a), hash(b));
}

function hash(valor: Buffer | string): Buffer {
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
  return Boolean(esperado && recibido && igualEnTiempoConstante(esperado, recibido));
}

/** El cron de Vercel manda `Authorization: Bearer ${CRON_SECRET}`. Sin secreto configurado nadie entra. */
export function cronAutorizado(request: Request): boolean {
  const secreto = process.env.CRON_SECRET;
  const recibido = request.headers.get("authorization");
  return Boolean(secreto && recibido && igualEnTiempoConstante(recibido, `Bearer ${secreto}`));
}
