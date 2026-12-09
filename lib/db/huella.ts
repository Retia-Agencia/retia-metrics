import { createHash } from "node:crypto";
import { textoDeBitacora } from "@/lib/db/texto-de-bitacora";

/** La huella de un estado: cambia si cambia cualquier campo y no depende del orden de las llaves (misma regla que `estado-para-accion`). */
export function huellaDeEstado(estado: unknown): string {
  return createHash("sha256").update(textoDeBitacora(estado) ?? "null").digest("hex");
}
