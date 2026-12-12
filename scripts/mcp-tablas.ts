// Imprime la migración que recrea `mcp_tablas` y las vistas de hechos desde el registro: `npx drizzle-kit generate --custom`
// y pegar la salida.
import { sqlDeLasVistasDeTablas } from "@/lib/queries/mcp-lectura/tablas";
import { sqlDeLasVistasDeHechos } from "@/lib/queries/mcp-lectura/vistas-de-hechos";

const sentencias = [
  "SET lock_timeout = '5s';",
  "DROP SCHEMA IF EXISTS mcp_tablas CASCADE;",
  "CREATE SCHEMA mcp_tablas;",
  "REVOKE ALL ON SCHEMA mcp_tablas FROM PUBLIC;",
  "ALTER DEFAULT PRIVILEGES IN SCHEMA mcp_tablas REVOKE ALL ON TABLES FROM PUBLIC;",
  `DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA mcp_tablas FROM %I', r);
    END IF;
  END LOOP;
END $$;`,
  "GRANT USAGE ON SCHEMA mcp_tablas TO mcp_lectura_login;",
  ...sqlDeLasVistasDeHechos(),
  ...sqlDeLasVistasDeTablas(),
  "GRANT SELECT ON ALL TABLES IN SCHEMA mcp_tablas TO mcp_lectura_login;",
];

console.log(sentencias.join("--> statement-breakpoint\n"));
