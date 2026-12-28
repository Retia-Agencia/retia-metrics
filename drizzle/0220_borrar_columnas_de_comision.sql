-- ADR 0165: la comisión vive en reglas_comision desde la 0218 y nada lee estas columnas. Sin CASCADE: si algo depende de ellas, falla.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "deal_lineas" DROP CONSTRAINT "deal_lineas_comision_porcentaje_rango";--> statement-breakpoint
ALTER TABLE "skus" DROP CONSTRAINT "skus_comision_porcentaje_rango";--> statement-breakpoint
ALTER TABLE "abonos" DROP COLUMN "comision_soltada";--> statement-breakpoint
ALTER TABLE "deal_lineas" DROP COLUMN "comision_porcentaje";--> statement-breakpoint
ALTER TABLE "skus" DROP COLUMN "comision_porcentaje";