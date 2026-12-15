SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "archivos" ADD CONSTRAINT "archivos_id_programa_uq" UNIQUE("id","program_id");--> statement-breakpoint
CREATE TABLE "lead_anexos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"program_id" uuid NOT NULL,
	"nota" text,
	"archivo_id" uuid,
	"nombre_archivo" text,
	"creado_por" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"anulado_en" timestamp with time zone,
	"anulado_por" uuid,
	CONSTRAINT "lead_anexos_nota_o_archivo_chk" CHECK (num_nonnulls("lead_anexos"."nota", "lead_anexos"."archivo_id") = 1),
	CONSTRAINT "lead_anexos_nota_chk" CHECK ("lead_anexos"."nota" is null or length(trim("lead_anexos"."nota")) > 0),
	CONSTRAINT "lead_anexos_nombre_chk" CHECK (("lead_anexos"."archivo_id" is null) = ("lead_anexos"."nombre_archivo" is null)),
	CONSTRAINT "lead_anexos_anulacion_chk" CHECK (("lead_anexos"."anulado_en" is null) = ("lead_anexos"."anulado_por" is null))
);
--> statement-breakpoint
ALTER TABLE "lead_anexos" ADD CONSTRAINT "lead_anexos_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_anexos" ADD CONSTRAINT "lead_anexos_creado_por_users_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_anexos" ADD CONSTRAINT "lead_anexos_anulado_por_users_id_fk" FOREIGN KEY ("anulado_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_anexos" ADD CONSTRAINT "lead_anexos_lead_programa_fk" FOREIGN KEY ("lead_id","program_id") REFERENCES "public"."leads"("id","program_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_anexos" ADD CONSTRAINT "lead_anexos_archivo_programa_fk" FOREIGN KEY ("archivo_id","program_id") REFERENCES "public"."archivos"("id","program_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lead_anexos_archivo_idx" ON "lead_anexos" USING btree ("archivo_id") WHERE "lead_anexos"."archivo_id" is not null;--> statement-breakpoint
CREATE INDEX "lead_anexos_lead_idx" ON "lead_anexos" USING btree ("lead_id","created_at");--> statement-breakpoint
ALTER TABLE "lead_anexos" ENABLE ROW LEVEL SECURITY;
