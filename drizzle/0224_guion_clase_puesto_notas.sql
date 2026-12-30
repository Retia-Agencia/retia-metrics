-- 588 F: qué es cada guion, su lugar en la grabación y lo que el equipo anotó de ella. No borra ni reescribe nada: ningún guion
-- recibe puesto ni notas aquí, así que el código que ya está en producción sigue moviéndolos sin chocar con los CHECK.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TYPE "public"."clase_de_guion" AS ENUM('guion', 'pregunta', 'anuncio');--> statement-breakpoint
ALTER TABLE "guiones" ADD COLUMN "clase" "clase_de_guion" DEFAULT 'guion' NOT NULL;--> statement-breakpoint
ALTER TABLE "guiones" ADD COLUMN "puesto" integer;--> statement-breakpoint
ALTER TABLE "guiones" ADD COLUMN "notas_del_crudo" text;--> statement-breakpoint
ALTER TABLE "guiones" ADD CONSTRAINT "guiones_grabacion_puesto_uq" UNIQUE("grabacion_id","puesto");--> statement-breakpoint
ALTER TABLE "guiones" ADD CONSTRAINT "guiones_puesto_con_grabacion" CHECK ("guiones"."puesto" IS NULL OR ("guiones"."grabacion_id" IS NOT NULL AND "guiones"."puesto" > 0));--> statement-breakpoint
ALTER TABLE "guiones" ADD CONSTRAINT "guiones_notas_con_grabacion" CHECK ("guiones"."notas_del_crudo" IS NULL OR ("guiones"."grabacion_id" IS NOT NULL AND length(trim("guiones"."notas_del_crudo")) > 0));
