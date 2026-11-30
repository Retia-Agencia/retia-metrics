-- Custom SQL migration file, put your code below! --
-- 471: elimina leer-form30x, que llama cada 30 min a una ruta que responde 404 desde que se
-- traslado la lectura de Form30x, y poda a diario cron.job_run_details: acumula 8,4 MB y 14.004
-- filas desde el 16-oct, creciendo cada 5 min por enviar-meta-capi. El job enviar-meta-capi
-- (0099) permanece.
--
-- Solo corre donde pg_cron esta disponible e instalado (Supabase). PGlite y el Postgres local
-- no lo traen: ahi el bloque no hace nada, por eso todas las referencias a cron van por EXECUTE.
DO $$
DECLARE
  leer_form30x_existe boolean;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM cron.job WHERE jobname = ''leer-form30x'')'
      INTO leer_form30x_existe;

    IF leer_form30x_existe THEN
      EXECUTE 'SELECT cron.unschedule(''leer-form30x'')';
    END IF;

    -- cron.schedule con nombre reemplaza el job si ya existe: la migracion es idempotente.
    EXECUTE $job$
      SELECT cron.schedule(
        'podar-historial-de-cron',
        '17 4 * * *',
        $cmd$DELETE FROM cron.job_run_details WHERE end_time < now() - interval '7 days'$cmd$
      )
    $job$;
  END IF;
END
$$;
