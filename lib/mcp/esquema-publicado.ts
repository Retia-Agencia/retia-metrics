import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import type { z } from "zod";

/**
 * Quita `additionalProperties: false` en todos los niveles de un JSON Schema. Solo toca esa clave cuando vale
 * `false`; el esquema de una propiedad que se llame igual es un objeto, nunca `false`, y no se confunde.
 */
export function sinPropiedadesCerradas<T>(esquema: T): T {
  if (Array.isArray(esquema)) return esquema.map(sinPropiedadesCerradas) as T;
  if (esquema === null || typeof esquema !== "object") return esquema;
  const salida: Record<string, unknown> = {};
  for (const [clave, valor] of Object.entries(esquema)) {
    if (clave === "additionalProperties" && valor === false) continue;
    salida[clave] = sinPropiedadesCerradas(valor);
  }
  return salida as T;
}

/**
 * La salida de una herramienta tal como la ve el cliente en `tools/list` (ticket 529): igual que el esquema `.strict()`
 * pero sin `additionalProperties:false`, así un campo agregado en un deploy no hace que un chat ya conectado rechace la
 * respuesta. La validación sigue estricta en el servidor: `validate` es el del esquema original y `servidor.ts` además
 * corre `herramienta.salida.safeParse`. Quitar un campo o cambiarle el tipo sí rompe y se anuncia (docs/mcp.md §5).
 */
export function esquemaPublicado(salida: z.ZodObject): StandardSchemaWithJSON {
  const estandar = salida["~standard"];
  return {
    "~standard": {
      ...estandar,
      jsonSchema: {
        input: (opciones: Parameters<typeof estandar.jsonSchema.input>[0]) => estandar.jsonSchema.input(opciones),
        output: (opciones: Parameters<typeof estandar.jsonSchema.output>[0]) =>
          sinPropiedadesCerradas(estandar.jsonSchema.output(opciones)),
      },
    },
  };
}
