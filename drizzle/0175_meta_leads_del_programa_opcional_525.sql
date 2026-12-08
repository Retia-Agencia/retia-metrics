SET lock_timeout = '5s';--> statement-breakpoint
-- 0175 (ticket 525 fase 2b): la meta de leads por dia del programa puede faltar, como podia la de la cohorte. Un
-- programa pausado no tiene meta y la pantalla dice «—», nunca 0. Se conserva el DEFAULT 50 para los programas nuevos.
ALTER TABLE "programs" ALTER COLUMN "meta_leads_dia" DROP NOT NULL;--> statement-breakpoint
