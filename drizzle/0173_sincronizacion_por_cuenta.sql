SET lock_timeout = '5s';--> statement-breakpoint
-- La sincronizacion con Meta deja su resultado en cada cuenta: el semaforo avisa solo en el programa cuya cuenta fallo.
ALTER TABLE "cuentas_publicitarias" ADD COLUMN "sincronizada_ok_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cuentas_publicitarias" ADD COLUMN "error_de_sincronizacion_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cuentas_publicitarias" ADD COLUMN "error_de_sincronizacion" text;
