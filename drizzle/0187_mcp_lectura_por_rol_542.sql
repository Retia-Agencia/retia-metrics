-- ADR 0135: el alcance suma la persona y sus capacidades de lectura (`lib/auth/lectura.ts`); las vistas que filtran con
-- ellas las genera la 0188. Se aplica ANTES del deploy: el código vivo sigue llamando a la firma de dos argumentos, que pasa
-- a fijar justo lo que gerencia y pauta leían (programa entero, equipo según `ve_equipo`). Se puede aplicar dos veces.
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE mcp_lectura.alcance
  ADD COLUMN IF NOT EXISTS persona uuid,
  ADD COLUMN IF NOT EXISTS acceso_total boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deals_todos boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tablero boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deals_propios boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS estudiantes boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS personas boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS administra boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS usuarios_global boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS usuarios_limitado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pauta boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS contenido boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sin_limite boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lee_programa boolean NOT NULL DEFAULT false;--> statement-breakpoint
CREATE OR REPLACE FUNCTION mcp_lectura.fijar_alcance(programas uuid[], p_persona uuid, capacidades text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE desconocida text;
BEGIN
  IF EXISTS (SELECT 1 FROM mcp_lectura.alcance WHERE txid = txid_current()) THEN
    RAISE EXCEPTION 'El alcance de esta transaccion ya esta fijado' USING ERRCODE = '42501';
  END IF;
  SELECT c INTO desconocida FROM unnest(capacidades) AS c
  WHERE c IS NULL OR c <> ALL (ARRAY['acceso_total', 've_equipo', 'deals_todos', 'tablero', 'deals_propios', 'estudiantes',
    'personas', 'administra', 'usuarios_global', 'usuarios_limitado', 'pauta', 'contenido', 'sin_limite', 'lee_programa'])
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Capacidad de lectura desconocida: %', desconocida USING ERRCODE = '22023';
  END IF;
  INSERT INTO mcp_lectura.alcance (txid, programa_id, persona, ve_equipo, acceso_total, deals_todos, tablero, deals_propios,
    estudiantes, personas, administra, usuarios_global, usuarios_limitado, pauta, contenido, sin_limite, lee_programa)
  SELECT txid_current(), p, p_persona, 've_equipo' = ANY (capacidades), 'acceso_total' = ANY (capacidades),
    'deals_todos' = ANY (capacidades), 'tablero' = ANY (capacidades), 'deals_propios' = ANY (capacidades),
    'estudiantes' = ANY (capacidades), 'personas' = ANY (capacidades), 'administra' = ANY (capacidades),
    'usuarios_global' = ANY (capacidades), 'usuarios_limitado' = ANY (capacidades), 'pauta' = ANY (capacidades),
    'contenido' = ANY (capacidades), 'sin_limite' = ANY (capacidades), 'lee_programa' = ANY (capacidades)
  FROM (SELECT '00000000-0000-0000-0000-000000000000'::uuid AS p
    UNION SELECT q FROM unnest(programas) AS q WHERE q IS NOT NULL) AS programas_del_alcance;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION mcp_lectura.fijar_alcance(uuid[], uuid, text[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION mcp_lectura.fijar_alcance(uuid[], uuid, text[]) TO mcp_lectura_login;--> statement-breakpoint
-- La firma vieja, hasta que el deploy nuevo esté vivo y una migración aparte la borre.
CREATE OR REPLACE FUNCTION mcp_lectura.fijar_alcance(programas uuid[], p_ve_equipo boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM mcp_lectura.fijar_alcance(programas, NULL::uuid,
    ARRAY['tablero', 'personas', 'pauta', 'lee_programa'] || CASE WHEN p_ve_equipo THEN ARRAY['ve_equipo'] ELSE ARRAY[]::text[] END);
END $$;
