SET lock_timeout = '5s';--> statement-breakpoint
-- 0174 (ticket 525 fase 2a, ADR 0151): la ventana de ventas, el inicio de clases y la meta de cupos pasan al SKU; la
-- meta de leads por dia pasa al programa; un enlace de pago dice que SKU vende. La fila del ciclo (`cohorts`) queda
-- como espejo derivado que mantiene `sincronizarCiclo` (lib/catalogo/ciclo.ts); sus lectores no cambian aqui.
-- Escrita a mano sobre el borrador de drizzle-kit generate (que no proponia nada mas): el backfill va entre las
-- columnas y sus CHECK, porque un CHECK nuevo se crea despues de arreglar los datos.
--
-- (a) Un ciclo con dos SKUs con cupo no tiene a quien darle su meta sin partirla, y partirla seria inventar.
-- Medido el 8-dic en produccion: ninguno. Si aparece, la migracion se cae entera y no escribe nada.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "skus" WHERE "cuenta_como_cupo" GROUP BY "cohort_id" HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Hay ciclos con mas de un SKU con cupo: su meta de cupos no se puede repartir sin inventar (ADR 0151). Corrige esos SKUs antes de migrar.';
  END IF;
END $$;--> statement-breakpoint
-- (a2) Tras esta migracion, una compra cuyo enlace no dice que SKU vende queda en revision (`enlace_sin_sku`), y todo
-- enlace existente nace con `sku_id` nulo. Un enlace activo y vigente empezaria a mandar sus compras a revision en
-- silencio. Medido el 8-dic en produccion: 0 enlaces y 0 compras. Si aparece uno, la migracion se cae entera.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "enlaces_pago" WHERE "activo" AND "vigente") THEN
    RAISE EXCEPTION 'Hay enlaces de pago activos y vigentes: tras migrar no dirian que SKU venden y sus compras quedarian en revision (ADR 0151 punto 7). Cada enlace necesita su SKU: como la columna sku_id nace con esta migracion, desactivalos antes de migrar y, ya migrado, asignale su SKU a cada uno y reactivalo.';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "skus" ADD COLUMN "fecha_inicio_ventas" date;--> statement-breakpoint
ALTER TABLE "skus" ADD COLUMN "fecha_cierre_ventas" date;--> statement-breakpoint
ALTER TABLE "skus" ADD COLUMN "fecha_inicio_clases" date;--> statement-breakpoint
ALTER TABLE "skus" ADD COLUMN "meta_cupos" integer;--> statement-breakpoint
ALTER TABLE "programs" ADD COLUMN "meta_leads_dia" integer DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE "enlaces_pago" ADD COLUMN "sku_id" uuid;--> statement-breakpoint
ALTER TABLE "compras_pasarela" ADD COLUMN "sku_id" uuid;--> statement-breakpoint
-- (b) Todo SKU, con o sin cupo y en cualquier estado, recibe la ventana y el inicio de clases de su ciclo. Un ciclo
-- cerrado sin inicio de ventas (C1) deja a sus SKUs igual: la obligatoriedad aplica al escribir, no se inventa historia.
UPDATE "skus" AS s
SET "fecha_inicio_ventas" = c."fecha_inicio_ventas",
    "fecha_cierre_ventas" = c."fecha_cierre_ventas",
    "fecha_inicio_clases" = c."fecha_inicio_clases"
FROM "cohorts" AS c
WHERE c."id" = s."cohort_id";--> statement-breakpoint
-- (c) La meta de cupos del ciclo va solo al SKU con cupo (Comunicarte C3: 50 a Programa virtual, nada al 1:1).
UPDATE "skus" AS s
SET "meta_cupos" = c."meta_cupos"
FROM "cohorts" AS c
WHERE c."id" = s."cohort_id" AND s."cuenta_como_cupo";--> statement-breakpoint
-- (d) La meta de leads por dia del programa es la del ciclo que vende hoy en Bogota; si ninguno vende (o el que vende
-- no tiene meta), la del ciclo con la ventana mas reciente que si la tenga; si ninguno, el defecto (50).
UPDATE "programs" AS p
SET "meta_leads_dia" = coalesce((
  SELECT c."meta_leads_dia"
  FROM "cohorts" AS c
  WHERE c."program_id" = p."id" AND c."meta_leads_dia" IS NOT NULL
  ORDER BY
    (c."fecha_inicio_ventas" IS NOT NULL AND c."fecha_cierre_ventas" IS NOT NULL
      AND (now() AT TIME ZONE 'America/Bogota')::date BETWEEN c."fecha_inicio_ventas" AND c."fecha_cierre_ventas") DESC,
    c."fecha_cierre_ventas" DESC NULLS LAST,
    c."fecha_inicio_ventas" DESC NULLS LAST,
    c."codigo" DESC
  LIMIT 1
), 50);--> statement-breakpoint
ALTER TABLE "skus" ADD CONSTRAINT "skus_cierre_no_antes_del_inicio" CHECK ("skus"."fecha_inicio_ventas" IS NULL OR "skus"."fecha_cierre_ventas" IS NULL OR "skus"."fecha_cierre_ventas" >= "skus"."fecha_inicio_ventas");--> statement-breakpoint
ALTER TABLE "skus" ADD CONSTRAINT "skus_meta_cupos_no_negativa" CHECK ("skus"."meta_cupos" IS NULL OR "skus"."meta_cupos" >= 0);--> statement-breakpoint
ALTER TABLE "skus" ADD CONSTRAINT "skus_meta_solo_con_cupo" CHECK ("skus"."cuenta_como_cupo" OR "skus"."meta_cupos" IS NULL);--> statement-breakpoint
-- ADR 0125: el SKU de un enlace o de una compra es del mismo programa; lo garantiza la base (destino `skus_id_programa_uq`).
ALTER TABLE "enlaces_pago" ADD CONSTRAINT "enlaces_pago_sku_programa_fk" FOREIGN KEY ("sku_id","program_id") REFERENCES "public"."skus"("id","program_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compras_pasarela" ADD CONSTRAINT "compras_pasarela_sku_programa_fk" FOREIGN KEY ("sku_id","program_id") REFERENCES "public"."skus"("id","program_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
-- ADR 0151 punto 7: una compra cuyo enlace no tiene SKU queda en revision con su propio motivo.
ALTER TABLE "compras_pasarela" DROP CONSTRAINT "compras_pasarela_motivo_revision_chk";--> statement-breakpoint
ALTER TABLE "compras_pasarela" ADD CONSTRAINT "compras_pasarela_motivo_revision_chk" CHECK ("compras_pasarela"."motivo_revision" is null or "compras_pasarela"."motivo_revision" in ('oferta_desconocida', 'sin_oferta', 'moneda_no_soportada', 'sin_cohorte', 'cohorte_ambigua', 'enlace_sin_sku'));
