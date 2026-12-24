-- Lo que Meta contesta de cada mensaje de un push (ticket 570, parte 2). Las tablas no tienen filas: no cambia ningún dato.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TYPE "public"."estado_de_push_plantilla" AS ENUM('por_enviar', 'en_revision', 'aprobada', 'rechazada', 'pausada', 'bloqueada');--> statement-breakpoint
ALTER TABLE "push_plantillas" ADD COLUMN "plantilla_meta_id" text;--> statement-breakpoint
ALTER TABLE "push_plantillas" ADD COLUMN "estado" "estado_de_push_plantilla" DEFAULT 'por_enviar' NOT NULL;--> statement-breakpoint
ALTER TABLE "push_plantillas" ADD COLUMN "motivo" text;--> statement-breakpoint
ALTER TABLE "push_plantillas" ADD COLUMN "categoria" text;--> statement-breakpoint
ALTER TABLE "push_plantillas" ADD COLUMN "consultada_en" timestamp with time zone;