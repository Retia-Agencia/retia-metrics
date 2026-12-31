ALTER TYPE "public"."rol" ADD VALUE 'consulta';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "solo_lectura" boolean DEFAULT false NOT NULL;