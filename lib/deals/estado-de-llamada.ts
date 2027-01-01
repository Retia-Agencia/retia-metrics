import type { calls } from "@/lib/db/schema";
import { esDeFluxi } from "@/lib/fluxi/cita";
import { fechaHoraEnBogota } from "@/lib/format";

type Resultado = (typeof calls.$inferSelect)["resultado"];
type Confirmacion = NonNullable<(typeof calls.$inferSelect)["confirmacion"]>;

export const ETIQUETA_DE_RESULTADO: Record<Resultado, string> = {
  agendada: "Agendada",
  show: "Realizada",
  no_show: "No asistió",
  cancelada: "Cancelada",
  reagendada: "Reagendada",
  compromiso_pago: "Compromiso de pago",
  cerrada: "Cerrada",
  perdida: "Perdida",
};

export const ETIQUETA_DE_CONFIRMACION: Record<Confirmacion, string> = {
  confirmada: "Confirmó",
  no_confirmada: "No confirmó",
  cancelada_segun_closer: "Cancelada según el closer",
};

export const TONO_DE_RESULTADO: Record<
  Resultado,
  "neutro" | "info" | "alerta" | "exito" | "peligro"
> = {
  agendada: "info",
  show: "exito",
  no_show: "peligro",
  cancelada: "alerta",
  reagendada: "alerta",
  compromiso_pago: "alerta",
  cerrada: "exito",
  perdida: "peligro",
};

export function etiquetaDeOrigen(origen: string): string {
  if (origen === "calendly") return "Calendly";
  if (esDeFluxi(origen)) return "WhatsApp (Fluxi)";
  if (origen === "crm") return "Manual";
  if (origen === "sheets") return "Hoja";
  return origen;
}

/** La agenda de la que salió la cita, como se nombra en una nota o en el Inbox. */
export const agendaDeOrigen = (origen: string | null | undefined) => (esDeFluxi(origen) ? "Fluxi" : "Calendly");

/** La persona no recibió invitación de ninguna agenda: le avisa el closer. */
export function esCitaManual(origen: string): boolean {
  return origen !== "calendly" && !esDeFluxi(origen);
}

export function etiquetaDelEnlace(url: string | null): string {
  if (!url) return "Link de la reunión";

  try {
    const hostname = new URL(url).hostname;
    const esDominio = (dominio: string) => hostname === dominio || hostname.endsWith(`.${dominio}`);
    if (esDominio("calendly.com")) return "Link de Calendly";
    if (esDominio("fluxi.co")) return "Abrir en Fluxi";
    if (esDominio("meet.google.com")) return "Link de Meet";
    if (esDominio("zoom.us")) return "Link de Zoom";
  } catch {
    return "Link de la reunión";
  }

  return "Link de la reunión";
}

const CAMPO_CANONICO: Record<string, string> = {
  program_id: "programId",
  cohort_id: "cohortId",
  huella_fila: "huellaFila",
  fecha_agenda: "fechaAgenda",
  fecha_llamada: "fechaLlamada",
  confirmacion_en: "confirmacionEn",
  fecha_seguimiento: "fechaSeguimiento",
  closer_user_id: "closerUserId",
  closer_id: "closerId",
  deal_id: "dealId",
  link_calendly: "linkCalendly",
  link_grain: "linkGrain",
  email_lead: "emailLead",
  calendly_host_email: "calendlyHostEmail",
  motivo_id: "motivoId",
  motivo_perdida: "motivoPerdida",
  anulado_en: "anuladoEn",
  anulado_por: "anuladoPor",
  motivo_anulacion: "motivoAnulacion",
};

const ETIQUETA_DE_CAMPO: Record<string, string> = {
  resultado: "Estado",
  confirmacion: "Confirmación",
  fechaAgenda: "Cita",
  fechaLlamada: "Ocurrió",
  fechaSeguimiento: "Seguimiento",
  closerUserId: "Closer",
  closerId: "Closer (hoja)",
  dealId: "Deal",
  linkCalendly: "Link de la reunión",
  linkGrain: "Grain",
  notas: "Notas",
  emailLead: "Correo",
  calendlyHostEmail: "Host de la cita",
  origen: "Origen",
  motivoId: "Motivo",
  motivoPerdida: "Motivo",
  anuladoEn: "Anulada",
  anuladoPor: "Anulada por",
  motivoAnulacion: "Motivo de anulación",
};

const CAMPOS_OCULTOS = new Set(["programId", "cohortId", "huellaFila", "raw", "confirmacionEn"]);
const CAMPOS_FECHA = new Set(["fechaAgenda", "fechaLlamada", "fechaSeguimiento", "confirmacionEn", "anuladoEn"]);
const CAMPOS_CON_NOMBRE = new Set(["closerUserId", "anuladoPor", "motivoId"]);

export function cambioLegible(
  cambio: { campo: string; valorAnterior: string | null; valorNuevo: string | null },
  nombres: Record<string, string>,
): { etiqueta: string; anterior: string | null; nuevo: string | null } | null {
  const campo = CAMPO_CANONICO[cambio.campo] ?? cambio.campo;
  if (CAMPOS_OCULTOS.has(campo)) return null;

  const valorLegible = (valor: string | null): string | null => {
    if (valor == null) return null;
    if (campo === "resultado") return ETIQUETA_DE_RESULTADO[valor as Resultado] ?? valor;
    if (campo === "confirmacion") return ETIQUETA_DE_CONFIRMACION[valor as Confirmacion] ?? valor;
    if (campo === "origen") return etiquetaDeOrigen(valor);
    if (CAMPOS_FECHA.has(campo)) {
      const fecha = new Date(valor);
      return Number.isNaN(fecha.getTime()) ? valor : fechaHoraEnBogota(fecha);
    }
    if (CAMPOS_CON_NOMBRE.has(campo)) return nombres[valor] ?? "—";
    if (campo === "dealId") return "Asignada a un deal";
    return valor;
  };

  return {
    etiqueta: ETIQUETA_DE_CAMPO[campo] ?? cambio.campo,
    anterior: valorLegible(cambio.valorAnterior),
    nuevo: valorLegible(cambio.valorNuevo),
  };
}

export function citaActiva<
  T extends { id: string; resultado: Resultado; anuladoEn: Date | null; fechaAgenda: Date | null },
>(llamadas: T[]): string | null {
  const activa = llamadas
    .filter((llamada) => llamada.anuladoEn == null && llamada.resultado === "agendada")
    .sort((a, b) => (b.fechaAgenda?.getTime() ?? Number.NEGATIVE_INFINITY) - (a.fechaAgenda?.getTime() ?? Number.NEGATIVE_INFINITY))[0];
  return activa?.id ?? null;
}

/** Una llamada solo puede contarse como ocurrida cuando llegó su instante de agenda. */
export function llamadaYaPudoOcurrir(fechaAgenda: Date | null, ahora: Date): boolean {
  return fechaAgenda != null && fechaAgenda <= ahora;
}

/** Por qué la llamada todavía no se puede dar por atendida, o `null` si ya se puede. Un solo texto
 * para el servidor y la pantalla. */
export function porQueAunNoOcurrio(fechaAgenda: Date | null, ahora: Date): string | null {
  if (llamadaYaPudoOcurrir(fechaAgenda, ahora)) return null;
  return fechaAgenda == null
    ? "La llamada no tiene fecha de agenda: todavía no se puede marcar como atendida."
    : `La llamada es el ${fechaHoraEnBogota(fechaAgenda)}: todavía no se puede marcar como atendida.`;
}
