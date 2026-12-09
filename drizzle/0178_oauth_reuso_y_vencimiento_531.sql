-- 0178 (ticket 531, partes B y C).
-- B: el refresh rotado por ultima vez y cuando, para detectar su reuso (RFC 9700 §4.14.2): columnas nuevas, nulas,
-- sin tocar datos. El indice unico permite buscar por el hash anterior igual que por el vigente.
-- C: todo token personal vence. El unico sin vencimiento (anterior al 383) recibe creado_en + 365 dias, como los
-- que se emiten hoy (lib/mcp/token.ts), y despues el CHECK lo exige. El UPDATE va antes del CHECK.
SET lock_timeout = '5s';
--> statement-breakpoint
ALTER TABLE "mcp_tokens" ADD COLUMN "refresh_anterior_hash" text;--> statement-breakpoint
ALTER TABLE "mcp_tokens" ADD COLUMN "rotado_en" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "mcp_tokens_refresh_anterior_hash_idx" ON "mcp_tokens" USING btree ("refresh_anterior_hash");--> statement-breakpoint
UPDATE "mcp_tokens" SET "vence_en" = "creado_en" + interval '365 days' WHERE "tipo" = 'personal' AND "vence_en" IS NULL;--> statement-breakpoint
ALTER TABLE "mcp_tokens" ADD CONSTRAINT "mcp_tokens_personal_vence" CHECK ("mcp_tokens"."tipo" <> 'personal' OR "mcp_tokens"."vence_en" IS NOT NULL);
