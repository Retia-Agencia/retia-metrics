-- 0179 (ticket 531 B): todo refresh que una conexion OAuth ya roto, para reconocer el reuso de cualquiera de ellos
-- (RFC 9700 §4.14.2) y no solo del ultimo (la columna refresh_anterior_hash de la 0178, que queda sin uso y se borra
-- en dos tiempos). Tabla nueva: no toca datos. Se borra en cascada con su token y la retencion la poda por vence_en.
-- RLS encendida sin politicas, como toda tabla (la app entra con el rol duenio; la Data API esta apagada).
SET lock_timeout = '5s';
--> statement-breakpoint
CREATE TABLE "oauth_refrescos_rotados" (
	"hash" text PRIMARY KEY NOT NULL,
	"token_id" uuid NOT NULL,
	"rotado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"vence_en" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "oauth_refrescos_rotados" ADD CONSTRAINT "oauth_refrescos_rotados_token_id_mcp_tokens_id_fk" FOREIGN KEY ("token_id") REFERENCES "public"."mcp_tokens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "oauth_refrescos_rotados_token_idx" ON "oauth_refrescos_rotados" USING btree ("token_id");--> statement-breakpoint
CREATE INDEX "oauth_refrescos_rotados_vence_idx" ON "oauth_refrescos_rotados" USING btree ("vence_en");--> statement-breakpoint
ALTER TABLE "oauth_refrescos_rotados" ENABLE ROW LEVEL SECURITY;
