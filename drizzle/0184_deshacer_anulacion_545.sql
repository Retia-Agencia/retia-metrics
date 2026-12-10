SET lock_timeout = '5s';--> statement-breakpoint
-- 0184 (ADR 0117 punto 5b): las filas que escribe una misma anulación comparten id, para poder deshacerla entera. Se aplica ANTES del
-- deploy que la usa: es nullable y sin valor por defecto, así que no reescribe la tabla y la versión viva no la nota. Las filas
-- viejas quedan en nulo. Generada con drizzle-kit generate, sin deriva.
ALTER TABLE "change_log" ADD COLUMN "operacion_id" uuid;
