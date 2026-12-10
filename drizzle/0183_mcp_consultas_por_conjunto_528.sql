SET lock_timeout = '5s';--> statement-breakpoint
-- 0183 (ticket 528): dos causas de la CPU de los resumenes del Hub. Se aplica ANTES del deploy: el codigo nuevo lee la columna.
-- 1. Las llaves de atribucion de `respuestas` quedan guardadas: extraerlas al leer costaba 105 de 110 ms por programa.
--    Reescribe `submissions` (9.885 filas el 9-dic) con bloqueo. El ultimo `true` (silent) evita que un JSON raro tumbe la ingesta.
ALTER TABLE "submissions" ADD COLUMN "respuestas_utm" jsonb GENERATED ALWAYS AS (jsonb_path_query_array(respuestas, '$.keyvalue() ? (@.key like_regex "^ *(fbclid|utm_content|utm_term|utm_id|ad_id|adset_id|campaign_id) *$" flag "i")', '{}', true)) STORED;--> statement-breakpoint
-- 2. `id_en_arbol` pasa de sql a plpgsql con el MISMO cuerpo: una funcion sql con `SET search_path` (0170) no se expande en
--    linea y se vuelve a planear en cada fila; plpgsql guarda el plan. En la base local, 3.000 filas: 275 -> 56 ms y 0 resultados
--    distintos. CREATE OR REPLACE conserva dueno y permisos. Revertir: el cuerpo anterior esta en la 0160 (mas el SET de la 0170).
CREATE OR REPLACE FUNCTION crm_definicion.id_en_arbol(programa uuid, utm_id text, respuestas jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.pauta_objetos po
    WHERE po.program_id = programa
      AND po.id_meta IN (
        mcp_lectura.id_meta_limpio(coalesce(utm_id, respuestas->>'utm_id')),
        mcp_lectura.id_meta_limpio(respuestas->>'ad_id'),
        mcp_lectura.id_meta_limpio(respuestas->>'adset_id'),
        mcp_lectura.id_meta_limpio(respuestas->>'campaign_id')
      )
  );
END
$$;
