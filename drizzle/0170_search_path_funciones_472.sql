-- 472 punto 3: search_path fijo en las 8 funciones que el Security Advisor marca (lint 0011, function_search_path_mutable).
-- Sin el, cada funcion resuelve nombres segun el search_path de quien la llame. Se fija en '' (solo pg_catalog, que Postgres
-- siempre resuelve primero): leido el cuerpo completo en produccion el 7-dic, las 8 llaman a mcp_lectura.* o public.* con el
-- esquema por delante y el resto son operadores y funciones de pg_catalog (btrim, lower, regexp_replace, split_part, strpos,
-- substring, coalesce, ->>). No cambia lo que ninguna vista expone ni su resultado.
-- Costo conocido: una funcion SQL con SET no se expande en linea. Las puras (utm_canal, utm_cuenta, utm_categoria) las llaman las
-- vistas de crm_definicion por fila; el costo esta medido en el ticket. Las otras funciones con SET (utm_area DEFINER) ya eran asi.
-- Revertir: ALTER FUNCTION <f> RESET search_path; (misma lista).
SET lock_timeout = '5s';--> statement-breakpoint
ALTER FUNCTION mcp_lectura.id_meta_limpio(text) SET search_path = '';--> statement-breakpoint
ALTER FUNCTION mcp_lectura.utm_normalizado(text) SET search_path = '';--> statement-breakpoint
ALTER FUNCTION mcp_lectura.utm_fuente(text) SET search_path = '';--> statement-breakpoint
ALTER FUNCTION mcp_lectura.utm_cuenta(text) SET search_path = '';--> statement-breakpoint
ALTER FUNCTION mcp_lectura.utm_canal(text) SET search_path = '';--> statement-breakpoint
ALTER FUNCTION mcp_lectura.utm_categoria(text, text, text, text, text, text) SET search_path = '';--> statement-breakpoint
ALTER FUNCTION mcp_lectura.utm_area(text, text, uuid, text, jsonb) SET search_path = '';--> statement-breakpoint
ALTER FUNCTION crm_definicion.id_en_arbol(uuid, text, jsonb) SET search_path = '';
