-- Pushes al lead (570): el número de WhatsApp de cada programa, sus avisos y las versiones de cada mensaje. Ninguna fila cambia.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TYPE "public"."confirmacion_de_push" AS ENUM('confirmada', 'sin_confirmar');--> statement-breakpoint
CREATE TYPE "public"."momento_de_push" AS ENUM('al_agendar', 'al_reagendar', 'antes', 'despues');--> statement-breakpoint
ALTER TYPE "public"."tipo_integracion" ADD VALUE 'kapso';--> statement-breakpoint
CREATE TABLE "push_plantillas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid NOT NULL,
	"push_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"cuerpo" text NOT NULL,
	"archivo_id" uuid,
	"botones" jsonb NOT NULL,
	"waba_id" text NOT NULL,
	"nombre_meta" text NOT NULL,
	"vigente" boolean DEFAULT false NOT NULL,
	"aprobada_en" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_plantillas_version_uq" UNIQUE("push_id","version"),
	CONSTRAINT "push_plantillas_nombre_meta_uq" UNIQUE("waba_id","nombre_meta"),
	CONSTRAINT "push_plantillas_vigente_aprobada" CHECK (NOT "push_plantillas"."vigente" OR "push_plantillas"."aprobada_en" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "pushes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"activo" boolean DEFAULT false NOT NULL,
	"momento" "momento_de_push" NOT NULL,
	"minutos" integer,
	"dias" integer,
	"hora" text,
	"dias_semana_cita" integer[],
	"confirmacion" "confirmacion_de_push",
	"resultados" "resultado_llamada"[],
	"freno_horas" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pushes_id_programa_uq" UNIQUE("id","program_id"),
	CONSTRAINT "pushes_momento" CHECK (CASE WHEN "pushes"."momento" IN ('al_agendar', 'al_reagendar')
        THEN "pushes"."minutos" IS NULL AND "pushes"."dias" IS NULL AND "pushes"."hora" IS NULL
        ELSE ("pushes"."minutos" IS NOT NULL AND "pushes"."dias" IS NULL AND "pushes"."hora" IS NULL)
          OR ("pushes"."minutos" IS NULL AND "pushes"."dias" IS NOT NULL AND "pushes"."hora" IS NOT NULL) END),
	CONSTRAINT "pushes_tiempos" CHECK ("pushes"."minutos" > 0 AND "pushes"."dias" >= 0 AND "pushes"."freno_horas" > 0),
	CONSTRAINT "pushes_hora" CHECK ("pushes"."hora" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "pushes_dias_semana" CHECK ("pushes"."dias_semana_cita" <@ ARRAY[0,1,2,3,4,5,6] AND cardinality("pushes"."dias_semana_cita") > 0),
	CONSTRAINT "pushes_resultados" CHECK ("pushes"."resultados" IS NULL OR ("pushes"."momento" = 'despues' AND cardinality("pushes"."resultados") > 0))
);
--> statement-breakpoint
ALTER TABLE "pushes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "push_plantillas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "push_plantillas" ADD CONSTRAINT "push_plantillas_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_plantillas" ADD CONSTRAINT "push_plantillas_push_programa_fk" FOREIGN KEY ("push_id","program_id") REFERENCES "public"."pushes"("id","program_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_plantillas" ADD CONSTRAINT "push_plantillas_archivo_programa_fk" FOREIGN KEY ("archivo_id","program_id") REFERENCES "public"."archivos"("id","program_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pushes" ADD CONSTRAINT "pushes_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "push_plantillas_vigente_idx" ON "push_plantillas" USING btree ("push_id") WHERE "push_plantillas"."vigente";--> statement-breakpoint
CREATE INDEX "pushes_programa_idx" ON "pushes" USING btree ("program_id");--> statement-breakpoint
CREATE UNIQUE INDEX "integraciones_numero_idx" ON "integraciones" USING btree (("config"->>'phoneNumberId'));