SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "abonos" ADD COLUMN "monto_cop" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "abonos" ADD CONSTRAINT "abonos_monto_cop_chk" CHECK ("abonos"."monto_cop" is null or ("abonos"."monto_cop" > 0 and "abonos"."moneda" = 'USD'));