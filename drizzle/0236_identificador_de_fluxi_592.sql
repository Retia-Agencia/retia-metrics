SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "programs" ADD COLUMN "fluxi_rule_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "programs_fluxi_rule_key_idx" ON "programs" USING btree ("fluxi_rule_key");