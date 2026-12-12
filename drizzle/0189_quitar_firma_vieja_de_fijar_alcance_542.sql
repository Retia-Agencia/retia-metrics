-- 542: el deploy que llama a fijar_alcance con cinco argumentos ya está en producción; la envoltura de dos argumentos
-- que lo sostenía durante el deploy ya no tiene quién la llame (ADR 0135, Transición).
SET lock_timeout = '5s';--> statement-breakpoint
DROP FUNCTION IF EXISTS mcp_lectura.fijar_alcance(uuid[], boolean);
