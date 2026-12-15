import { z } from "zod";
import { eventoParaAgendar, horasDisponibles } from "@/lib/calendly/escritura";
import {
  esquemaDiaDeAgenda,
  esquemaHoraDeAgenda,
  esquemaHoraElegida,
  invitadoDelDeal,
  resolverHoraElegida,
  type HoraElegida,
} from "@/lib/deals/agendar-llamada";
import { esquemaLinkDeReunion, instante } from "@/lib/deals/llamadas";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { fechaHoraEnBogota, instanteDeBogota } from "@/lib/format";
import { entreComillas, unir } from "./resumen";
import type { Db } from "@/lib/db/tipos";

/**
 * Lo que comparten `agendar_llamada` y `reagendar_llamada`: cómo se pide la hora (la ficha tiene
 * dos caminos, Calendly o manual) y cómo se revisa en la vista previa SIN reservar nada. La
 * reserva y la escritura son las funciones de la ficha (`lib/deals/agendar-llamada.ts`).
 */

export const camposDeHora = {
  modo: z.enum(["calendly", "manual"]),
  dia: esquemaDiaDeAgenda,
  hora: esquemaHoraDeAgenda,
  link_reunion: esquemaLinkDeReunion.optional(),
  notas: z.string().trim().min(1).max(2000, "Las notas son muy largas.").optional(),
};

export interface PedidoDeHora {
  modo: "calendly" | "manual";
  dia: string;
  hora: string;
  linkReunion?: string;
}

/** Día y hora de Bogotá a lo que entiende la ficha. Una cita manual lleva link; una de Calendly no. */
export function horaElegidaDe(pedido: PedidoDeHora): Promise<HoraElegida> {
  return normalizando(async () => {
    if (pedido.modo === "calendly") {
      if (pedido.linkReunion) throw new ErrorDeApp("El link de la reunión solo va en una cita manual: Calendly genera el suyo.", 422);
      return esquemaHoraElegida.parse({ tipo: "calendly", fecha: instante(pedido.dia, pedido.hora) });
    }
    if (!pedido.linkReunion) throw new ErrorDeApp("Una cita manual necesita el link de la reunión.", 422);
    return esquemaHoraElegida.parse({ tipo: "manual", dia: pedido.dia, hora: pedido.hora, link: pedido.linkReunion });
  });
}

/** La cita pedida como la lee la persona: hora de Bogotá, modo, link y notas. */
export function citaPedida(pedido: PedidoDeHora & { notas?: string }): string {
  const cuando = instanteDeBogota(pedido.dia, pedido.hora);
  return unir([
    `${cuando ? fechaHoraEnBogota(cuando) : `${pedido.dia} ${pedido.hora}`} (hora de Bogotá)`,
    pedido.modo === "calendly" ? "reservada en Calendly" : `manual${pedido.linkReunion ? `, link ${pedido.linkReunion}` : ""}`,
    pedido.notas && `notas ${entreComillas(pedido.notas)}`,
  ], ", ");
}

export interface RevisionDeCalendly {
  etiqueta: string;
  invitado: string;
  cuando: string;
  aviso: string;
}

/**
 * Lo que se haría en Calendly, sin hacerlo: el evento (closer o round robin), a nombre de quién y
 * si la hora sigue libre (lectura). Rechaza con la razón si no se puede reservar.
 */
export async function revisarReservaDeCalendly(db: Db, dealId: string, horaElegida: HoraElegida): Promise<RevisionDeCalendly> {
  const { fecha } = resolverHoraElegida(horaElegida);
  const invitado = await invitadoDelDeal(db, dealId);
  const evento = await eventoParaAgendar(db, dealId);
  const hora = 60 * 60 * 1000;
  const libres = await horasDisponibles(evento.token, evento.eventTypeUri, new Date(fecha.getTime() - hora), new Date(fecha.getTime() + hora));
  const cuando = fechaHoraEnBogota(fecha);
  if (!libres.some((libre) => libre.getTime() === fecha.getTime())) {
    const cercanas = libres.slice(0, 5).map((libre) => fechaHoraEnBogota(libre));
    throw new ErrorDeApp(
      `Esa hora (${cuando}, hora de Bogotá) no está libre en Calendly.${cercanas.length ? ` Libres cerca: ${cercanas.join("; ")}.` : ""} Mira las horas libres del deal con horas_disponibles.`,
      409,
    );
  }
  return {
    etiqueta: evento.etiqueta,
    invitado: invitado.correo,
    cuando,
    aviso: `Reservará en Calendly una cita para ${invitado.correo} el ${cuando} (hora de Bogotá), en: ${evento.etiqueta}. Calendly le envía la invitación al lead. No se deshace con deshacer_evento.`,
  };
}
