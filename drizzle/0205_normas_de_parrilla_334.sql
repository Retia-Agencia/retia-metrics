-- Espacios y normas de la parrilla (334, ADR 0164 punto 5). Cinco tablas nuevas y vacías: no cambia ninguna existente ni mueve datos.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "parrilla_cambios_de_un_dia" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creador_id" uuid NOT NULL,
	"espacio_id" uuid NOT NULL,
	"fecha" date NOT NULL,
	"nombre" text NOT NULL,
	"hora" text NOT NULL,
	"tipo_id" uuid,
	"creado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "parrilla_cambios_de_un_dia_uq" UNIQUE("espacio_id","fecha"),
	CONSTRAINT "parrilla_cambios_de_un_dia_nombre" CHECK (length(trim("parrilla_cambios_de_un_dia"."nombre")) > 0),
	CONSTRAINT "parrilla_cambios_de_un_dia_hora" CHECK ("parrilla_cambios_de_un_dia"."hora" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
--> statement-breakpoint
CREATE TABLE "parrilla_espacios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creador_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "parrilla_espacios_id_creador_uq" UNIQUE("id","creador_id")
);
--> statement-breakpoint
CREATE TABLE "parrilla_norma_espacios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creador_id" uuid NOT NULL,
	"norma_id" uuid NOT NULL,
	"espacio_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"hora" text NOT NULL,
	CONSTRAINT "parrilla_norma_espacios_uq" UNIQUE("norma_id","espacio_id","creador_id"),
	CONSTRAINT "parrilla_norma_espacios_nombre" CHECK (length(trim("parrilla_norma_espacios"."nombre")) > 0),
	CONSTRAINT "parrilla_norma_espacios_hora" CHECK ("parrilla_norma_espacios"."hora" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
--> statement-breakpoint
CREATE TABLE "parrilla_norma_tipos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creador_id" uuid NOT NULL,
	"norma_id" uuid NOT NULL,
	"espacio_id" uuid NOT NULL,
	"dia_semana" integer NOT NULL,
	"tipo_id" uuid NOT NULL,
	CONSTRAINT "parrilla_norma_tipos_dia_uq" UNIQUE("norma_id","espacio_id","dia_semana"),
	CONSTRAINT "parrilla_norma_tipos_dia_semana" CHECK ("parrilla_norma_tipos"."dia_semana" BETWEEN 0 AND 6)
);
--> statement-breakpoint
CREATE TABLE "parrilla_normas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"creador_id" uuid NOT NULL,
	"desde" date NOT NULL,
	"hasta" date,
	"creada_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "parrilla_normas_id_creador_uq" UNIQUE("id","creador_id"),
	CONSTRAINT "parrilla_normas_periodo_uq" UNIQUE NULLS NOT DISTINCT("creador_id","desde","hasta"),
	CONSTRAINT "parrilla_normas_fechas" CHECK ("parrilla_normas"."hasta" IS NULL OR "parrilla_normas"."hasta" >= "parrilla_normas"."desde")
);
--> statement-breakpoint
ALTER TABLE "parrilla_cambios_de_un_dia" ADD CONSTRAINT "parrilla_cambios_de_un_dia_creador_id_creadores_id_fk" FOREIGN KEY ("creador_id") REFERENCES "public"."creadores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parrilla_cambios_de_un_dia" ADD CONSTRAINT "parrilla_cambios_de_un_dia_tipo_id_tipos_pieza_id_fk" FOREIGN KEY ("tipo_id") REFERENCES "public"."tipos_pieza"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parrilla_cambios_de_un_dia" ADD CONSTRAINT "parrilla_cambios_de_un_dia_creado_por_users_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parrilla_cambios_de_un_dia" ADD CONSTRAINT "parrilla_cambios_de_un_dia_espacio_fk" FOREIGN KEY ("espacio_id","creador_id") REFERENCES "public"."parrilla_espacios"("id","creador_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parrilla_espacios" ADD CONSTRAINT "parrilla_espacios_creador_id_creadores_id_fk" FOREIGN KEY ("creador_id") REFERENCES "public"."creadores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parrilla_norma_espacios" ADD CONSTRAINT "parrilla_norma_espacios_creador_id_creadores_id_fk" FOREIGN KEY ("creador_id") REFERENCES "public"."creadores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parrilla_norma_espacios" ADD CONSTRAINT "parrilla_norma_espacios_norma_fk" FOREIGN KEY ("norma_id","creador_id") REFERENCES "public"."parrilla_normas"("id","creador_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parrilla_norma_espacios" ADD CONSTRAINT "parrilla_norma_espacios_espacio_fk" FOREIGN KEY ("espacio_id","creador_id") REFERENCES "public"."parrilla_espacios"("id","creador_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parrilla_norma_tipos" ADD CONSTRAINT "parrilla_norma_tipos_creador_id_creadores_id_fk" FOREIGN KEY ("creador_id") REFERENCES "public"."creadores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parrilla_norma_tipos" ADD CONSTRAINT "parrilla_norma_tipos_tipo_id_tipos_pieza_id_fk" FOREIGN KEY ("tipo_id") REFERENCES "public"."tipos_pieza"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parrilla_norma_tipos" ADD CONSTRAINT "parrilla_norma_tipos_espacio_fk" FOREIGN KEY ("norma_id","espacio_id","creador_id") REFERENCES "public"."parrilla_norma_espacios"("norma_id","espacio_id","creador_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parrilla_normas" ADD CONSTRAINT "parrilla_normas_creador_id_creadores_id_fk" FOREIGN KEY ("creador_id") REFERENCES "public"."creadores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "parrilla_normas" ADD CONSTRAINT "parrilla_normas_creada_por_users_id_fk" FOREIGN KEY ("creada_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "parrilla_cambios_de_un_dia_creador_fecha_idx" ON "parrilla_cambios_de_un_dia" USING btree ("creador_id","fecha");--> statement-breakpoint
ALTER TABLE "parrilla_espacios" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "parrilla_normas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "parrilla_norma_espacios" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "parrilla_norma_tipos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "parrilla_cambios_de_un_dia" ENABLE ROW LEVEL SECURITY;
