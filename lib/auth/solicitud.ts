import { cache } from "react";

/**
 * Lecturas de identidad UNA vez por request (perf, 6-nov). Para lecturas generales
 * de base de datos, el borde compartido vive en `lib/db/por-solicitud.ts`.
 *
 * La capa de identidad (`auth()` con su `revalidarToken`, `sesionEfectiva`, `rolDeVista`,
 * `programasVisibles`) se repetia en el layout, en `paginaConRol` y en la propia pagina:
 * unas 7 consultas por navegacion para responder 3 preguntas. `cache` de React memoiza
 * por render en el servidor (en el cliente y en los tests es un passthrough, asi que
 * la conducta de los tests no cambia).
 *
 * **Una escritura nunca lee de la memoria, y no hace falta una regla para eso.** El cuerpo
 * de una server action corre fuera de un render: ahi `cache` no recuerda nada y cada
 * lectura va a la base (documentado en react.dev/reference/react/cache, «Caveats»; en el
 * codigo de React, `getCacheForType` sin request devuelve un mapa nuevo). El re-render que
 * sigue a la accion (`revalidatePath`, una cookie nueva, `redirect`) es otro render, con su
 * propia memoria creada despues de la escritura, asi que ve el dato nuevo. Quitar a alguien
 * sigue surtiendo efecto en el siguiente render, que es el contrato de `revalidarToken`.
 *
 * Hasta el 8-dic la memoria se apagaba con la cabecera `next-action`. Esa cabecera sigue
 * puesta durante el re-render posterior a la accion, asi que ese render entero leia sin
 * memoria: `/mi-espacio` tras una accion corria 230 consultas con 181 identicas (medido en
 * local; en produccion, hasta 180 identicas, docs/_archivo/estudio-rendimiento-y-conexion.md §14.6).
 */

/**
 * ¿La invocacion actual es una ESCRITURA? Hoy = una server action: la cabecera
 * `next-action`, o un formulario `multipart/form-data`, que Next ejecuta como server action
 * sin esa cabecera (el envio sin JavaScript). Fuera de un request `headers()` lanza: la reja de solo lectura de
 * `guards.ts` quiere ese fallo (falla cerrado). No decide la memoria por solicitud: la
 * cabecera sigue presente en el re-render posterior a la accion (ver arriba).
 *
 * ⚠️ Cubre server actions, no route handlers (no se sabe el metodo desde aqui): mientras
 * todo write sea una server action basta. Lo vigila `tests/reja-solo-lectura-handlers.test.ts`.
 */
export async function esEscritura(): Promise<boolean> {
  const { headers } = await import("next/headers");
  const h = await headers();
  return h.get("next-action") != null || /^multipart\/form-data/i.test(h.get("content-type")?.trim() ?? "");
}

/**
 * Memoiza por render una lectura de identidad. Los argumentos se comparan por
 * identidad (`cache` usa `Object.is`): pasa solo primitivos o el MISMO objeto de sesion.
 */
export function memoizadaPorSolicitud<A extends unknown[], R>(
  lectura: (...args: A) => Promise<R>,
): (...args: A) => Promise<R> {
  return cache(lectura);
}
