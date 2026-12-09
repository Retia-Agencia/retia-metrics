-- 0180 (ticket 531): segundo tiempo del borrado de mcp_tokens.refresh_anterior_hash. La 0179 guarda todos los refresh
-- rotados en oauth_refrescos_rotados y desde el #257 ningun codigo lee ni escribe esta columna (0 filas con valor en
-- produccion el 9-dic). Se aplica con el deploy del #257 ya vivo.
SET lock_timeout = '5s';
--> statement-breakpoint
DROP INDEX "mcp_tokens_refresh_anterior_hash_idx";--> statement-breakpoint
ALTER TABLE "mcp_tokens" DROP COLUMN "refresh_anterior_hash";