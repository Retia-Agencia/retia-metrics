-- ADR 0135: el alcance suma la persona y sus capacidades de lectura (`lib/auth/lectura.ts`), y
-- las vistas de hechos filtran con ellas. Se aplica ANTES del deploy: el código vivo sigue llamando a la firma de dos
-- argumentos, que pasa a fijar justo lo que gerencia y pauta leían (programa entero, equipo según `ve_equipo`). Las
-- columnas de las vistas no cambian, solo su WHERE. Enums comparados como texto (ver la 0152).
SET lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE mcp_lectura.alcance
  ADD COLUMN persona uuid,
  ADD COLUMN acceso_total boolean NOT NULL DEFAULT false,
  ADD COLUMN deals_todos boolean NOT NULL DEFAULT false,
  ADD COLUMN tablero boolean NOT NULL DEFAULT false,
  ADD COLUMN deals_propios boolean NOT NULL DEFAULT false,
  ADD COLUMN estudiantes boolean NOT NULL DEFAULT false,
  ADD COLUMN personas boolean NOT NULL DEFAULT false,
  ADD COLUMN administra boolean NOT NULL DEFAULT false,
  ADD COLUMN usuarios_global boolean NOT NULL DEFAULT false,
  ADD COLUMN usuarios_limitado boolean NOT NULL DEFAULT false,
  ADD COLUMN pauta boolean NOT NULL DEFAULT false,
  ADD COLUMN contenido boolean NOT NULL DEFAULT false,
  ADD COLUMN sin_limite boolean NOT NULL DEFAULT false;--> statement-breakpoint
CREATE FUNCTION mcp_lectura.fijar_alcance(programas uuid[], p_persona uuid, capacidades text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE desconocida text;
BEGIN
  IF EXISTS (SELECT 1 FROM mcp_lectura.alcance WHERE txid = txid_current()) THEN
    RAISE EXCEPTION 'El alcance de esta transaccion ya esta fijado' USING ERRCODE = '42501';
  END IF;
  SELECT c INTO desconocida FROM unnest(capacidades) AS c
  WHERE c IS NULL OR c <> ALL (ARRAY['acceso_total', 've_equipo', 'deals_todos', 'tablero', 'deals_propios', 'estudiantes',
    'personas', 'administra', 'usuarios_global', 'usuarios_limitado', 'pauta', 'contenido', 'sin_limite'])
  LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Capacidad de lectura desconocida: %', desconocida USING ERRCODE = '22023';
  END IF;
  INSERT INTO mcp_lectura.alcance (txid, programa_id, persona, ve_equipo, acceso_total, deals_todos, tablero, deals_propios,
    estudiantes, personas, administra, usuarios_global, usuarios_limitado, pauta, contenido, sin_limite)
  SELECT txid_current(), p, p_persona, 've_equipo' = ANY (capacidades), 'acceso_total' = ANY (capacidades),
    'deals_todos' = ANY (capacidades), 'tablero' = ANY (capacidades), 'deals_propios' = ANY (capacidades),
    'estudiantes' = ANY (capacidades), 'personas' = ANY (capacidades), 'administra' = ANY (capacidades),
    'usuarios_global' = ANY (capacidades), 'usuarios_limitado' = ANY (capacidades), 'pauta' = ANY (capacidades),
    'contenido' = ANY (capacidades), 'sin_limite' = ANY (capacidades)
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
    ARRAY['tablero', 'personas', 'pauta'] || CASE WHEN p_ve_equipo THEN ARRAY['ve_equipo'] ELSE ARRAY[]::text[] END);
END $$;--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.envios WITH (security_barrier = true) AS
SELECT d.id_del_envio, d.programa_id, d.programa, d.dia, d.semana, d.mes, d.area, d.canal, d.cuenta, d.tipo, d.campana, d.fuente_id,
  d.utm_source, d.utm_medium, d.utm_content, d.utm_term, d.categoria, d.id_del_lead, d.correo, d.nombre, d.es_primer_envio_del_correo
FROM crm_definicion.envios d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE al.personas;--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.leads WITH (security_barrier = true) AS
SELECT d.id_del_lead, d.programa_id, d.programa, d.correo, d.nombre, d.telefono, d.entrada, d.cuenta_como_lead,
  d.dia_primera_aplicacion, d.dia_de_entrada, d.num_aplicaciones, d.calificacion, d.puntaje, d.lead_quality, d.lead_value,
  CASE WHEN al.ve_equipo THEN d.traido_por END AS traido_por
FROM crm_definicion.leads d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE al.personas;--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.gasto WITH (security_barrier = true) AS
SELECT d.id_del_gasto, d.programa_id, d.programa, d.dia, d.semana, d.mes, d.moneda, d.monto, d.objeto_de_pauta, d.cuenta_meta,
  d.id_meta, d.objeto_nombre, d.nivel, d.impresiones, d.alcance, d.clics_enlace, d.vistas_landing, d.registros_meta, d.agendas_meta
FROM crm_definicion.gasto d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE al.pauta;--> statement-breakpoint
-- Deals, ventas y abonos: la regla `deal` de lib/queries/mcp-lectura/tablas.ts sobre el deal de la fila.
CREATE OR REPLACE VIEW mcp_lectura.deals WITH (security_barrier = true) AS
SELECT d.id_del_deal, d.id_del_lead, d.programa_id, d.programa, d.etapa, d.pendiente, d.etapa_vendida, d.cortesia, d.dia_de_creacion,
  CASE WHEN al.ve_equipo THEN d.dueno END AS dueno,
  CASE WHEN al.ve_equipo THEN d.dueno_nombre END AS dueno_nombre,
  d.cohorte_id, d.cohorte, d.valor_vendido_usd, d.fecha_limite_pago, d.correo, d.nombre, d.telefono
FROM crm_definicion.deals d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE al.deals_todos OR al.tablero OR (al.deals_propios AND (d.dueno = al.persona OR d.dueno IS NULL))
  OR (al.estudiantes AND d.etapa IN ('ganado_parcial', 'ganado_completo'));--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.ventas WITH (security_barrier = true) AS
SELECT d.id_del_deal, d.id_del_lead, d.programa_id, d.programa, d.dia, d.semana, d.mes, d.area, d.canal, d.cuenta,
  CASE WHEN al.ve_equipo THEN d.dueno END AS dueno,
  CASE WHEN al.ve_equipo THEN d.dueno_nombre END AS dueno_nombre,
  d.cohorte_id, d.cohorte, d.etapa, d.valor_vendido_usd, d.dia_de_venta, d.dia_de_etapa, d.correo, d.nombre
FROM crm_definicion.ventas d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE al.deals_todos OR al.tablero OR (al.deals_propios AND (d.dueno = al.persona OR d.dueno IS NULL))
  OR (al.estudiantes AND d.etapa IN ('ganado_parcial', 'ganado_completo'));--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.abonos WITH (security_barrier = true) AS
SELECT d.id_del_abono, d.id_del_deal, d.programa_id, d.programa, d.dia, d.semana, d.mes, d.moneda, d.monto, d.plataforma,
  CASE WHEN al.ve_equipo THEN d.registrado_por END AS registrado_por,
  CASE WHEN al.ve_equipo THEN d.registrado_por_nombre END AS registrado_por_nombre,
  CASE WHEN al.ve_equipo THEN d.dueno END AS dueno,
  CASE WHEN al.ve_equipo THEN d.dueno_nombre END AS dueno_nombre,
  d.cohorte_id, d.cohorte, d.etapa_del_deal, d.deal_vigente, d.correo, d.nombre
FROM crm_definicion.abonos d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE al.deals_todos OR al.tablero OR (al.deals_propios AND (d.dueno = al.persona OR d.dueno IS NULL))
  OR (al.estudiantes AND d.deal_vigente AND d.etapa_del_deal IN ('ganado_parcial', 'ganado_completo'));--> statement-breakpoint
-- Agendas y citas: la regla `llamada` (llamadaVisiblePara, deals sin dueño y sueltas del Inbox).
CREATE OR REPLACE VIEW mcp_lectura.agendas WITH (security_barrier = true) AS
SELECT d.id_de_la_llamada, d.id_del_deal, d.programa_id, d.programa, d.dia, d.semana, d.mes, d.hora, d.hora_minuto,
  d.area, d.canal, d.cuenta, d.utm_source, d.utm_medium, d.categoria, d.tiene_envio, d.universo_paid,
  CASE WHEN al.ve_equipo THEN d.dueno END AS dueno,
  CASE WHEN al.ve_equipo THEN d.dueno_nombre END AS dueno_nombre,
  d.cohorte_id, d.cohorte, d.etapa, d.resultado, d.correo, d.nombre
FROM crm_definicion.agendas d
JOIN public.calls c ON c.id = d.id_de_la_llamada
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE al.deals_todos OR al.tablero OR (al.deals_propios AND (d.dueno = al.persona OR c.closer_user_id = al.persona
  OR (d.id_del_deal IS NOT NULL AND d.dueno IS NULL) OR (c.deal_id IS NULL AND c.origen = 'calendly')));--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.citas WITH (security_barrier = true) AS
SELECT d.id_de_la_llamada, d.id_del_deal, d.programa_id, d.programa, d.dia, d.semana, d.mes, d.area, d.canal, d.cuenta, d.universo_paid,
  CASE WHEN al.ve_equipo THEN d.dueno END AS dueno,
  CASE WHEN al.ve_equipo THEN d.dueno_nombre END AS dueno_nombre,
  d.cohorte_id, d.cohorte, d.etapa, d.resultado, d.ocurrio, d.correo, d.nombre,
  d.confirmacion, d.confirmada_antes_de_la_hora, d.cuenta_en_citas, d.tipo
FROM crm_definicion.citas d
JOIN public.calls c ON c.id = d.id_de_la_llamada
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE al.deals_todos OR al.tablero OR (al.deals_propios AND (d.dueno = al.persona OR c.closer_user_id = al.persona
  OR (d.id_del_deal IS NOT NULL AND d.dueno IS NULL) OR (c.deal_id IS NULL AND c.origen = 'calendly')));
