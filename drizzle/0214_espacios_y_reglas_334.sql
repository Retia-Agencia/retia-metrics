-- La parrilla (334, ADR 0164): en qué espacio va una pieza, quién lleva cada creador y las reglas de la agenda. Las columnas nuevas nacen
-- vacías; la única fila que se escribe es la de las reglas, con los valores iniciales de la maqueta.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TYPE "public"."si_falta_tipo" AS ENUM('usar_otro', 'dejar_vacio');--> statement-breakpoint
CREATE TABLE "parrilla_reglas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dias_para_el_crudo" integer NOT NULL,
	"dias_para_publicar" integer NOT NULL,
	"si_falta_tipo" "si_falta_tipo" NOT NULL,
	CONSTRAINT "parrilla_reglas_dias_para_el_crudo" CHECK ("parrilla_reglas"."dias_para_el_crudo" BETWEEN 0 AND 30),
	CONSTRAINT "parrilla_reglas_dias_para_publicar" CHECK ("parrilla_reglas"."dias_para_publicar" BETWEEN 0 AND 30)
);
--> statement-breakpoint
ALTER TABLE "creadores" ADD COLUMN "encargado_id" uuid;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "espacio_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "parrilla_reglas_una_fila_idx" ON "parrilla_reglas" USING btree ((true));--> statement-breakpoint
ALTER TABLE "creadores" ADD CONSTRAINT "creadores_encargado_id_users_id_fk" FOREIGN KEY ("encargado_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_espacio_creador_fk" FOREIGN KEY ("espacio_id","creador_id") REFERENCES "public"."parrilla_espacios"("id","creador_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "piezas_espacio_fecha_idx" ON "piezas" USING btree ("espacio_id","fecha_publicacion") WHERE "piezas"."espacio_id" IS NOT NULL AND "piezas"."anulado_en" IS NULL;--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_espacio_con_fecha" CHECK ("piezas"."espacio_id" IS NULL OR "piezas"."fecha_publicacion" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "parrilla_reglas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
INSERT INTO "parrilla_reglas" ("dias_para_el_crudo", "dias_para_publicar", "si_falta_tipo") VALUES (1, 1, 'usar_otro');
