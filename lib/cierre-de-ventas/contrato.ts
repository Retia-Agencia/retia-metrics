import { z } from "zod";

/**
 * Contrato de `POST /api/cierre-de-ventas` (ticket 509). Juanito lo consume a las 7:30 a. m. de Bogotá; cambiarlo
 * exige cambiar Juanito en el mismo movimiento.
 *
 * Pedido: `{ hoy?: "YYYY-MM-DD" }`. Sin `hoy`, el día actual de Bogotá. Se reporta el día anterior a `hoy`; si `hoy`
 * es lunes, sábado y domingo, en ese orden.
 */
export const esquemaPedirCierreDeVentas = z.object({
  hoy: z.string().date().optional(),
}).strict();

/**
 * Un envío por programa activo con configuración activa y al menos un día con actividad. `dias` lista solo los días
 * que trae el texto. Solo conteos y nombres de closer: ningún dato de leads.
 */
export const esquemaEnvioCierreDeVentas = z.object({
  programa: z.string().min(1),
  slug: z.string().min(1),
  destino: z.string().regex(/^[0-9-]+@g\.us$/),
  dias: z.array(z.string().date()).min(1),
  texto: z.string().min(1),
}).strict();

export const esquemaRespuestaCierreDeVentas = z.object({
  envios: z.array(esquemaEnvioCierreDeVentas),
}).strict();

export type PedidoCierreDeVentas = z.infer<typeof esquemaPedirCierreDeVentas>;
export type EnvioCierreDeVentas = z.infer<typeof esquemaEnvioCierreDeVentas>;
export type RespuestaCierreDeVentas = z.infer<typeof esquemaRespuestaCierreDeVentas>;
