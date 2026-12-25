-- Grabaciones (579, ADR 0164): los crudos de cada grabación, quién la graba y cómo se anula. Ninguna fila cambia.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "crudos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grabacion_id" uuid NOT NULL,
	"url" text NOT NULL,
	"subido_por" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "crudos_grabacion_url_uq" UNIQUE("grabacion_id","url")
);
--> statement-breakpoint
ALTER TABLE "grabaciones" ADD COLUMN "audiovisual_id" uuid;--> statement-breakpoint
ALTER TABLE "grabaciones" ADD COLUMN "anulado_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "grabaciones" ADD COLUMN "anulado_por" uuid;--> statement-breakpoint
ALTER TABLE "grabaciones" ADD COLUMN "motivo_anulacion" text;--> statement-breakpoint
ALTER TABLE "crudos" ADD CONSTRAINT "crudos_grabacion_id_grabaciones_id_fk" FOREIGN KEY ("grabacion_id") REFERENCES "public"."grabaciones"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crudos" ADD CONSTRAINT "crudos_subido_por_users_id_fk" FOREIGN KEY ("subido_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grabaciones" ADD CONSTRAINT "grabaciones_audiovisual_id_users_id_fk" FOREIGN KEY ("audiovisual_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grabaciones" ADD CONSTRAINT "grabaciones_anulado_por_users_id_fk" FOREIGN KEY ("anulado_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "crudos" ENABLE ROW LEVEL SECURITY;
