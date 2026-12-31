SET lock_timeout = '5s';--> statement-breakpoint
ALTER TYPE "public"."motivo_entrega" ADD VALUE 'recibido_sin_aplicar';--> statement-breakpoint
ALTER TYPE "public"."motivo_entrega" ADD VALUE 'repetido';--> statement-breakpoint
ALTER TABLE "sobres_crudos" DROP CONSTRAINT "sobres_crudos_origen_chk";--> statement-breakpoint
ALTER TABLE "sobres_crudos" ALTER COLUMN "program_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "sobres_crudos" ADD COLUMN "evento_id" text;--> statement-breakpoint
ALTER TABLE "sobres_crudos" ADD COLUMN "prueba" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "sobres_crudos_evento_idx" ON "sobres_crudos" USING btree ("origen","evento_id") WHERE "sobres_crudos"."evento_id" is not null;--> statement-breakpoint
ALTER TABLE "sobres_crudos" ADD CONSTRAINT "sobres_crudos_origen_chk" CHECK (("sobres_crudos"."origen" = 'formulario' AND "sobres_crudos"."source_id" IS NOT NULL AND "sobres_crudos"."program_id" IS NOT NULL) OR ("sobres_crudos"."origen" in ('calendly', 'pago') AND "sobres_crudos"."source_id" IS NULL AND "sobres_crudos"."program_id" IS NOT NULL) OR ("sobres_crudos"."origen" = 'fluxi' AND "sobres_crudos"."source_id" IS NULL AND "sobres_crudos"."program_id" IS NULL));