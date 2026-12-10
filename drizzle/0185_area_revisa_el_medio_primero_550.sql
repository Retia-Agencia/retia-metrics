SET lock_timeout = '5s';--> statement-breakpoint
-- 0185 (ticket 550): mira primero si el medio ya es pago, que es comparar un texto, y busca en el árbol de anuncios solo si hace
-- falta. Las dos respuestas son 'paid', así que el área de cada envío no cambia. No toca datos, y conserva los permisos y la dueña.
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
