import { z } from "zod";

/** El programa de una acción es el del pedido: `preparar_accion` lo pone antes de validar, porque ninguna herramienta devuelve su id. */
export const programaDelPedido = z.string().uuid("Programa inválido.").optional()
  .describe("No hace falta: es el programa del pedido.")
  .transform((id, ctx) => {
    if (id) return id;
    ctx.addIssue({ code: "custom", message: "Falta el programa." });
    return z.NEVER;
  });
