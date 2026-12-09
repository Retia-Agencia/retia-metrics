SET lock_timeout = '5s';--> statement-breakpoint
-- 0182 (ADR 0126, enmienda del 9-dic): salen las dos columnas de la confirmación del ROAS proyectado. Se aplica DESPUÉS de que el
-- deploy sin ellas esté vivo: el INSERT del cron nombra todas las columnas del esquema. Lo único que guardaban eran 4 filas de
-- LiderArte (20 a 23-nov) con real en 0 y sin valor proyectado. Generada con drizzle-kit generate, sin deriva.
ALTER TABLE "proyecciones_roas" DROP COLUMN "confirmada_en";--> statement-breakpoint
ALTER TABLE "proyecciones_roas" DROP COLUMN "roas_real";
