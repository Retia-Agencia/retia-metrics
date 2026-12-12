import { randomUUID } from "node:crypto";
import { capacidadesDeLectura, type CapacidadesDeLectura } from "@/lib/auth/lectura";
import type { Rol } from "@/lib/auth/roles";

/** Quién lee en `consultar_datos`: las capacidades salen de la función de la app, como en la herramienta. */
export function lectorDePrueba(
  rol: Rol,
  opciones: { persona?: string; operaComoCloser?: boolean; alcanceLimitado?: boolean; operaEn?: readonly string[] } = {},
): CapacidadesDeLectura & { persona: string } {
  const persona = opciones.persona ?? randomUUID();
  return {
    persona,
    ...capacidadesDeLectura({
      userId: persona, rol, operaComoCloser: opciones.operaComoCloser ?? false, alcanceLimitado: opciones.alcanceLimitado ?? false,
      operaEn: opciones.operaEn ?? [],
    }),
  };
}
