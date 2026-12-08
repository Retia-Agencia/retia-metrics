SET lock_timeout = '5s';--> statement-breakpoint
-- 0176 (ticket 525 fase 5, ADR 0151): la fila del ciclo deja de guardar la meta de cupos, el inicio de clases y la meta
-- de leads por dia. Son de cada SKU (`skus.meta_cupos`, `skus.fecha_inicio_clases`, 0174) y del programa
-- (`programs.meta_leads_dia`); desde la fase 2b nadie las lee y desde esta fase nadie las escribe. Se borran en el segundo
-- tiempo: se aplica DESPUES de que el deploy sin ellas este vivo (drizzle las pide por nombre en cada `select()`).
-- El periodo (`fecha_inicio_ventas`, `fecha_cierre_ventas`) se queda: lo protege el EXCLUDE `cohorts_sin_solape_de_ventas`.
-- Medido el 8-dic en produccion: ninguna vista, funcion, trigger ni constraint usa estas columnas; solo el DEFAULT de
-- `meta_leads_dia`, que cae con ella. Generada con drizzle-kit generate, sin deriva; IF EXISTS para poder reintentarla.
ALTER TABLE "cohorts" DROP COLUMN IF EXISTS "meta_cupos";--> statement-breakpoint
ALTER TABLE "cohorts" DROP COLUMN IF EXISTS "meta_leads_dia";--> statement-breakpoint
ALTER TABLE "cohorts" DROP COLUMN IF EXISTS "fecha_inicio_clases";--> statement-breakpoint
