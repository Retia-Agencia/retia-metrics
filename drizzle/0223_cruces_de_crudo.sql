-- Ticket 582: el trabajo de cruzar un crudo con sus guiones y lo que ya se pagó por oír. Solo agrega: no toca ninguna fila.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "cruces_de_crudo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"crudo_id" uuid NOT NULL,
	"url" text NOT NULL,
	"pedido_por" uuid NOT NULL,
	"pedido_en" timestamp with time zone DEFAULT now() NOT NULL,
	"estado" text DEFAULT 'en_cola' NOT NULL,
	"motivo" text,
	"reclamado_en" timestamp with time zone,
	"intentos" integer DEFAULT 0 NOT NULL,
	"archivos" jsonb,
	"propuesta" jsonb,
	"terminado_en" timestamp with time zone,
	CONSTRAINT "cruces_de_crudo_estado_chk" CHECK ("cruces_de_crudo"."estado" IN ('en_cola', 'oyendo', 'cruzando', 'listo', 'fallo')),
	CONSTRAINT "cruces_de_crudo_listo_con_propuesta" CHECK (("cruces_de_crudo"."estado" = 'listo') = ("cruces_de_crudo"."propuesta" IS NOT NULL)),
	CONSTRAINT "cruces_de_crudo_fallo_con_motivo" CHECK ("cruces_de_crudo"."estado" <> 'fallo' OR "cruces_de_crudo"."motivo" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "tramos_oidos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"huella" text NOT NULL,
	"desde_seg" integer NOT NULL,
	"palabras" jsonb NOT NULL,
	"huecos_por_oir" jsonb NOT NULL,
	"huecos" jsonb NOT NULL,
	"servicio" text NOT NULL,
	"costo_usd" numeric NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cruces_de_crudo" ADD CONSTRAINT "cruces_de_crudo_crudo_id_crudos_id_fk" FOREIGN KEY ("crudo_id") REFERENCES "public"."crudos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cruces_de_crudo" ADD CONSTRAINT "cruces_de_crudo_pedido_por_users_id_fk" FOREIGN KEY ("pedido_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cruces_de_crudo_crudo_idx" ON "cruces_de_crudo" USING btree ("crudo_id");--> statement-breakpoint
CREATE INDEX "cruces_de_crudo_cola_idx" ON "cruces_de_crudo" USING btree ("pedido_en") WHERE "cruces_de_crudo"."estado" IN ('en_cola', 'oyendo', 'cruzando');--> statement-breakpoint
CREATE UNIQUE INDEX "tramos_oidos_tramo_idx" ON "tramos_oidos" USING btree ("huella","desde_seg");--> statement-breakpoint
ALTER TABLE "cruces_de_crudo" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tramos_oidos" ENABLE ROW LEVEL SECURITY;
