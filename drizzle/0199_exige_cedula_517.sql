SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "programs" ADD COLUMN "exige_cedula" boolean DEFAULT false NOT NULL;