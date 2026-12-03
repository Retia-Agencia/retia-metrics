SET lock_timeout = '5s';--> statement-breakpoint

ALTER TABLE "calls" ADD COLUMN "setter_user_id" uuid;--> statement-breakpoint
ALTER TABLE "calls" ADD CONSTRAINT "calls_setter_user_id_users_id_fk" FOREIGN KEY ("setter_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "calls_una_cita_setteo_vigente_idx" ON "calls" USING btree ("deal_id") WHERE "calls"."setter_user_id" IS NOT NULL AND "calls"."anulado_en" IS NULL;
