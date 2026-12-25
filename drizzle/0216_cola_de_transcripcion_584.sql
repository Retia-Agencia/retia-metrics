-- La cola de transcribir links (584): quién pegó la tanda, y en cada video cuándo se tomó, cuántas veces, su número de trabajo y si
-- al guion le falta la traducción. Los valores por defecto dicen «nada pendiente», así que las filas que ya existan quedan igual.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "tandas" ADD COLUMN "creada_por" uuid;--> statement-breakpoint
ALTER TABLE "transcripciones" ADD COLUMN "sin_traducir" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "transcripciones" ADD COLUMN "reclamada_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "transcripciones" ADD COLUMN "intentos" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "transcripciones" ADD COLUMN "trabajo_externo" text;--> statement-breakpoint
ALTER TABLE "tandas" ADD CONSTRAINT "tandas_creada_por_users_id_fk" FOREIGN KEY ("creada_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transcripciones_cola_idx" ON "transcripciones" USING btree ("created_at") WHERE "transcripciones"."estado" = 'pendiente';--> statement-breakpoint
ALTER TABLE "transcripciones" ADD CONSTRAINT "transcripciones_estado_chk" CHECK ("transcripciones"."estado" IN ('pendiente', 'listo', 'sin_transcript', 'fallo', 'abandonado'));
