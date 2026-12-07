SET lock_timeout = '5s';--> statement-breakpoint
-- Ticket 517: la cédula de la persona (cédula, CE o pasaporte, un solo campo sin tipo), normalizada y opcional.
ALTER TABLE "leads" ADD COLUMN "cedula" text;
