import { z } from "zod";

/**
 * Contrato de `POST /api/agendas-nuevas` (ticket 553). Juanito lo consulta cada minuto con el secreto del semáforo y
 * manda cada `texto` a un solo destino que vive en su `.env`; cambiarlo exige cambiar Juanito en el mismo movimiento.
 *
 * Pedido: `{}` (todas) o `{ closerId }` (solo las llamadas de ese closer: la suya o, si no tiene, la del dueño del deal).
 * Respuesta: las agendas de Calendly y de Fluxi de los últimos 30 minutos, la más vieja primero. El CRM no guarda
 * estado de envío: Juanito deduplica por `llamadaId`.
 */
export const esquemaPedirAgendasNuevas = z.object({ closerId: z.string().uuid().optional() }).strict();

/** El texto ya armado lleva el nombre y el celular de la persona: es el único lugar donde viajan. */
export const esquemaAvisoDeAgendaNueva = z.object({
  llamadaId: z.string().uuid(),
  texto: z.string().min(1),
}).strict();

export const esquemaRespuestaAgendasNuevas = z.object({
  avisos: z.array(esquemaAvisoDeAgendaNueva),
}).strict();

export type AvisoDeAgendaNueva = z.infer<typeof esquemaAvisoDeAgendaNueva>;
export type RespuestaAgendasNuevas = z.infer<typeof esquemaRespuestaAgendasNuevas>;
