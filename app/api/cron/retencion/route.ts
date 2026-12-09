import { rutaDeCron } from "@/lib/auth/cron";
import { db } from "@/lib/db";
import { aplicarRetencion } from "@/lib/retencion/retencion";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Retencion diaria (ADR 0127, ticket 402): sobres crudos con sus entregas, notificaciones de Calendly, vistas previas
 * del MCP vencidas y refresh OAuth rotados ya vencidos (ticket 531). Detalle y plazos en `lib/retencion/retencion.ts`.
 */
export const GET = rutaDeCron(() => aplicarRetencion(db));
