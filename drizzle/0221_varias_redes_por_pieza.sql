-- ADR 0166 (588 B): una pieza sale en varias redes, y el motivo de no grabar es texto libre. No borra ninguna columna:
-- `piezas.publicada_url` se retira después, en otra migración, y `piezas.red` queda solo para el link fijo.
SET lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "pieza_redes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pieza_id" uuid NOT NULL,
	"red" text NOT NULL,
	"publicada_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pieza_redes_pieza_red_uq" UNIQUE("pieza_id","red")
);
--> statement-breakpoint
ALTER TABLE "pieza_redes" ADD CONSTRAINT "pieza_redes_pieza_id_piezas_id_fk" FOREIGN KEY ("pieza_id") REFERENCES "public"."piezas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pieza_redes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- También las anuladas: conservan en qué red iban.
INSERT INTO "pieza_redes" ("pieza_id", "red", "publicada_url")
SELECT "id", "red", "publicada_url" FROM "piezas" WHERE NOT "permanente" AND "red" IS NOT NULL
ON CONFLICT ("pieza_id", "red") DO NOTHING;--> statement-breakpoint
ALTER TABLE "piezas" DROP CONSTRAINT "piezas_red_o_permanente";--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "nota_de_correccion" text;--> statement-breakpoint
-- Postgres no cambia el tipo de una columna que lee una vista. La 0222 la vuelve a crear.
DROP VIEW IF EXISTS "mcp_tablas"."guiones";--> statement-breakpoint
ALTER TABLE "guiones" ALTER COLUMN "motivo_no_grabado" SET DATA TYPE text USING CASE "motivo_no_grabado"::text WHEN 'falto_tiempo' THEN 'Faltó tiempo' WHEN 'no_gusto' THEN 'No gustó' END;--> statement-breakpoint
ALTER TABLE "guiones" ADD COLUMN "volver_a_proponer" boolean DEFAULT true NOT NULL;--> statement-breakpoint
UPDATE "guiones" SET "volver_a_proponer" = false WHERE "motivo_no_grabado" = 'No gustó';--> statement-breakpoint
ALTER TABLE "guiones" ADD CONSTRAINT "guiones_motivo_con_texto" CHECK (length(trim("guiones"."motivo_no_grabado")) > 0);--> statement-breakpoint
DROP TYPE "public"."motivo_no_grabado";
