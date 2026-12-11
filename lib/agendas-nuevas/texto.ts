import { fechaHoraEnBogota } from "@/lib/format";

/**
 * El aviso de una agenda nueva (ticket 553). Módulo PURO: recibe los datos ya leídos por `armar.ts` y solo los
 * escribe, en formato de WhatsApp (`*negrita*`). Juanito lo envía sin reinterpretar campos.
 */

export interface DatosDeAgendaNueva {
  programa: string;
  nombre: string | null;
  telefono: string | null;
  fechaAgenda: Date;
  closer: string | null;
  reagendo: boolean;
  /** Enlace al deal; `null` para una llamada suelta (sin deal). */
  enlace: string | null;
}

const SOLO_DIGITOS_DE_CELULAR = /^\d{11,15}$/;

/** Con `+` si son 11 a 15 dígitos (indicativo incluido) para que WhatsApp lo vuelva tocable; si no, como está guardado. */
export function telefonoParaWhatsapp(telefono: string | null): string {
  const limpio = telefono?.trim();
  if (!limpio) return "—";
  return SOLO_DIGITOS_DE_CELULAR.test(limpio) ? `+${limpio}` : limpio;
}

export function textoDeAgendaNueva(datos: DatosDeAgendaNueva): string {
  return [
    datos.reagendo ? `🔁 *Reagendó · ${datos.programa}*` : `🔥 *Agenda nueva · ${datos.programa}*`,
    datos.nombre?.trim() || "—",
    `📱 ${telefonoParaWhatsapp(datos.telefono)}`,
    `🗓️ Cita: ${fechaHoraEnBogota(datos.fechaAgenda)}`,
    `Closer: ${datos.closer ?? "Sin closer"}`,
    datos.reagendo ? "Acaba de reagendar: llama ya." : "Acaba de agendar: llama ya.",
    ...(datos.enlace ? [datos.enlace] : []),
  ].join("\n");
}
