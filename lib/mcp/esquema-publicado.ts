import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import type { z } from "zod";

type Objeto = Record<string, unknown>;

const esObjeto = (valor: unknown): valor is Objeto =>
  valor !== null && typeof valor === "object" && !Array.isArray(valor);

/** Restricciones de valor que el cliente validaría y el servidor ya valida; no se publican. */
const RESTRICCIONES = new Set([
  "pattern", "format", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum",
  "minLength", "maxLength", "minItems", "maxItems", "uniqueItems", "multipleOf",
]);

/** Llaves cuyo valor es un mapa de nombre a esquema: las llaves del mapa son nombres, no palabras clave. */
const MAPAS_DE_ESQUEMAS = new Set(["properties", "patternProperties", "$defs", "definitions"]);
/** Llaves que con `false` cierran lo que el esquema no enumera (zod emite `items:false` en las tuplas fijas). */
const CIERRES = new Set(["additionalProperties", "items", "additionalItems", "unevaluatedItems", "unevaluatedProperties"]);
/** Llaves cuyo valor es un esquema o una lista de esquemas. */
const ESQUEMAS_HIJOS = new Set([
  "items", "prefixItems", "additionalItems", "additionalProperties", "unevaluatedItems", "unevaluatedProperties", "not", "if", "then", "else", "anyOf", "oneOf", "allOf",
]);

function conValoresConocidos(descripcion: unknown, valores: unknown[]): string {
  const frase = `Valores conocidos: ${valores.map(String).join(", ")}.`;
  return typeof descripcion === "string" && descripcion !== "" ? `${descripcion} ${frase}` : frase;
}

function admiteNull(tipo: unknown): unknown {
  if (typeof tipo === "string") return tipo === "null" ? tipo : [tipo, "null"];
  if (Array.isArray(tipo)) return tipo.includes("null") ? tipo : [...tipo, "null"];
  return tipo;
}

function comoEsquemaOLista(valor: unknown): unknown {
  return Array.isArray(valor) ? valor.map(esquemaQueSoloDescribe) : esquemaQueSoloDescribe(valor);
}

/**
 * Deja del JSON Schema de salida solo lo que describe: forma, tipos y descripciones, a todo nivel. Quita `required`,
 * `enum`/`const` (sus valores pasan a la descripción como «Valores conocidos: …»), las restricciones de valor y
 * lo que cierra el esquema (`additionalProperties`, `items`, `additionalItems`, `unevaluated*` en `false`), y hace que todo nodo con `type` admita `null`. Así un cambio de salida que no cambia el
 * tipo de un campo existente no hace que un cliente abierto rechace la respuesta (529, 536).
 *
 * Recorre sabiendo qué es palabra clave y qué es nombre: las llaves de `properties`, `patternProperties`, `$defs` y
 * `definitions` son nombres (un campo puede llamarse `required`, `type` o `enum`); solo sus valores son esquemas. Las
 * demás llaves, como `default`, `examples` o `description`, se copian tal cual.
 */
export function esquemaQueSoloDescribe<T>(esquema: T): T {
  if (!esObjeto(esquema)) return esquema;
  const salida: Objeto = {};
  for (const [clave, valor] of Object.entries(esquema)) {
    if (clave === "required" && Array.isArray(valor)) continue;
    if (clave === "enum" || clave === "const" || RESTRICCIONES.has(clave)) continue;
    if (CIERRES.has(clave) && valor === false) continue;
    if (MAPAS_DE_ESQUEMAS.has(clave) && esObjeto(valor)) {
      salida[clave] = Object.fromEntries(
        Object.entries(valor).map(([nombre, hijo]) => [nombre, esquemaQueSoloDescribe(hijo)]),
      );
    } else if (ESQUEMAS_HIJOS.has(clave)) {
      salida[clave] = comoEsquemaOLista(valor);
    } else if (clave === "type") {
      salida[clave] = admiteNull(valor);
    } else {
      salida[clave] = valor;
    }
  }
  const conocidos = Array.isArray(esquema.enum) ? esquema.enum : "const" in esquema ? [esquema.const] : null;
  if (conocidos) salida.description = conValoresConocidos(esquema.description, conocidos);
  return salida as T;
}

/**
 * La salida de una herramienta tal como la ve el cliente en `tools/list` (tickets 529 y 536): el esquema original pasado
 * por `esquemaQueSoloDescribe`, así agregar, quitar, renombrar, volver opcional o nulo un campo, o agregar un valor a un
 * enum, no hace que un chat ya conectado rechace la respuesta. La validación sigue estricta en el servidor: `validate` es
 * el del esquema original y `servidor.ts` además corre `herramienta.salida.safeParse`. Lo único que rompe es cambiarle
 * el tipo a un campo existente (docs/mcp.md §5).
 */
export function esquemaPublicado(salida: z.ZodObject): StandardSchemaWithJSON {
  const estandar = salida["~standard"];
  return {
    "~standard": {
      ...estandar,
      jsonSchema: {
        input: (opciones: Parameters<typeof estandar.jsonSchema.input>[0]) => estandar.jsonSchema.input(opciones),
        output: (opciones: Parameters<typeof estandar.jsonSchema.output>[0]) => {
          const original = estandar.jsonSchema.output(opciones);
          const publicado = esquemaQueSoloDescribe(original);
          // La raíz objeto no admite null: el SDK solo reconoce una salida de objeto si `type` es exactamente "object"; con
          // ["object","null"] la envolvería en `{result}` y la respuesta dejaría de coincidir con el esquema.
          return original.type === "object" ? { ...publicado, type: "object" } : publicado;
        },
      },
    },
  };
}
