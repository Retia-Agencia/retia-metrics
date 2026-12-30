-- 582: en qué video del crudo quedó cada pieza. Las columnas nacen vacías. El CHECK de los cruces solo se afloja: repetir una búsqueda
-- conserva la propuesta anterior, y lo que ya está guardado lo cumple.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "cruces_de_crudo" DROP CONSTRAINT "cruces_de_crudo_listo_con_propuesta";--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "crudo_video_id" text;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "crudo_video_nombre" text;--> statement-breakpoint
ALTER TABLE "cruces_de_crudo" ADD CONSTRAINT "cruces_de_crudo_listo_con_propuesta" CHECK ("cruces_de_crudo"."estado" <> 'listo' OR "cruces_de_crudo"."propuesta" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_crudo_video" CHECK (("piezas"."crudo_video_id" IS NULL) = ("piezas"."crudo_video_nombre" IS NULL) AND ("piezas"."crudo_video_id" IS NULL OR "piezas"."crudo_url" IS NOT NULL));