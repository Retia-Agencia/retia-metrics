ALTER TABLE "submissions" ADD COLUMN "calendly_invitado_uuid" text GENERATED ALWAYS AS ((regexp_match(respuestas::text, '/invitees/([^/?#[:space:]"''\\]+)'))[1]) STORED;--> statement-breakpoint
CREATE INDEX "compras_pasarela_sobre_idx" ON "compras_pasarela" USING btree ("sobre_id");--> statement-breakpoint
CREATE INDEX "entregas_webhook_sobre_idx" ON "entregas_webhook" USING btree ("sobre_id");--> statement-breakpoint
CREATE INDEX "submissions_calendly_invitado_idx" ON "submissions" USING btree ("calendly_invitado_uuid") WHERE "submissions"."calendly_invitado_uuid" is not null;--> statement-breakpoint
CREATE INDEX "submissions_creado_idx" ON "submissions" USING btree ("created_at");