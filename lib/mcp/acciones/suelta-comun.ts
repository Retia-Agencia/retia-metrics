import { leerSueltaParaAccion } from "@/lib/calendly/suelta-para-accion";
import type { Db } from "@/lib/db/tipos";
import { huellaDeEstado } from "@/lib/db/huella";
import { estadoParaAccionDeal, estadoParaAccionLlamada } from "@/lib/deals/estado-para-accion";
import { estadoDeLineasParaAccion } from "@/lib/deals/lineas-para-accion";
import { fechaHoraEnBogota, monto } from "@/lib/format";
import { nombresDeUsuariosYCohortes } from "@/lib/queries/resolver-filtros";
import type { UbicacionDeObjetivoMcp } from "./tipos";

/** Dónde vive una llamada suelta, para la reja de programa de `preparar_accion` (compartido por descartarla y crear su deal). */
export async function ubicarSuelta(db: Db, callId: string): Promise<(UbicacionDeObjetivoMcp & { origen: string }) | null> {
  const llamada = await leerSueltaParaAccion(db, callId);
  if (!llamada) return null;
  return {
    programId: llamada.programId,
    nombre: llamada.emailLead,
    origen: llamada.origen,
    antes: { fecha_agenda: llamada.fechaAgenda?.toISOString() ?? null, host: llamada.host },
  };
}

/** Cambia si la llamada se asigna, se anula o cambia de closer o de fecha entre la vista previa y el sí. */
export async function huellaDeSuelta(db: Db, callId: string, bloquear?: true): Promise<string | null> {
  const llamada = await leerSueltaParaAccion(db, callId, { bloquear });
  return llamada ? huellaDeEstado(llamada) : null;
}

/** A nombre de quién está el deal y qué vende: colgarle una llamada puede cambiar las dos cosas (`efectoSobreElDeal`). */
export async function duenoYSkusDelDeal(db: Db, dealId: string): Promise<{ dueno: string; skus: string }> {
  const deal = await estadoParaAccionDeal(db, dealId);
  const lineas = await estadoDeLineasParaAccion(db, dealId);
  const ownerUserId = deal?.ownerUserId;
  return {
    dueno: ownerUserId ? (await nombresDeUsuariosYCohortes(db, [ownerUserId], [])).usuarios.get(ownerUserId) ?? "Sin nombre" : "sin dueño",
    skus: lineas?.lineas.map((linea) => `${linea.sku} por ${monto(Number(linea.valor_vendido_usd), "USD")}`).join(", ") || "sin SKU",
  };
}

/** "se cancela la cita del 15 dic 2026, 10:00": las citas del deal que la llamada colgada reemplaza; null si no hay. */
export async function citasQueSeCancelan(db: Db, citas: readonly { dealId: string; callId: string }[]): Promise<string | null> {
  const fechas = [];
  for (const { dealId, callId } of citas) {
    const cita = await estadoParaAccionLlamada(db, dealId, callId);
    if (cita?.fechaAgenda) fechas.push(fechaHoraEnBogota(cita.fechaAgenda));
  }
  if (fechas.length === 0) return null;
  return `${fechas.length > 1 ? "se cancelan las citas" : "se cancela la cita"} del ${fechas.join(" y del ")}`;
}
