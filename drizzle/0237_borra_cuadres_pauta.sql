-- Se retira el cuadre diario del gasto contra Meta: nadie lo leía. La vista que dependía de la tabla sale en la 0236.
SET lock_timeout = '5s';--> statement-breakpoint
DROP TABLE "cuadres_pauta";
