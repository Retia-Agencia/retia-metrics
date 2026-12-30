-- 588: cuántas veces se pagó por la ficha de un video y quién la está trayendo. Solo agrega una tabla.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "compras_de_ficha" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"red" text NOT NULL,
	"external_id" text NOT NULL,
	"reclamada_en" timestamp with time zone,
	"intentos" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "compras_de_ficha_video_idx" ON "compras_de_ficha" USING btree ("red","external_id");--> statement-breakpoint
ALTER TABLE "compras_de_ficha" ENABLE ROW LEVEL SECURITY;
