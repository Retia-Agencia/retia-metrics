import { createHmac } from "node:crypto";
import { igualEnTiempoConstante } from "@/lib/auth/secretos";
import type { AvisoLeido } from "@/lib/ingesta/caja-negra";
import type { Firma } from "@/lib/ingesta/recepcion";

/**
 * Lo puro del webhook de Fluxi: su firma y lo mínimo que se lee de un aviso para guardarlo una vez. Todo sale de la
 * documentación del proveedor; falta contrastarlo con una entrega real.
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

/** Nunca lanza. Un `event` desconocido o campos de más no son error: el aviso se guarda sin interpretarlo. */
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
    error: faltan.length > 0 ? `Al aviso le falta o no le sirve: ${faltan.join(", ")}.` : null,
  };
}
