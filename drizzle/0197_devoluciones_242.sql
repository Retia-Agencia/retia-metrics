CREATE TABLE "devoluciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deal_id" uuid NOT NULL,
	"linea_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"fecha" date NOT NULL,
	"monto" numeric(12, 2) NOT NULL,
	"moneda" text DEFAULT 'USD' NOT NULL,
	"monto_cop" numeric(14, 2),
	"motivo" text NOT NULL,
	"comprobante_url" text,
	"comprobante_archivo_id" uuid,
	"registrado_por_user_id" uuid NOT NULL,
	"anulado_en" timestamp with time zone,
	"anulado_por" uuid,
	"motivo_anulacion" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "devoluciones_monto_chk" CHECK ("devoluciones"."monto" > 0),
	CONSTRAINT "devoluciones_moneda_chk" CHECK ("devoluciones"."moneda" in ('COP', 'USD')),
	CONSTRAINT "devoluciones_monto_cop_chk" CHECK ("devoluciones"."monto_cop" is null or ("devoluciones"."monto_cop" > 0 and "devoluciones"."moneda" = 'USD')),
	CONSTRAINT "devoluciones_motivo_chk" CHECK (length(trim("devoluciones"."motivo")) > 0),
	CONSTRAINT "devoluciones_comprobante_chk" CHECK ("devoluciones"."comprobante_url" is not null or "devoluciones"."comprobante_archivo_id" is not null),
	CONSTRAINT "devoluciones_anulacion_completa" CHECK (("devoluciones"."anulado_en" IS NULL AND "devoluciones"."anulado_por" IS NULL AND "devoluciones"."motivo_anulacion" IS NULL)
          OR ("devoluciones"."anulado_en" IS NOT NULL AND "devoluciones"."anulado_por" IS NOT NULL
              AND ("devoluciones"."motivo_anulacion" IS NULL OR length(trim("devoluciones"."motivo_anulacion")) > 0)))
);
--> statement-breakpoint
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_comprobante_archivo_id_archivos_id_fk" FOREIGN KEY ("comprobante_archivo_id") REFERENCES "public"."archivos"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_registrado_por_user_id_users_id_fk" FOREIGN KEY ("registrado_por_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_anulado_por_users_id_fk" FOREIGN KEY ("anulado_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_deal_programa_fk" FOREIGN KEY ("deal_id","program_id") REFERENCES "public"."deals"("id","program_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_linea_programa_fk" FOREIGN KEY ("linea_id","program_id") REFERENCES "public"."deal_lineas"("id","program_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "devoluciones_deal_idx" ON "devoluciones" USING btree ("deal_id");--> statement-breakpoint
CREATE INDEX "devoluciones_programa_fecha_idx" ON "devoluciones" USING btree ("program_id","fecha");--> statement-breakpoint
CREATE UNIQUE INDEX "devoluciones_comprobante_archivo_idx" ON "devoluciones" USING btree ("comprobante_archivo_id") WHERE "devoluciones"."comprobante_archivo_id" is not null;--> statement-breakpoint
ALTER TABLE "devoluciones" ENABLE ROW LEVEL SECURITY;