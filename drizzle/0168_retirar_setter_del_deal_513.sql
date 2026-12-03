SET lock_timeout = '5s';--> statement-breakpoint
-- Ticket 513: el crédito del setter vive en la cita (calls.setter_user_id, 0166). La columna del deal no tiene escritor
-- desde el 503a y sus valores eran el setter por defecto del 210, no crédito real. Destructiva: se aplica con OK de Mani.
-- (El snapshot previo no traía calls.setter_user_id porque 0166 se escribió a mano; drizzle-kit propuso recrearla y se quitó.)
ALTER TABLE "deals" DROP CONSTRAINT "deals_setter_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "deals" DROP COLUMN "setter_user_id";
