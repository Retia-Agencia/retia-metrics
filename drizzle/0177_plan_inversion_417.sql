-- 0177 (ticket 417): el plan de inversion diario por cuenta de Meta («Inversion sugerida» del Excel de Paid Media).
-- Pauta lo carga por tramos de fechas (desde, hasta, rango cerrado) con un monto diario en la moneda de la cuenta.
-- Tabla nueva: no toca datos. El EXCLUDE de abajo lo escribe a mano (drizzle no lo expresa), igual que la 0122:
-- dos tramos ACTIVOS de la misma cuenta no comparten ningun dia; uno desactivado no compite.
-- btree_gist da el operador "=" sobre uuid dentro del indice GiST (ya existe en produccion desde la 0122).
-- ADR 0125: la cuenta del tramo es de su programa por FK compuesta (cuenta_id, program_id). El UNIQUE de
-- cuentas_publicitarias va ANTES de esa FK (drizzle lo emite al final, y la FK necesita su destino unico).
SET lock_timeout = '5s';
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER TABLE "cuentas_publicitarias" ADD CONSTRAINT "cuentas_publicitarias_id_programa_uq" UNIQUE("id","program_id");
--> statement-breakpoint
CREATE TABLE "plan_inversion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cuenta_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"desde" date NOT NULL,
	"hasta" date NOT NULL,
	"monto_diario" numeric(14, 2) NOT NULL,
	"moneda" text NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_inversion_moneda_chk" CHECK ("plan_inversion"."moneda" in ('COP', 'USD')),
	CONSTRAINT "plan_inversion_rango_chk" CHECK ("plan_inversion"."hasta" >= "plan_inversion"."desde"),
	CONSTRAINT "plan_inversion_monto_chk" CHECK ("plan_inversion"."monto_diario" >= 0)
);
--> statement-breakpoint
ALTER TABLE "plan_inversion" ADD CONSTRAINT "plan_inversion_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_inversion" ADD CONSTRAINT "plan_inversion_cuenta_programa_fk" FOREIGN KEY ("cuenta_id","program_id") REFERENCES "public"."cuentas_publicitarias"("id","program_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plan_inversion_programa_idx" ON "plan_inversion" USING btree ("program_id");
--> statement-breakpoint
-- ADR 0047: toda tabla de public nace con RLS (sin politicas: anon y authenticated no ven filas).
ALTER TABLE "plan_inversion" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "plan_inversion" ADD CONSTRAINT "plan_inversion_sin_solape" EXCLUDE USING gist (
  "cuenta_id" WITH =,
  daterange("desde", "hasta", '[]') WITH &&
) WHERE ("activo");
