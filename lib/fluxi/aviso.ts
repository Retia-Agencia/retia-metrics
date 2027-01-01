import { createHmac } from "node:crypto";
import { z } from "zod";
import { igualEnTiempoConstante } from "@/lib/auth/secretos";
import type { AvisoLeido } from "@/lib/ingesta/caja-negra";
import type { Firma } from "@/lib/ingesta/recepcion";

/**
 * Lo puro del webhook de Fluxi: su firma y lo mínimo que se lee de un aviso para guardarlo una vez. Todo sale de la
 * documentación del proveedor y de sus avisos de prueba.
 */

/**
 * `X-Fluxi-Signature: sha256=<hex>`, HMAC-SHA256 de `<X-Fluxi-Timestamp>.<cuerpo crudo>`. La antigüedad no se revisa: Fluxi
 * reintenta 48 horas sin decir si renueva la hora, y a un repetido lo para su `event_id`.
 */
export function verificarFirmaFluxi(cuerpo: string, headers: Headers, secreto: string): Firma {
  const firma = headers.get("x-fluxi-signature");
  const hora = headers.get("x-fluxi-timestamp");
  if (!firma || !hora) return "ausente";
  const hex = /^sha256=([0-9a-f]{64})$/i.exec(firma)?.[1];
  if (!hex) return "invalida";
  const esperado = createHmac("sha256", secreto).update(`${hora}.${cuerpo}`, "utf8").digest();
  return igualEnTiempoConstante(Buffer.from(hex, "hex"), esperado) ? "valida" : "invalida";
}

/** El largo y los caracteres que acepta el índice único: uno más raro haría fallar el guardado en cada reintento. */
const EVENTO_ID = /^[\x20-\x7e]{1,200}$/;

/** Un id de Fluxi, que llega como número o como texto. */
export const idDeFluxi = z.union([z.number().int(), z.string().trim().regex(EVENTO_ID)]).transform(String);

const EVENTOS_CON_RESUMEN = ["lead.qualified", "lead.disqualified"] as const;

export const traeResumen = (event: unknown): boolean => EVENTOS_CON_RESUMEN.some((conocido) => conocido === event);

const esquemaDeResumen = z.object({
  event: z.enum(EVENTOS_CON_RESUMEN),
  data: z.object({
    conversation_id: idDeFluxi,
    rule_key: z.string().trim().min(1).nullish().catch(null),
    // Postgres no guarda el carácter nulo, y el resumen se escribe en la misma transacción que la cita.
    summary: z.string().transform((texto) => texto.replaceAll("\u0000", "").trim()).refine((texto) => texto !== ""),
  }),
}).transform(({ event, data }) => ({ event, conversacion: data.conversation_id, regla: data.rule_key ?? null, resumen: data.summary }));

/** El resumen de la conversación de un aviso `lead.*`, o `null` si no lo trae completo. */
export const leerResumenDeFluxi = (aviso: unknown): z.output<typeof esquemaDeResumen> | null =>
  esquemaDeResumen.safeParse(aviso).data ?? null;

/** Nunca lanza. Un `event` desconocido o campos de más no son error. Lo que se aplica lo lee `citas.ts`. */
export function leerAvisoDeFluxi(cuerpo: string): AvisoLeido {
  let aviso: unknown;
  try {
    aviso = JSON.parse(cuerpo);
  } catch {
    return { eventoId: null, prueba: false, error: "El cuerpo no es JSON." };
  }
  const { event, event_id, occurred_at, test } = (aviso ?? {}) as Record<string, unknown>;
  const eventoId = typeof event_id === "string" && EVENTO_ID.test(event_id) ? event_id : null;
  const faltan = Object.entries({ event, event_id: eventoId, occurred_at }).flatMap(([campo, valor]) => (valor ? [] : [campo]));
  return {
    eventoId,
    prueba: test === true,
    // Sin `event_id` cada reintento es otro sobre, y cada uno dejaría su nota.
    resumenPendienteDe: test === true || faltan.length > 0 ? null : leerResumenDeFluxi(aviso)?.conversacion ?? null,
    error: faltan.length > 0 ? `Al aviso le falta o no le sirve: ${faltan.join(", ")}.` : null,
  };
}
