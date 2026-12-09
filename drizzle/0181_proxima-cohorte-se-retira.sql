SET lock_timeout = '5s';--> statement-breakpoint
-- 0181 (ticket 534, ADR 0153): Próxima cohorte se retira. Se aplica DESPUÉS de que el deploy sin ella esté vivo (drizzle pide
-- las columnas por nombre en cada `select()`) y de resolver el deal que esperaba (Cambiar SKU C3 → C4).
-- (a) Los dos CHECK nuevos son la guarda: si queda un deal con `pendiente = 'proxima_cohorte'` o una actividad que lo puso,
-- el ADD CONSTRAINT falla y la migración entera se cae sin borrar nada. El valor se queda en el tipo `pendiente_deal` solo
-- como historia (`deal_etapa_historial` lo conserva en 1 fila): quitarlo exige recrear el tipo y las vistas
-- `crm_definicion.deals` y `mcp_lectura.deals`.
-- (b) Después se borra el CHECK que ataba el texto de espera al pendiente, la FK de `cohorte_destino_id` y las dos columnas.
-- Generada con drizzle-kit generate, sin deriva; reordenada a mano.
ALTER TABLE "deals" ADD CONSTRAINT "deals_pendiente_vigente" CHECK ("deals"."pendiente" IS NULL OR "deals"."pendiente" <> 'proxima_cohorte');--> statement-breakpoint
ALTER TABLE "deal_actividades" ADD CONSTRAINT "deal_actividades_pendiente_vigente" CHECK ("deal_actividades"."pendiente_puesto" IS NULL OR "deal_actividades"."pendiente_puesto" <> 'proxima_cohorte');--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT "deals_esperando_corte_con_texto";--> statement-breakpoint
ALTER TABLE "deals" DROP CONSTRAINT "deals_cohorte_destino_id_cohorts_id_fk";--> statement-breakpoint
ALTER TABLE "deals" DROP COLUMN "cohorte_destino_id";--> statement-breakpoint
ALTER TABLE "deals" DROP COLUMN "cohorte_destino_texto";--> statement-breakpoint
