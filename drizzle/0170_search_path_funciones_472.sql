-- 472 punto 3: search_path fijo en las dos funciones STABLE que el Security Advisor marca (lint 0011) y que ya no se
-- expandian en linea: mcp_lectura.utm_area y crm_definicion.id_en_arbol. Se fija en '' (solo pg_catalog, que Postgres siempre
-- resuelve primero); leidos los cuerpos completos en produccion el 7-dic, solo llaman a mcp_lectura.* y public.* calificados
-- y a pg_catalog. No cambia ningun resultado.
-- NO se fijan las 6 IMMUTABLE (id_meta_limpio, utm_normalizado, utm_fuente, utm_cuenta, utm_canal, utm_categoria): una funcion
-- SQL con SET no se expande en linea y las vistas de crm_definicion las llaman por fila. Medido el 7-dic en produccion
-- (EXPLAIN ANALYZE, transaccion con ROLLBACK): con las 8, envios 2.090-2.508 ms -> 4.977-5.113 ms, agendas 550-602 -> 1.340-1.439,
-- ventas 40-41 -> 90-95 (unas 2,3 veces). Con solo estas dos no hay costo (envios 2.102-2.117 -> 2.115-2.138 ms).
-- Revertir: ALTER FUNCTION <f> RESET search_path; (mismas dos firmas).
SET lock_timeout = '5s';--> statement-breakpoint
ALTER FUNCTION mcp_lectura.utm_area(text, text, uuid, text, jsonb) SET search_path = '';--> statement-breakpoint
ALTER FUNCTION crm_definicion.id_en_arbol(uuid, text, jsonb) SET search_path = '';
