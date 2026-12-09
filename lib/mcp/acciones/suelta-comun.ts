import { leerSueltaParaAccion } from "@/lib/calendly/suelta-para-accion";
import type { Db } from "@/lib/db/tipos";
import { huellaDeEstado } from "@/lib/db/huella";
import type { UbicacionDeObjetivoMcp } from "./tipos";

/** Dónde vive una llamada suelta, para la reja de programa de `preparar_accion` (compartido por descartarla y crear su deal). */
export async function ubicarSuelta(db: Db, callId: string): Promise<UbicacionDeObjetivoMcp | null> {
  const llamada = await leerSueltaParaAccion(db, callId);
  if (!llamada) return null;
  return {
    programId: llamada.programId,
    nombre: llamada.emailLead,
    antes: { fecha_agenda: llamada.fechaAgenda?.toISOString() ?? null, host: llamada.host },
  };
}

/** Cambia si la llamada se asigna, se anula o cambia de closer o de fecha entre la vista previa y el sí. */
export async function huellaDeSuelta(db: Db, callId: string, bloquear?: true): Promise<string | null> {
  const llamada = await leerSueltaParaAccion(db, callId, { bloquear });
  return llamada ? huellaDeEstado(llamada) : null;
}
