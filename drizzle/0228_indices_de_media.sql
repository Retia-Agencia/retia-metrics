SET lock_timeout = '5s';--> statement-breakpoint
CREATE INDEX "grabaciones_creador_idx" ON "grabaciones" USING btree ("creador_id");--> statement-breakpoint
CREATE INDEX "grabaciones_audiovisual_idx" ON "grabaciones" USING btree ("audiovisual_id");--> statement-breakpoint
CREATE INDEX "guiones_creador_idx" ON "guiones" USING btree ("creador_id");--> statement-breakpoint
CREATE INDEX "piezas_guion_idx" ON "piezas" USING btree ("guion_id");--> statement-breakpoint
CREATE INDEX "piezas_editor_idx" ON "piezas" USING btree ("editor_id");