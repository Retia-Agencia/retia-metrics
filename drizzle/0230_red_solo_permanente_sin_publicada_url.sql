-- ADR 0166, paso 3. Se aplica cuando ya no quede vivo ningún deploy que nombre `publicada_url` (el PR 442 la sacó del código): el anterior la
-- nombra en cada lectura de `piezas`. Sin CASCADE: si algo depende todavía de la columna, falla.
SET lock_timeout = '5s';--> statement-breakpoint
-- También las anuladas. Sus redes ya son filas en `pieza_redes` desde la 0221.
UPDATE "piezas" SET "red" = NULL WHERE NOT "permanente" AND "red" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_red_solo_permanente" CHECK ("piezas"."permanente" OR "piezas"."red" IS NULL);--> statement-breakpoint
ALTER TABLE "piezas" DROP CONSTRAINT "piezas_publicada_url_con_fecha";--> statement-breakpoint
ALTER TABLE "piezas" DROP COLUMN "publicada_url";
