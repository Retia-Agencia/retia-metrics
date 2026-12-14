import { z } from "zod";

/**
 * Contrato de `POST /api/cierre-de-ventas` (ticket 509). Juanito lo consume a las 7:30 a. m. de Bogotá; cambiarlo
 * exige cambiar Juanito en el mismo movimiento.
 *
 * Pedido: `{ hoy?: "YYYY-MM-DD" }`. Sin `hoy`, el día actual de Bogotá. Se revisa del día hábil anterior a `hoy` hasta
 * ayer (el lunes: viernes, sábado y domingo); sábado y domingo no responden envíos (`diasDelCierre`).
 */
export const esquemaPedirCierreDeVentas = z.object({
  hoy: z.string().date().optional(),
}).strict();

/**
 * Un envío por programa activo con configuración activa, haya o no actividad. `dias` lista todos los días revisados; el
 * texto los nombra y muestra el día hábil siempre («Sin actividad» si no hubo nada) y el fin de semana solo con
 * actividad. Solo conteos y nombres de closer: ningún dato de leads.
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
