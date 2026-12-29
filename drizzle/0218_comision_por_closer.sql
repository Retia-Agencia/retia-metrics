-- La comisión por closer (ADR 0165): el % y el fijo dejan de ser del SKU y viven en `reglas_comision`. Se siembra una regla por persona
-- con el % que hoy tiene su programa; un programa sin ningún % mayor que 0 no recibe regla y su comisión queda «sin regla».
-- `skus.comision_porcentaje`, `deal_lineas.comision_porcentaje` y `abonos.comision_soltada` siguen en la base: la app anterior las lee hasta que se despliegue la nueva, y se borran después.
SET lock_timeout = '5s';--> statement-breakpoint
-- La regla es una por closer y programa: con dos % distintos en los SKUs de un programa habría que inventar cuál le toca.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "skus" WHERE "comision_porcentaje" > 0 GROUP BY "program_id" HAVING count(DISTINCT "comision_porcentaje") > 1
  ) THEN
    RAISE EXCEPTION 'Hay programas con SKUs de distinto porcentaje de comision mayor que 0: no se puede sembrar una sola regla por closer sin inventar (ADR 0165). Deja un solo porcentaje por programa, o 0 en los que no pagan, antes de migrar.';
  END IF;
END $$;--> statement-breakpoint
CREATE TABLE "reglas_comision" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"program_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"vigente_desde" date NOT NULL,
	"porcentaje" numeric(5, 2),
	"fijo_mensual" numeric(12, 2),
	"fijo_moneda" text,
	"creado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reglas_comision_persona_mes_uq" UNIQUE("program_id","user_id","vigente_desde"),
	CONSTRAINT "reglas_comision_primer_dia" CHECK (extract(day from "reglas_comision"."vigente_desde") = 1),
	CONSTRAINT "reglas_comision_porcentaje_rango" CHECK ("reglas_comision"."porcentaje" IS NULL OR ("reglas_comision"."porcentaje" >= 0 AND "reglas_comision"."porcentaje" <= 100)),
	CONSTRAINT "reglas_comision_fijo_positivo" CHECK ("reglas_comision"."fijo_mensual" IS NULL OR "reglas_comision"."fijo_mensual" > 0),
	CONSTRAINT "reglas_comision_fijo_con_moneda" CHECK (("reglas_comision"."fijo_mensual" IS NULL) = ("reglas_comision"."fijo_moneda" IS NULL)),
	CONSTRAINT "reglas_comision_moneda_chk" CHECK ("reglas_comision"."fijo_moneda" IS NULL OR "reglas_comision"."fijo_moneda" IN ('COP', 'USD')),
	CONSTRAINT "reglas_comision_con_algo" CHECK ("reglas_comision"."porcentaje" IS NOT NULL OR "reglas_comision"."fijo_mensual" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "skus" ADD COLUMN "paga_comision" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "reglas_comision" ADD CONSTRAINT "reglas_comision_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reglas_comision" ADD CONSTRAINT "reglas_comision_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reglas_comision" ADD CONSTRAINT "reglas_comision_creado_por_users_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reglas_comision" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
UPDATE "skus" SET "paga_comision" = false WHERE "comision_porcentaje" = 0;--> statement-breakpoint
INSERT INTO "reglas_comision" ("program_id", "user_id", "vigente_desde", "porcentaje")
SELECT persona.program_id, persona.user_id, '2026-01-01', programa.porcentaje
FROM (
  SELECT d.program_id, d.owner_user_id AS user_id
  FROM "deals" d
  WHERE d.owner_user_id IS NOT NULL AND d.anulado_en IS NULL
    AND EXISTS (SELECT 1 FROM "abonos" a WHERE a.deal_id = d.id AND a.anulado_en IS NULL)
  UNION
  SELECT m.program_id, m.user_id
  FROM "miembros_programa" m
  JOIN "users" u ON u.id = m.user_id
  WHERE m.activo AND u.activo AND (u.rol = 'closer' OR u.opera_como_closer)
) persona
JOIN (
  SELECT DISTINCT program_id, comision_porcentaje AS porcentaje FROM "skus" WHERE comision_porcentaje > 0
) programa ON programa.program_id = persona.program_id
ON CONFLICT ("program_id", "user_id", "vigente_desde") DO NOTHING;
