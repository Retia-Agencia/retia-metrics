SET lock_timeout = '5s';--> statement-breakpoint
-- 0176 (ticket 525 fase 5, ADR 0151): la fila del ciclo deja de guardar la meta de cupos, el inicio de clases y la meta
-- de leads por dia. Son de cada SKU (`skus.meta_cupos`, `skus.fecha_inicio_clases`, 0174) y del programa
-- (`programs.meta_leads_dia`); desde la fase 2b nadie las lee y desde esta fase nadie las escribe. Se borran en el segundo
-- tiempo: se aplica DESPUES de que el deploy sin ellas este vivo (drizzle las pide por nombre en cada `select()`).
-- El periodo (`fecha_inicio_ventas`, `fecha_cierre_ventas`) se queda: lo protege el EXCLUDE `cohorts_sin_solape_de_ventas`.
-- Medido el 8-dic en produccion: ninguna vista, funcion, trigger ni constraint usa estas columnas; solo el DEFAULT de
-- `meta_leads_dia`, que cae con ella. Generada con drizzle-kit generate, sin deriva; IF EXISTS para poder reintentarla.
-- (a) Un ciclo SIN ningun SKU no tiene a quien haberle pasado su meta ni su inicio de clases: si declara alguno, el DROP
-- lo perderia. Medido el 8-dic en produccion: 0 ciclos sin SKUs. Si aparece uno, la migracion se cae entera y no borra
-- nada. No se compara con la suma de los SKUs de un ciclo que si los tiene: desde el deploy de la fase 5 nadie escribe
-- esas columnas y se desfasan a proposito. El IF de afuera deja reintentar la migracion si las columnas ya no estan.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'cohorts' AND column_name IN ('meta_cupos', 'fecha_inicio_clases')
    HAVING count(*) = 2
  ) THEN
    IF EXISTS (
      SELECT 1 FROM "cohorts" AS c
      WHERE NOT EXISTS (SELECT 1 FROM "skus" AS s WHERE s."cohort_id" = c."id")
        AND (c."meta_cupos" > 0 OR c."fecha_inicio_clases" IS NOT NULL)
    ) THEN
      RAISE EXCEPTION 'Hay ciclos sin ningun SKU que declaran meta de cupos o inicio de clases: borrar esas columnas perderia el dato (ADR 0151). Crea el SKU de cada uno con su meta y su inicio de clases antes de migrar.';
    END IF;
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "cohorts" DROP COLUMN IF EXISTS "meta_cupos";--> statement-breakpoint
ALTER TABLE "cohorts" DROP COLUMN IF EXISTS "meta_leads_dia";--> statement-breakpoint
ALTER TABLE "cohorts" DROP COLUMN IF EXISTS "fecha_inicio_clases";--> statement-breakpoint
