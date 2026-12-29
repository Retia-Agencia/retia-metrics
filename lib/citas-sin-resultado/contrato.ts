import { z } from "zod";
import { esquemaTelefonoWhatsapp } from "@/lib/avisos-cs/contrato";

/**
 * Contratos de los avisos de citas sin resultado (ticket 587). Juanito los pide con el secreto del semáforo y manda cada
 * `texto` sin reinterpretarlo; cambiarlos exige cambiar Juanito en el mismo movimiento. El CRM no guarda estado de envío.
 *
 * `POST /api/citas-sin-resultado`: pedido `{}`; un aviso por cita recién terminada y por teléfono de su closer. Juanito
 * deduplica por `llamadaId` y teléfono.
 *
 * `POST /api/citas-sin-resultado/resumen`: pedido `{}`; el mensaje del día para gerencia, o `texto: null` si no hay nada
 * que mandar (sin pendientes, sábado o domingo). Juanito deduplica por `dia`.
 */
export const esquemaPedirCitasSinResultado = z.object({}).strict();

export const esquemaRespuestaAvisosDeCitas = z.object({
  avisos: z.array(z.object({
    llamadaId: z.string().uuid(),
    telefono: esquemaTelefonoWhatsapp,
    texto: z.string().min(1),
  }).strict()),
}).strict();

export const esquemaRespuestaResumenDeCitas = z.object({
  dia: z.string().date(),
  texto: z.string().min(1).nullable(),
}).strict();

export type RespuestaAvisosDeCitas = z.infer<typeof esquemaRespuestaAvisosDeCitas>;
export type RespuestaResumenDeCitas = z.infer<typeof esquemaRespuestaResumenDeCitas>;
