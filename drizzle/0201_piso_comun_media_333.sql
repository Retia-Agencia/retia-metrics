-- Piso común de media (333, ADR 0164): guiones, clase de cada tipo y los hechos de la pieza. En producción no hay piezas vigentes.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TYPE "public"."clase_de_contenido" AS ENUM('se_edita', 'se_disena', 'la_sube_el_creador');--> statement-breakpoint
CREATE TYPE "public"."motivo_no_grabado" AS ENUM('falto_tiempo', 'no_gusto');--> statement-breakpoint
CREATE TYPE "public"."origen_de_guion" AS ENUM('cockpit', 'instagram', 'idea_del_creador');--> statement-breakpoint
CREATE TABLE "grabaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creador_id" uuid NOT NULL,
	"fecha" date NOT NULL,
	"creada_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grabaciones_id_creador_uq" UNIQUE("id","creador_id")
);
--> statement-breakpoint
CREATE TABLE "guiones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creador_id" uuid NOT NULL,
	"titulo" text NOT NULL,
	"texto" text NOT NULL,
	"origen" "origen_de_guion" NOT NULL,
	"video_red" text,
	"video_external_id" text,
	"video_url" text,
	"grabacion_id" uuid,
	"motivo_no_grabado" "motivo_no_grabado",
	"creado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guiones_id_creador_uq" UNIQUE("id","creador_id"),
	CONSTRAINT "guiones_con_texto" CHECK (length(trim("guiones"."titulo")) > 0 AND length(trim("guiones"."texto")) > 0),
	CONSTRAINT "guiones_video_completo" CHECK (("guiones"."video_red" IS NULL) = ("guiones"."video_external_id" IS NULL)),
	CONSTRAINT "guiones_motivo_con_grabacion" CHECK ("guiones"."motivo_no_grabado" IS NULL OR "guiones"."grabacion_id" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "piezas" DROP CONSTRAINT "piezas_fecha_o_permanente";--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "guion_id" uuid;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "crudo_url" text;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "crudo_desde_seg" integer;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "crudo_hasta_seg" integer;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "editor_id" uuid;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "enviada_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "enviada_por" uuid;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "editado_url" text;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "editada_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "editada_por" uuid;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "aprobada_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "aprobada_por" uuid;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "copy" text;--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "publicada_url" text;--> statement-breakpoint
ALTER TABLE "tipos_pieza" ADD COLUMN "parte_utm" text;--> statement-breakpoint
ALTER TABLE "tipos_pieza" ADD COLUMN "clase" "clase_de_contenido";--> statement-breakpoint
-- El tipo que ya existe («Reel») conserva el UTM que sale hoy de su nombre.
UPDATE "tipos_pieza" SET "clase" = 'se_edita', "parte_utm" = btrim(regexp_replace(lower("nombre"), '[^a-z0-9]+', '_', 'g'), '_');--> statement-breakpoint
ALTER TABLE "tipos_pieza" ALTER COLUMN "parte_utm" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tipos_pieza" ALTER COLUMN "clase" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "grabaciones" ADD CONSTRAINT "grabaciones_creador_id_creadores_id_fk" FOREIGN KEY ("creador_id") REFERENCES "public"."creadores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grabaciones" ADD CONSTRAINT "grabaciones_creada_por_users_id_fk" FOREIGN KEY ("creada_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guiones" ADD CONSTRAINT "guiones_creador_id_creadores_id_fk" FOREIGN KEY ("creador_id") REFERENCES "public"."creadores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guiones" ADD CONSTRAINT "guiones_creado_por_users_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guiones" ADD CONSTRAINT "guiones_grabacion_creador_fk" FOREIGN KEY ("grabacion_id","creador_id") REFERENCES "public"."grabaciones"("id","creador_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_editor_id_users_id_fk" FOREIGN KEY ("editor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_enviada_por_users_id_fk" FOREIGN KEY ("enviada_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_editada_por_users_id_fk" FOREIGN KEY ("editada_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_aprobada_por_users_id_fk" FOREIGN KEY ("aprobada_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_guion_creador_fk" FOREIGN KEY ("guion_id","creador_id") REFERENCES "public"."guiones"("id","creador_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tipos_pieza_parte_utm_idx" ON "tipos_pieza" USING btree ("parte_utm");--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_permanente_sin_fecha" CHECK (NOT "piezas"."permanente" OR "piezas"."fecha_publicacion" IS NULL);--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_crudo_tramo" CHECK (("piezas"."crudo_desde_seg" IS NULL OR ("piezas"."crudo_url" IS NOT NULL AND "piezas"."crudo_desde_seg" >= 0))
          AND ("piezas"."crudo_hasta_seg" IS NULL OR ("piezas"."crudo_desde_seg" IS NOT NULL AND "piezas"."crudo_hasta_seg" > "piezas"."crudo_desde_seg")));--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_enviada_completa" CHECK (("piezas"."enviada_en" IS NULL) = ("piezas"."enviada_por" IS NULL) AND ("piezas"."enviada_en" IS NULL OR "piezas"."editor_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_editada_completa" CHECK (("piezas"."editada_en" IS NULL OR "piezas"."editado_url" IS NOT NULL) AND ("piezas"."editada_por" IS NULL OR "piezas"."editada_en" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_aprobada_completa" CHECK (("piezas"."aprobada_en" IS NULL) = ("piezas"."aprobada_por" IS NULL));--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_publicada_url_con_fecha" CHECK ("piezas"."publicada_url" IS NULL OR "piezas"."publicada_en" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "tipos_pieza" ADD CONSTRAINT "tipos_pieza_parte_utm_forma" CHECK ("tipos_pieza"."parte_utm" ~ '^[a-z0-9]+(_[a-z0-9]+)*$');--> statement-breakpoint
-- Los cinco tipos con que arranca media. Son datos: se agregan, se renombran y se desactivan desde la app.
INSERT INTO "tipos_pieza" ("nombre", "parte_utm", "clase") VALUES
	('Reel orgánico', 'reel_organico', 'se_edita'),
	('Reel de venta', 'reel_venta', 'se_edita'),
	('Carrusel', 'carrusel', 'se_disena'),
	('Reel del creador', 'reel_propio', 'la_sube_el_creador'),
	('Carrusel del creador', 'carrusel_propio', 'la_sube_el_creador')
ON CONFLICT DO NOTHING;--> statement-breakpoint
ALTER TABLE "grabaciones" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "guiones" ENABLE ROW LEVEL SECURITY;
