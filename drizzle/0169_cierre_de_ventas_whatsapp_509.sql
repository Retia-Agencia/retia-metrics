SET lock_timeout = '5s';--> statement-breakpoint
-- Ticket 509: el grupo de ventas de cada programa para el cierre de la mañana, una fila por programa (molde del catálogo).
-- El CHECK del destino es el de reportes_whatsapp.destino, sin el nulo: este envío no tiene grupo por defecto.
CREATE TABLE "cierres_de_ventas_whatsapp" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid NOT NULL,
	"activo" boolean DEFAULT false NOT NULL,
	"destino" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cierres_de_ventas_whatsapp_destino_chk" CHECK ("cierres_de_ventas_whatsapp"."destino" ~ '^[0-9-]+@g[.]us$')
);--> statement-breakpoint
ALTER TABLE "cierres_de_ventas_whatsapp" ADD CONSTRAINT "cierres_de_ventas_whatsapp_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cierres_de_ventas_whatsapp_programa_idx" ON "cierres_de_ventas_whatsapp" USING btree ("program_id");--> statement-breakpoint
-- ADR 0047: toda tabla de public nace con RLS (sin politicas: anon y authenticated no ven filas).
ALTER TABLE "cierres_de_ventas_whatsapp" ENABLE ROW LEVEL SECURITY;
