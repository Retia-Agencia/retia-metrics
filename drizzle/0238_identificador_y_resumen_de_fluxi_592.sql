SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "programs" ADD COLUMN "fluxi_rule_key" text;--> statement-breakpoint
ALTER TABLE "sobres_crudos" ADD COLUMN "resumen_pendiente_de" text;--> statement-breakpoint
CREATE UNIQUE INDEX "programs_fluxi_rule_key_idx" ON "programs" USING btree ("fluxi_rule_key");--> statement-breakpoint
CREATE INDEX "sobres_crudos_resumen_pendiente_idx" ON "sobres_crudos" USING btree ("resumen_pendiente_de") WHERE "sobres_crudos"."resumen_pendiente_de" is not null;