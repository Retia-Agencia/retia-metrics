import { z } from "zod";

import { ErrorDeApp, ErrorDeCampo } from "@/lib/errors";

/**
 * Traduce los errores de validacion de zod al contrato de `lib/errors`.
 *
 * El molde de catalogo y los esquemas lanzan `ZodError` cuando la entrada no
 * valida; el llamador (una server action, un route handler, un script) tiene que
 * recibir siempre un `ErrorDeApp` con `status`, nunca un error crudo que se
 * filtre al navegador. La misma pregunta —"¿como sale una entrada invalida hacia
 * el cliente?"— vivia copiada byte a byte en NUEVE modulos de `lib/catalogo/` y
 * `lib/mutations/`; por la regla de AGENTS.md ("si dos lugares responden la MISMA
 * pregunta, la respuesta vive en un modulo y los dos la importan") vive aca y
 * ellos la importan.
 *
 * Vive fuera de `lib/errors.ts` a proposito: ese modulo no importa nada, y todo
 * route handler que solo necesita `ErrorDeApp` no tiene por que arrastrar zod.
 * Es el mismo reparto que ya existe con `lib/db/errores.ts` para los codigos de
 * Postgres.
 */
export async function normalizando<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof ErrorDeApp) throw error;
    if (error instanceof z.ZodError) {
      const [primero] = error.issues;
      const mensaje = primero?.message ?? "Petición inválida.";
      // El campo viaja con el error para que la pantalla lo muestre junto a él (`ErrorDeCampo`).
      const campo = primero?.path[0];
      throw typeof campo === "string" ? new ErrorDeCampo(mensaje, 400, campo) : new ErrorDeApp(mensaje, 400);
    }
    throw error;
  }
}

/** El pedido de un endpoint de máquina: cuerpo vacío es `{}` y un JSON roto llega a zod como null (400). */
export function pedidoDeMaquina<T>(request: Request, esquema: z.ZodType<T>): Promise<T> {
  return normalizando(async () => {
    const cuerpo = await request.text();
    let json: unknown = {};
    if (cuerpo.trim() !== "") {
      try { json = JSON.parse(cuerpo); } catch { json = null; }
    }
    return esquema.parse(json);
  });
}
