SET lock_timeout = '5s';--> statement-breakpoint
-- Comparar el medio cuesta menos que buscar en el árbol de anuncios, y las dos respuestas son 'paid': el orden no cambia el área.
-- CREATE OR REPLACE conserva los permisos y la dueña.
CREATE OR REPLACE FUNCTION crm_definicion.utm_area(source text, medium text, programa uuid, utm_id text, respuestas jsonb) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN mcp_lectura.utm_normalizado(medium) IN ('cpc', 'paid_social', 'paid') THEN 'paid'
    WHEN crm_definicion.id_en_arbol(programa, utm_id, respuestas) THEN 'paid'
    WHEN mcp_lectura.utm_normalizado(medium) = 'referido' THEN 'referidos'
    WHEN mcp_lectura.utm_normalizado(source) IS NOT NULL OR mcp_lectura.utm_normalizado(medium) IS NOT NULL THEN 'organico'
    ELSE 'sin_utm'
  END
$$;
