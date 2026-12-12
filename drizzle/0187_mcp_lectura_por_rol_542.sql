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
  ADD COLUMN IF NOT EXISTS lee_programa boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS ficha_de_lead boolean NOT NULL DEFAULT false;--> statement-breakpoint
-- Si una aplicación previa dejó la firma de tres argumentos, se quita: con ella, la de cinco sería ambigua.
DROP FUNCTION IF EXISTS mcp_lectura.fijar_alcance(uuid[], uuid, text[]);--> statement-breakpoint
-- `capacidades` vale en todo programa; cada par (`solo_capacidad`, `solo_programa`) suma una capacidad en un solo programa.
CREATE OR REPLACE FUNCTION mcp_lectura.fijar_alcance(programas uuid[], p_persona uuid, capacidades text[],
  solo_capacidad text[] DEFAULT '{}', solo_programa uuid[] DEFAULT '{}') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE desconocida text;
BEGIN
  IF EXISTS (SELECT 1 FROM mcp_lectura.alcance WHERE txid = txid_current()) THEN
    RAISE EXCEPTION 'El alcance de esta transaccion ya esta fijado' USING ERRCODE = '42501';
  END IF;
  IF coalesce(cardinality(solo_capacidad), 0) <> coalesce(cardinality(solo_programa), 0) THEN
    RAISE EXCEPTION 'Cada capacidad por programa necesita su programa' USING ERRCODE = '22023';
  END IF;
  SELECT c INTO desconocida FROM unnest(capacidades || coalesce(solo_capacidad, '{}')) AS c
  WHERE c IS NULL OR c <> ALL (ARRAY['acceso_total', 've_equipo', 'deals_todos', 'tablero', 'deals_propios', 'estudiantes',
    'personas', 'administra', 'usuarios_global', 'usuarios_limitado', 'pauta', 'contenido', 'sin_limite', 'lee_programa',
    'ficha_de_lead'])
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Capacidad de lectura desconocida: %', desconocida USING ERRCODE = '22023';
  END IF;
  INSERT INTO mcp_lectura.alcance (txid, programa_id, persona, ve_equipo, acceso_total, deals_todos, tablero, deals_propios,
    estudiantes, personas, administra, usuarios_global, usuarios_limitado, pauta, contenido, sin_limite, lee_programa, ficha_de_lead)
  SELECT txid_current(), p, p_persona, 've_equipo' = ANY (cs), 'acceso_total' = ANY (cs), 'deals_todos' = ANY (cs),
    'tablero' = ANY (cs), 'deals_propios' = ANY (cs), 'estudiantes' = ANY (cs), 'personas' = ANY (cs), 'administra' = ANY (cs),
    'usuarios_global' = ANY (cs), 'usuarios_limitado' = ANY (cs), 'pauta' = ANY (cs), 'contenido' = ANY (cs),
    'sin_limite' = ANY (cs), 'lee_programa' = ANY (cs), 'ficha_de_lead' = ANY (cs)
  FROM (
    SELECT p, capacidades || ARRAY(SELECT e.c FROM unnest(solo_capacidad, solo_programa) AS e(c, q) WHERE e.q = p) AS cs
    FROM (SELECT '00000000-0000-0000-0000-000000000000'::uuid AS p
      UNION SELECT q FROM unnest(programas) AS q WHERE q IS NOT NULL) AS programas_del_alcance
  ) AS con_capacidades;
END $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION mcp_lectura.fijar_alcance(uuid[], uuid, text[], text[], uuid[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION mcp_lectura.fijar_alcance(uuid[], uuid, text[], text[], uuid[]) TO mcp_lectura_login;--> statement-breakpoint
-- La firma vieja, hasta que el deploy nuevo esté vivo y una migración aparte la borre.
CREATE OR REPLACE FUNCTION mcp_lectura.fijar_alcance(programas uuid[], p_ve_equipo boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM mcp_lectura.fijar_alcance(programas, NULL::uuid,
    ARRAY['tablero', 'personas', 'pauta', 'lee_programa'] || CASE WHEN p_ve_equipo THEN ARRAY['ve_equipo'] ELSE ARRAY[]::text[] END);
END $$;
