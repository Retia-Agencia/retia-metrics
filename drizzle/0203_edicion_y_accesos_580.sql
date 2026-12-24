-- Edición (580, ADR 0164): los roles del editor y de audiovisual, cuánto edita cada quien por creador y el orden de su cola. Ninguna fila cambia.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TYPE "public"."rol" ADD VALUE 'editor';--> statement-breakpoint
ALTER TYPE "public"."rol" ADD VALUE 'audiovisual';--> statement-breakpoint
CREATE TABLE "capacidades_de_edicion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"editor_id" uuid NOT NULL,
	"creador_id" uuid NOT NULL,
	"videos_por_dia" integer NOT NULL,
	"dias_que_edita" integer[] NOT NULL,
	"rige_desde" date NOT NULL,
	"creada_por" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "capacidades_de_edicion_pareja_fecha_uq" UNIQUE("editor_id","creador_id","rige_desde"),
	CONSTRAINT "capacidades_de_edicion_videos" CHECK ("capacidades_de_edicion"."videos_por_dia" >= 0),
	CONSTRAINT "capacidades_de_edicion_dias" CHECK ("capacidades_de_edicion"."dias_que_edita" <@ ARRAY[0,1,2,3,4,5,6] AND ("capacidades_de_edicion"."videos_por_dia" = 0 OR cardinality("capacidades_de_edicion"."dias_que_edita") > 0))
);
--> statement-breakpoint
ALTER TABLE "piezas" ADD COLUMN "orden_en_cola" integer;--> statement-breakpoint
ALTER TABLE "capacidades_de_edicion" ADD CONSTRAINT "capacidades_de_edicion_editor_id_users_id_fk" FOREIGN KEY ("editor_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capacidades_de_edicion" ADD CONSTRAINT "capacidades_de_edicion_creador_id_creadores_id_fk" FOREIGN KEY ("creador_id") REFERENCES "public"."creadores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capacidades_de_edicion" ADD CONSTRAINT "capacidades_de_edicion_creada_por_users_id_fk" FOREIGN KEY ("creada_por") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "piezas" ADD CONSTRAINT "piezas_orden_con_envio" CHECK ("piezas"."orden_en_cola" IS NULL OR "piezas"."enviada_en" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "capacidades_de_edicion" ENABLE ROW LEVEL SECURITY;
