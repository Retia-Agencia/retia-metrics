import { z } from "zod";
import { ErrorDeApp } from "@/lib/errors";
import { num } from "@/lib/format";
import { llamarAKapso } from "./cliente";

type Fetch = typeof globalThis.fetch;

const texto = z.string().nullish();

const esquemaDetalle = z.object({
  data: z.object({
    phone_number_id: z.string(),
    business_account_id: texto,
    business_portfolio_id: texto,
    display_phone_number: texto,
    verified_name: texto,
    quality_rating: texto,
    name_status: texto,
    whatsapp_business_manager_messaging_limit: z.union([z.string(), z.number()]).nullish(),
  }),
});

const esquemaSalud = z.object({
  status: z.string(),
  checks: z.object({
    phone_number_access: z.object({ passed: z.boolean().nullish() }).nullish(),
    phone_number_connection: z.object({ details: z.object({ status: texto }).nullish() }).nullish(),
    messaging_health: z.object({
      overall_status: texto,
      details: z.object({
        entities: z.array(z.object({
          additional_info: z.array(z.string()).nullish(),
          errors: z.array(z.object({
            error_code: z.union([z.string(), z.number()]).nullish(),
            error_description: texto,
          })).nullish(),
        })).nullish(),
      }).nullish(),
    }).nullish(),
  }).nullish(),
});

function rutaDelNumero(phoneNumberId: string): string {
  if (!/^\d+$/.test(phoneNumberId)) throw new ErrorDeApp("El ID del número lleva solo dígitos.", 422);
  return `/platform/v1/whatsapp/phone_numbers/${phoneNumberId}`;
}

const MENSAJES = {
  403: "Esa llave de Kapso no tiene permiso para ver el número.",
  404: "Ese número no existe en este Kapso.",
};

/** Comprueba que el número existe en ese Kapso y dice en qué cuenta de WhatsApp vive. */
export async function numeroEnKapso(
  llaveApi: string, phoneNumberId: string, f: Fetch,
): Promise<{ phoneNumberId: string; wabaId: string }> {
  const { data } = await llamarAKapso(llaveApi, rutaDelNumero(phoneNumberId), esquemaDetalle, f, { mensajes: MENSAJES });
  if (data.phone_number_id !== phoneNumberId) throw new ErrorDeApp("Kapso respondió por otro número.", 422);
  if (!data.business_account_id) {
    throw new ErrorDeApp("Ese número todavía no tiene una cuenta de WhatsApp Business en Kapso.", 422);
  }
  return { phoneNumberId, wabaId: data.business_account_id };
}

export type EstadoDelNumero = {
  numero: string | null;
  nombreVisible: string | null;
  /** El portafolio de Meta dueño del número. Kapso da el id, no el nombre del negocio. */
  metaId: string | null;
  situacion: "conectado" | "con_limites" | "bloqueado" | "desconectado" | "sin_confirmar";
  calidad: string;
  limite: string;
  problemas: string[];
};

const CALIDAD: Record<string, string> = { GREEN: "Alta", YELLOW: "Media", RED: "Baja" };
const SIN_DATO = "Meta todavía no la informa";

function limiteEnPalabras(limite: string | number | null | undefined): string {
  const valor = String(limite ?? "");
  if (/UNLIMITED/i.test(valor)) return "Sin tope";
  const [, cifra, miles] = /^(?:TIER_)?(\d+)(K?)$/i.exec(valor) ?? [];
  if (!cifra) return "Meta todavía no lo informa";
  return `${num(Number(cifra) * (miles ? 1000 : 1))} personas cada 24 horas, entre todos los números de ese Meta`;
}

/** Lo que se le dice a gerencia del número. Meta y Kapso explican en inglés y a veces con el error crudo: aquí se traduce. */
export async function estadoDelNumero(
  credenciales: { llaveApi: string; phoneNumberId: string }, f: Fetch,
): Promise<EstadoDelNumero> {
  const ruta = rutaDelNumero(credenciales.phoneNumberId);
  const [{ data: detalle }, salud] = await Promise.all([
    llamarAKapso(credenciales.llaveApi, ruta, esquemaDetalle, f, { mensajes: MENSAJES }),
    llamarAKapso(credenciales.llaveApi, `${ruta}/health`, esquemaSalud, f, { mensajes: MENSAJES }),
  ]);
  // Kapso contesta 200 también cuando la revisión misma falló.
  if (salud.status === "error" || !salud.checks) {
    throw new ErrorDeApp("Kapso no pudo revisar el número. Inténtalo en unos minutos.", 422);
  }

  const { phone_number_access: acceso, phone_number_connection: conexion, messaging_health: mensajeria } = salud.checks;
  const entidades = mensajeria?.details?.entities ?? [];
  const errores = entidades.flatMap((entidad) => entidad.errors ?? []);
  const avisos = [...errores.map((e) => e.error_description ?? ""), ...entidades.flatMap((e) => e.additional_info ?? [])].join("\n");
  const envio = mensajeria?.overall_status;

  const problemas: string[] = [];
  if (acceso?.passed === false) problemas.push("Kapso perdió el acceso a este número en Meta. Vuelve a conectarlo desde Kapso.");
  if (errores.some((e) => String(e.error_code) === "141006") || /payment/i.test(avisos)) {
    problemas.push("Hay un problema con el pago de la cuenta de WhatsApp. Revisa el método de pago en Meta o los créditos en Kapso.");
  }
  if (detalle.name_status === "DECLINED") {
    problemas.push("Meta rechazó el nombre que ve la persona. Cámbialo en Meta.");
  } else if (["PENDING_REVIEW", "EXPIRED"].includes(detalle.name_status ?? "") || /display name/i.test(avisos)) {
    problemas.push("Meta no ha aprobado el nombre que ve la persona. Mientras tanto, el límite de envío no sube.");
  }
  if (problemas.length === 0 && envio === "BLOCKED") problemas.push("Meta bloqueó los envíos de este número. El motivo está en Kapso.");
  if (problemas.length === 0 && envio === "LIMITED") problemas.push("Meta limitó los envíos de este número. El motivo está en Kapso.");

  const situacion = conexion?.details?.status === "DISCONNECTED" || acceso?.passed === false ? "desconectado"
    : envio === "BLOCKED" ? "bloqueado"
      : conexion?.details?.status !== "CONNECTED" || !envio ? "sin_confirmar"
        : envio === "AVAILABLE" ? "conectado" : "con_limites";

  return {
    numero: detalle.display_phone_number ?? null,
    nombreVisible: detalle.verified_name ?? null,
    metaId: detalle.business_portfolio_id ?? null,
    situacion,
    calidad: CALIDAD[detalle.quality_rating ?? ""] ?? SIN_DATO,
    limite: limiteEnPalabras(detalle.whatsapp_business_manager_messaging_limit),
    problemas,
  };
}
