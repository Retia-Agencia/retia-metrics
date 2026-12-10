SET lock_timeout = '5s';--> statement-breakpoint
-- 0185 (ticket 294): el evento `atendido` de la bandeja hacia Meta. Se aplica ANTES del deploy que lo usa: moverEtapa lo encola
-- dentro de su transaccion y, sin el valor en el enum, el movimiento a Atendido fallaria entero. Agregar un valor no reescribe la
-- tabla y la version viva no lo nota. Generada con drizzle-kit generate, sin deriva.
ALTER TYPE "public"."evento_meta" ADD VALUE 'atendido';
