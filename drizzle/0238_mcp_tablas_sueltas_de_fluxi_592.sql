-- ADR 0135: regenera mcp_tablas con `npm run mcp:tablas` porque una cita de Fluxi sin deal también se asigna a mano (592). No se edita a mano: se regenera.
SET lock_timeout = '5s';--> statement-breakpoint
DROP SCHEMA IF EXISTS mcp_tablas CASCADE;--> statement-breakpoint
CREATE SCHEMA mcp_tablas;--> statement-breakpoint
REVOKE ALL ON SCHEMA mcp_tablas FROM PUBLIC;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA mcp_tablas REVOKE ALL ON TABLES FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA mcp_tablas FROM %I', r);
    END IF;
  END LOOP;
END $$;--> statement-breakpoint
GRANT USAGE ON SCHEMA mcp_tablas TO mcp_lectura_login;--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.programas WITH (security_barrier = true) AS
SELECT p.id AS programa_id, p.slug AS programa, p.nombre AS nombre
FROM public.programs p
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = p.id;--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.envios WITH (security_barrier = true) AS
SELECT d.id_del_envio AS id_del_envio, d.programa_id AS programa_id, d.programa AS programa, d.dia AS dia, d.semana AS semana, d.mes AS mes, d.area AS area, d.canal AS canal, d.cuenta AS cuenta, d.tipo AS tipo, d.campana AS campana, d.fuente_id AS fuente_id, d.utm_source AS utm_source, d.utm_medium AS utm_medium, d.utm_content AS utm_content, d.utm_term AS utm_term, d.categoria AS categoria, d.id_del_lead AS id_del_lead, d.correo AS correo, d.nombre AS nombre, d.es_primer_envio_del_correo AS es_primer_envio_del_correo, d.utm_id AS utm_id, d.enviado_en AS enviado_en
FROM crm_definicion.envios d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE al.personas;--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.leads WITH (security_barrier = true) AS
SELECT d.id_del_lead AS id_del_lead, d.programa_id AS programa_id, d.programa AS programa, d.correo AS correo, d.nombre AS nombre, d.telefono AS telefono, d.entrada AS entrada, d.cuenta_como_lead AS cuenta_como_lead, d.dia_primera_aplicacion AS dia_primera_aplicacion, d.dia_de_entrada AS dia_de_entrada, d.num_aplicaciones AS num_aplicaciones, d.calificacion AS calificacion, d.puntaje AS puntaje, d.lead_quality AS lead_quality, d.lead_value AS lead_value, CASE WHEN al.ve_equipo THEN d.traido_por END AS traido_por
FROM crm_definicion.leads d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE al.personas;--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.gasto WITH (security_barrier = true) AS
SELECT d.id_del_gasto AS id_del_gasto, d.programa_id AS programa_id, d.programa AS programa, d.dia AS dia, d.semana AS semana, d.mes AS mes, d.moneda AS moneda, d.monto AS monto, d.objeto_de_pauta AS objeto_de_pauta, d.cuenta_meta AS cuenta_meta, d.id_meta AS id_meta, d.objeto_nombre AS objeto_nombre, d.nivel AS nivel, d.impresiones AS impresiones, d.alcance AS alcance, d.clics_enlace AS clics_enlace, d.vistas_landing AS vistas_landing, d.registros_meta AS registros_meta, d.agendas_meta AS agendas_meta
FROM crm_definicion.gasto d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE al.pauta;--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.deals WITH (security_barrier = true) AS
SELECT d.id_del_deal AS id_del_deal, d.id_del_lead AS id_del_lead, d.programa_id AS programa_id, d.programa AS programa, d.etapa AS etapa, d.pendiente AS pendiente, d.etapa_vendida AS etapa_vendida, d.cortesia AS cortesia, d.dia_de_creacion AS dia_de_creacion, CASE WHEN ((al.ve_equipo OR d.dueno = al.persona) OR (al.estudiantes AND TRUE AND d.etapa::text IN ('ganado_parcial', 'ganado_completo'))) THEN d.dueno END AS dueno, CASE WHEN ((al.ve_equipo OR d.dueno = al.persona) OR (al.estudiantes AND TRUE AND d.etapa::text IN ('ganado_parcial', 'ganado_completo'))) THEN d.dueno_nombre END AS dueno_nombre, d.cohorte_id AS cohorte_id, d.cohorte AS cohorte, d.valor_vendido_usd AS valor_vendido_usd, d.fecha_limite_pago AS fecha_limite_pago, d.correo AS correo, d.nombre AS nombre, d.telefono AS telefono
FROM crm_definicion.deals d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE (al.deals_todos OR al.tablero OR (al.deals_propios AND (d.dueno = al.persona OR d.dueno IS NULL)) OR (al.estudiantes AND TRUE AND d.etapa::text IN ('ganado_parcial', 'ganado_completo')));--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.ventas WITH (security_barrier = true) AS
SELECT d.id_del_deal AS id_del_deal, d.id_del_lead AS id_del_lead, d.programa_id AS programa_id, d.programa AS programa, d.dia AS dia, d.semana AS semana, d.mes AS mes, d.area AS area, d.canal AS canal, d.cuenta AS cuenta, CASE WHEN ((al.ve_equipo OR d.dueno = al.persona) OR (al.estudiantes AND TRUE AND d.etapa::text IN ('ganado_parcial', 'ganado_completo'))) THEN d.dueno END AS dueno, CASE WHEN ((al.ve_equipo OR d.dueno = al.persona) OR (al.estudiantes AND TRUE AND d.etapa::text IN ('ganado_parcial', 'ganado_completo'))) THEN d.dueno_nombre END AS dueno_nombre, d.cohorte_id AS cohorte_id, d.cohorte AS cohorte, d.etapa AS etapa, d.valor_vendido_usd AS valor_vendido_usd, d.dia_de_venta AS dia_de_venta, d.dia_de_etapa AS dia_de_etapa, d.correo AS correo, d.nombre AS nombre, d.campana AS campana, d.utm_content AS utm_content, d.utm_term AS utm_term
FROM crm_definicion.ventas d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE (al.deals_todos OR al.tablero OR (al.deals_propios AND (d.dueno = al.persona OR d.dueno IS NULL)) OR (al.estudiantes AND TRUE AND d.etapa::text IN ('ganado_parcial', 'ganado_completo')));--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.abonos WITH (security_barrier = true) AS
SELECT d.id_del_abono AS id_del_abono, d.id_del_deal AS id_del_deal, d.programa_id AS programa_id, d.programa AS programa, d.dia AS dia, d.semana AS semana, d.mes AS mes, d.moneda AS moneda, d.monto AS monto, d.plataforma AS plataforma, CASE WHEN (al.ve_equipo OR d.dueno = al.persona) THEN d.registrado_por END AS registrado_por, CASE WHEN (al.ve_equipo OR d.dueno = al.persona) THEN d.registrado_por_nombre END AS registrado_por_nombre, CASE WHEN ((al.ve_equipo OR d.dueno = al.persona) OR (al.estudiantes AND d.deal_vigente AND d.etapa_del_deal::text IN ('ganado_parcial', 'ganado_completo'))) THEN d.dueno END AS dueno, CASE WHEN ((al.ve_equipo OR d.dueno = al.persona) OR (al.estudiantes AND d.deal_vigente AND d.etapa_del_deal::text IN ('ganado_parcial', 'ganado_completo'))) THEN d.dueno_nombre END AS dueno_nombre, d.cohorte_id AS cohorte_id, d.cohorte AS cohorte, d.etapa_del_deal AS etapa_del_deal, d.deal_vigente AS deal_vigente, d.correo AS correo, d.nombre AS nombre
FROM crm_definicion.abonos d
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE (al.deals_todos OR al.tablero OR (al.deals_propios AND (d.dueno = al.persona OR d.dueno IS NULL)) OR (al.estudiantes AND d.deal_vigente AND d.etapa_del_deal::text IN ('ganado_parcial', 'ganado_completo')));--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.agendas WITH (security_barrier = true) AS
SELECT d.id_de_la_llamada AS id_de_la_llamada, d.id_del_deal AS id_del_deal, d.programa_id AS programa_id, d.programa AS programa, d.dia AS dia, d.semana AS semana, d.mes AS mes, d.hora AS hora, d.hora_minuto AS hora_minuto, d.area AS area, d.canal AS canal, d.cuenta AS cuenta, d.utm_source AS utm_source, d.utm_medium AS utm_medium, d.categoria AS categoria, d.tiene_envio AS tiene_envio, d.universo_paid AS universo_paid, CASE WHEN (al.ve_equipo OR (d.dueno = al.persona OR c.closer_user_id = al.persona)) THEN d.dueno END AS dueno, CASE WHEN (al.ve_equipo OR (d.dueno = al.persona OR c.closer_user_id = al.persona)) THEN d.dueno_nombre END AS dueno_nombre, d.cohorte_id AS cohorte_id, d.cohorte AS cohorte, d.etapa AS etapa, d.resultado AS resultado, d.correo AS correo, d.nombre AS nombre, d.campana AS campana, d.utm_content AS utm_content, d.utm_term AS utm_term
FROM crm_definicion.agendas d
JOIN public.calls c ON c.id = d.id_de_la_llamada
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE (al.deals_todos OR al.tablero OR (al.deals_propios AND (d.dueno = al.persona OR c.closer_user_id = al.persona OR (d.id_del_deal IS NOT NULL AND d.dueno IS NULL) OR (c.deal_id IS NULL AND c.origen = ANY (ARRAY['calendly', 'fluxi'])))));--> statement-breakpoint
CREATE OR REPLACE VIEW mcp_lectura.citas WITH (security_barrier = true) AS
SELECT d.id_de_la_llamada AS id_de_la_llamada, d.id_del_deal AS id_del_deal, d.programa_id AS programa_id, d.programa AS programa, d.dia AS dia, d.semana AS semana, d.mes AS mes, d.area AS area, d.canal AS canal, d.cuenta AS cuenta, d.universo_paid AS universo_paid, CASE WHEN (al.ve_equipo OR (d.dueno = al.persona OR c.closer_user_id = al.persona)) THEN d.dueno END AS dueno, CASE WHEN (al.ve_equipo OR (d.dueno = al.persona OR c.closer_user_id = al.persona)) THEN d.dueno_nombre END AS dueno_nombre, d.cohorte_id AS cohorte_id, d.cohorte AS cohorte, d.etapa AS etapa, d.resultado AS resultado, d.ocurrio AS ocurrio, d.correo AS correo, d.nombre AS nombre, d.confirmacion AS confirmacion, d.confirmada_antes_de_la_hora AS confirmada_antes_de_la_hora, d.cuenta_en_citas AS cuenta_en_citas, d.tipo AS tipo
FROM crm_definicion.citas d
JOIN public.calls c ON c.id = d.id_de_la_llamada
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.programa_id
WHERE (al.deals_todos OR al.tablero OR (al.deals_propios AND (d.dueno = al.persona OR c.closer_user_id = al.persona OR (d.id_del_deal IS NOT NULL AND d.dueno IS NULL) OR (c.deal_id IS NULL AND c.origen = ANY (ARRAY['calendly', 'fluxi'])))));--> statement-breakpoint
CREATE VIEW mcp_tablas.compras_pasarela WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."integracion_id", t."sobre_id", t."proveedor", t."transaccion", t."evento", t."estado", t."motivo_revision", t."codigo_oferta", t."enlace_pago_id", t."sku_id", t."cohort_id", t."monto", t."moneda", t."correo", t."telefono", t."nombre", t."lead_id", t."emparejada_por", t."nota_sistema", t."asignada_por_user_id", t."aprobada_en", t."created_at", t."updated_at"
FROM public.compras_pasarela t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.administra;--> statement-breakpoint
CREATE VIEW mcp_tablas.deals WITH (security_barrier = true) AS
SELECT t."id", t."lead_id", t."program_id", t."cohort_id", CASE WHEN ((al.ve_equipo OR t.owner_user_id = al.persona) OR (al.estudiantes AND t.anulado_en IS NULL AND t.etapa::text IN ('ganado_parcial', 'ganado_completo'))) THEN t."owner_user_id" END AS "owner_user_id", t."venta_directa_en", t."owner_novedad_en", t."handoff_en", t."etapa", t."pendiente", CASE WHEN (al.ve_equipo OR t.owner_user_id = al.persona) THEN t."acuerdo_pago" END AS "acuerdo_pago", t."fecha_limite_pago", t."fecha_seguimiento", t."motivo_id", t."submission_origen_id", t."onboarded_at", t."valor_vendido_usd", t."cortesia", CASE WHEN (al.ve_equipo OR t.owner_user_id = al.persona) THEN t."creado_por" END AS "creado_por", t."anulado_en", CASE WHEN (al.ve_equipo OR t.owner_user_id = al.persona) THEN t."anulado_por" END AS "anulado_por", CASE WHEN (al.ve_equipo OR t.owner_user_id = al.persona) THEN t."motivo_anulacion" END AS "motivo_anulacion", t."huella_migracion", t."created_at", t."updated_at"
FROM public.deals t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE (al.deals_todos OR al.tablero OR (al.deals_propios AND (t.owner_user_id = al.persona OR t.owner_user_id IS NULL)) OR (al.estudiantes AND t.anulado_en IS NULL AND t.etapa::text IN ('ganado_parcial', 'ganado_completo')));--> statement-breakpoint
CREATE VIEW mcp_tablas.calls WITH (security_barrier = true) AS
SELECT t."id", t."deal_id", t."program_id", CASE WHEN (al.ve_equipo OR (d.owner_user_id = al.persona OR t.closer_user_id = al.persona)) THEN t."setter_user_id" END AS "setter_user_id", CASE WHEN (al.ve_equipo OR (d.owner_user_id = al.persona OR t.closer_user_id = al.persona)) THEN t."closer_user_id" END AS "closer_user_id", CASE WHEN (al.ve_equipo OR (d.owner_user_id = al.persona OR t.closer_user_id = al.persona)) THEN t."link_calendly" END AS "link_calendly", CASE WHEN (al.ve_equipo OR (d.owner_user_id = al.persona OR t.closer_user_id = al.persona)) THEN t."link_grain" END AS "link_grain", CASE WHEN (al.ve_equipo OR (d.owner_user_id = al.persona OR t.closer_user_id = al.persona)) THEN t."calendly_host_email" END AS "calendly_host_email", t."email_lead", t."fecha_agenda", t."fecha_llamada", t."resultado", t."confirmacion", t."confirmacion_en", t."fecha_seguimiento", t."motivo_id", CASE WHEN (al.ve_equipo OR (d.owner_user_id = al.persona OR t.closer_user_id = al.persona)) THEN t."notas" END AS "notas", t."origen", t."huella_fila", CASE WHEN ((al.ve_equipo AND al.deals_propios) OR (d.owner_user_id = al.persona OR t.closer_user_id = al.persona)) THEN t."raw" END AS "raw", t."anulado_en", CASE WHEN (al.ve_equipo OR (d.owner_user_id = al.persona OR t.closer_user_id = al.persona)) THEN t."anulado_por" END AS "anulado_por", CASE WHEN (al.ve_equipo OR (d.owner_user_id = al.persona OR t.closer_user_id = al.persona)) THEN t."motivo_anulacion" END AS "motivo_anulacion", t."created_at"
FROM public.calls t
LEFT JOIN public.deals d ON d.id = t.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE (al.deals_todos OR al.tablero OR (al.deals_propios AND (d.owner_user_id = al.persona OR t.closer_user_id = al.persona OR (d.id IS NOT NULL AND d.owner_user_id IS NULL) OR (t.deal_id IS NULL AND t.origen = ANY (ARRAY['calendly', 'fluxi'])))));--> statement-breakpoint
CREATE VIEW mcp_tablas.abonos WITH (security_barrier = true) AS
SELECT t."id", t."deal_id", t."linea_id", t."program_id", t."fecha", t."monto", t."moneda", t."monto_cop", t."plataforma_id", t."enlace_pago_id", CASE WHEN (((al.ve_equipo AND al.deals_propios) OR d.owner_user_id = al.persona) OR (al.estudiantes AND d.anulado_en IS NULL AND d.etapa::text IN ('ganado_parcial', 'ganado_completo'))) THEN t."comprobante_url" END AS "comprobante_url", CASE WHEN (((al.ve_equipo AND al.deals_propios) OR d.owner_user_id = al.persona) OR (al.estudiantes AND d.anulado_en IS NULL AND d.etapa::text IN ('ganado_parcial', 'ganado_completo'))) THEN t."comprobante_archivo_id" END AS "comprobante_archivo_id", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."registrado_por_user_id" END AS "registrado_por_user_id", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."closer_id" END AS "closer_id", t."origen", t."referencia_externa", CASE WHEN ((al.ve_equipo OR d.owner_user_id = al.persona) OR (al.estudiantes AND d.anulado_en IS NULL AND d.etapa::text IN ('ganado_parcial', 'ganado_completo'))) THEN t."nota" END AS "nota", t."anulado_en", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."anulado_por" END AS "anulado_por", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."motivo_anulacion" END AS "motivo_anulacion", t."huella_migracion", t."created_at"
FROM public.abonos t
JOIN public.deals d ON d.id = t.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE (al.deals_todos OR al.tablero OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)) OR (al.estudiantes AND d.anulado_en IS NULL AND d.etapa::text IN ('ganado_parcial', 'ganado_completo')));--> statement-breakpoint
CREATE VIEW mcp_tablas.devoluciones WITH (security_barrier = true) AS
SELECT t."id", t."deal_id", t."linea_id", t."program_id", t."fecha", t."monto", t."moneda", t."monto_cop", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."motivo" END AS "motivo", CASE WHEN (((al.ve_equipo AND al.deals_propios) OR d.owner_user_id = al.persona) OR (al.estudiantes AND d.anulado_en IS NULL AND d.etapa::text IN ('ganado_parcial', 'ganado_completo'))) THEN t."comprobante_url" END AS "comprobante_url", CASE WHEN (((al.ve_equipo AND al.deals_propios) OR d.owner_user_id = al.persona) OR (al.estudiantes AND d.anulado_en IS NULL AND d.etapa::text IN ('ganado_parcial', 'ganado_completo'))) THEN t."comprobante_archivo_id" END AS "comprobante_archivo_id", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."registrado_por_user_id" END AS "registrado_por_user_id", t."anulado_en", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."anulado_por" END AS "anulado_por", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."motivo_anulacion" END AS "motivo_anulacion", t."created_at"
FROM public.devoluciones t
JOIN public.deals d ON d.id = t.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE (al.deals_todos OR al.tablero OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)) OR (al.estudiantes AND d.anulado_en IS NULL AND d.etapa::text IN ('ganado_parcial', 'ganado_completo')));--> statement-breakpoint
CREATE VIEW mcp_tablas.submissions WITH (security_barrier = true) AS
SELECT t."id", t."lead_id", t."source_id", t."token", t."es_parcial", t."fecha_envio", t."utm_source", t."utm_medium", t."utm_campaign", t."nombre", t."utm_id", t."utm_term", t."utm_content", t."calificacion", t."puntaje", t."lead_quality", t."lead_value", t."respuestas", t."calendly_invitado_uuid", t."respuestas_utm", t."created_at"
FROM public.submissions t
JOIN public.sources so ON so.id = t.source_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = so.program_id
WHERE al.personas;--> statement-breakpoint
CREATE VIEW mcp_tablas.leads WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."email_normalizado", t."nombre", t."telefono", CASE WHEN (al.ficha_de_lead AND (al.deals_propios OR al.estudiantes)) THEN t."cedula" END AS "cedula", t."fecha_primera_aplicacion", t."fecha_ultima_aplicacion", t."num_aplicaciones", t."entrada", t."calificacion", t."puntaje", t."lead_quality", t."lead_value", CASE WHEN al.ve_equipo THEN t."traido_por_user_id" END AS "traido_por_user_id", t."created_at", t."updated_at"
FROM public.leads t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.personas;--> statement-breakpoint
CREATE VIEW mcp_tablas.archivos WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."ruta", t."tipo_mime", t."bytes", t."sha256", t."estado", CASE WHEN al.ve_equipo THEN t."subido_por_user_id" END AS "subido_por_user_id", t."created_at", t."confirmado_en", t."drive_file_id", t."respaldado_en"
FROM public.archivos t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE EXISTS (SELECT 1 FROM public.abonos ab JOIN public.deals d ON d.id = ab.deal_id
  WHERE ab.comprobante_archivo_id = t.id AND ((al.deals_propios AND (al.deals_todos OR d.owner_user_id = al.persona OR d.owner_user_id IS NULL)) OR (al.estudiantes AND d.anulado_en IS NULL AND d.etapa::text IN ('ganado_parcial', 'ganado_completo'))));--> statement-breakpoint
CREATE VIEW mcp_tablas.lead_anexos WITH (security_barrier = true) AS
SELECT t."id", t."lead_id", t."program_id", CASE WHEN (al.ficha_de_lead AND (al.deals_propios OR al.estudiantes)) THEN t."nota" END AS "nota", CASE WHEN (al.ficha_de_lead AND (al.deals_propios OR al.estudiantes)) THEN t."archivo_id" END AS "archivo_id", CASE WHEN (al.ficha_de_lead AND (al.deals_propios OR al.estudiantes)) THEN t."nombre_archivo" END AS "nombre_archivo", CASE WHEN (al.ficha_de_lead AND (al.deals_propios OR al.estudiantes)) THEN t."creado_por" END AS "creado_por", t."created_at", t."anulado_en", CASE WHEN (al.ficha_de_lead AND (al.deals_propios OR al.estudiantes)) THEN t."anulado_por" END AS "anulado_por"
FROM public.lead_anexos t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.personas;--> statement-breakpoint
CREATE VIEW mcp_tablas.deal_actividades WITH (security_barrier = true) AS
SELECT t."id", t."deal_id", t."tipo", t."canal", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."user_id" END AS "user_id", t."fecha", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."nota" END AS "nota", t."proximo_contacto", t."pendiente_puesto", t."anulado_en", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."anulado_por" END AS "anulado_por", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."motivo_anulacion" END AS "motivo_anulacion"
FROM public.deal_actividades t
JOIN public.deals d ON d.id = t.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE (al.deals_todos OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)));--> statement-breakpoint
CREATE VIEW mcp_tablas.deal_etapa_historial WITH (security_barrier = true) AS
SELECT t."id", t."deal_id", t."de", t."a", t."pendiente_de", t."pendiente_a", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."user_id" END AS "user_id", t."motivo_id", t."reversion_id", t."origen", t."fecha"
FROM public.deal_etapa_historial t
JOIN public.deals d ON d.id = t.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE (al.deals_todos OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)));--> statement-breakpoint
CREATE VIEW mcp_tablas.deal_lineas WITH (security_barrier = true) AS
SELECT t."id", t."deal_id", t."program_id", t."sku_id", t."precio_lista_usd", t."valor_vendido_usd", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."asignada_por" END AS "asignada_por", t."asignada_en", t."anulada_en", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."anulada_por" END AS "anulada_por"
FROM public.deal_lineas t
JOIN public.deals d ON d.id = t.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE (al.deals_todos OR al.tablero OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)) OR (al.estudiantes AND d.anulado_en IS NULL AND d.etapa::text IN ('ganado_parcial', 'ganado_completo')));--> statement-breakpoint
CREATE VIEW mcp_tablas.lead_contactos WITH (security_barrier = true) AS
SELECT t."id", t."lead_id", t."program_id", t."tipo", t."valor", t."submission_id", t."es_principal", t."confirmado", t."created_at"
FROM public.lead_contactos t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.personas;--> statement-breakpoint
CREATE VIEW mcp_tablas.notificaciones_calendly WITH (security_barrier = true) AS
SELECT t."id", CASE WHEN (al.ve_equipo OR t.user_id = al.persona) THEN t."user_id" END AS "user_id", t."program_id", t."deal_id", t."call_id", t."tipo", t."clave_evento", t."leida_en", t."created_at"
FROM public.notificaciones_calendly t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE (al.administra OR t.user_id = al.persona);--> statement-breakpoint
CREATE VIEW mcp_tablas.transcripciones_llamada WITH (security_barrier = true) AS
SELECT t."id", t."call_id", CASE WHEN (al.ve_equipo OR (d.owner_user_id = al.persona OR c.closer_user_id = al.persona)) THEN t."link_leido" END AS "link_leido", CASE WHEN ((al.ve_equipo AND al.deals_propios) OR (d.owner_user_id = al.persona OR c.closer_user_id = al.persona)) THEN t."crudo" END AS "crudo", t."leido_en", CASE WHEN (al.ve_equipo OR (d.owner_user_id = al.persona OR c.closer_user_id = al.persona)) THEN t."error" END AS "error", t."intentos", t."ultimo_intento_en", t."created_at"
FROM public.transcripciones_llamada t
JOIN public.calls c ON c.id = t.call_id
LEFT JOIN public.deals d ON d.id = c.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = c.program_id
WHERE (al.deals_todos OR (al.deals_propios AND (d.owner_user_id = al.persona OR c.closer_user_id = al.persona OR (d.id IS NOT NULL AND d.owner_user_id IS NULL))));--> statement-breakpoint
CREATE VIEW mcp_tablas.cuotas_pactadas WITH (security_barrier = true) AS
SELECT t."id", t."deal_id", t."numero", t."monto", t."moneda", t."fecha_pactada", t."abono_id", t."created_at"
FROM public.cuotas_pactadas t
JOIN public.deals d ON d.id = t.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE (al.deals_todos OR al.tablero OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)) OR (al.estudiantes AND d.anulado_en IS NULL AND d.etapa::text IN ('ganado_parcial', 'ganado_completo')));--> statement-breakpoint
CREATE VIEW mcp_tablas.sources WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."nombre", t."tipo", t."sheet_id", t."tab", t."rango", t."mapeo_columnas", t."tz_fechas", t."estado", t."proveedor", t."umbral_sin_respuesta_horas", t."umbral_muerta_horas", t."url_publica", t."principal", t."ultima_sync", t."activo", t."orden"
FROM public.sources t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.administra;--> statement-breakpoint
CREATE VIEW mcp_tablas.skus WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."nombre", t."slug", t."cohort_id", t."codigo", t."precio_lista_usd", CASE WHEN al.lee_programa THEN t."cuenta_como_cupo" END AS "cuenta_como_cupo", t."predeterminado", CASE WHEN (al.ve_equipo AND al.lee_programa) THEN t."paga_comision" END AS "paga_comision", CASE WHEN al.lee_programa THEN t."fecha_inicio_ventas" END AS "fecha_inicio_ventas", CASE WHEN al.lee_programa THEN t."fecha_cierre_ventas" END AS "fecha_cierre_ventas", CASE WHEN al.lee_programa THEN t."fecha_inicio_clases" END AS "fecha_inicio_clases", CASE WHEN al.lee_programa THEN t."meta_cupos" END AS "meta_cupos", t."activo", t."created_at", t."updated_at"
FROM public.skus t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE true;--> statement-breakpoint
CREATE VIEW mcp_tablas.programs WITH (security_barrier = true) AS
SELECT t."id", t."slug", t."nombre", CASE WHEN al.lee_programa THEN t."corte_pago_rapido_dias" END AS "corte_pago_rapido_dias", CASE WHEN al.lee_programa THEN t."web_url" END AS "web_url", CASE WHEN al.lee_programa THEN t."calendly_url" END AS "calendly_url", CASE WHEN al.lee_programa THEN t."calendly_event_type" END AS "calendly_event_type", CASE WHEN al.lee_programa THEN t."calendly_org_compartida" END AS "calendly_org_compartida", CASE WHEN al.lee_programa THEN t."muestra_minima_conversion" END AS "muestra_minima_conversion", CASE WHEN al.lee_programa THEN t."exige_cedula" END AS "exige_cedula", CASE WHEN al.lee_programa THEN t."fluxi_rule_key" END AS "fluxi_rule_key", CASE WHEN al.lee_programa THEN t."dias_para_madurar" END AS "dias_para_madurar", CASE WHEN al.lee_programa THEN t."plantilla_lead" END AS "plantilla_lead", CASE WHEN al.lee_programa THEN t."dias_sin_actividad" END AS "dias_sin_actividad", t."activo", CASE WHEN al.lee_programa THEN t."meta_leads_dia" END AS "meta_leads_dia"
FROM public.programs t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.id
WHERE true;--> statement-breakpoint
CREATE VIEW mcp_tablas.enlaces_pago WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."plataforma_id", t."nombre", t."monto", t."moneda", t."url", t."vigente", t."reemplaza_a", t."sku_id", t."activo", t."created_at"
FROM public.enlaces_pago t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE true;--> statement-breakpoint
CREATE VIEW mcp_tablas.integraciones WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."tipo", t."config", t."probada_en", t."actualizada_por_user_id", t."created_at", t."updated_at"
FROM public.integraciones t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.administra;--> statement-breakpoint
CREATE VIEW mcp_tablas.pushes WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."nombre", t."activo", t."momento", t."minutos", t."dias", t."hora", t."dias_semana_cita", t."confirmacion", t."resultados", t."freno_horas", t."created_at"
FROM public.pushes t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.administra;--> statement-breakpoint
CREATE VIEW mcp_tablas.push_plantillas WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."push_id", t."version", t."cuerpo", t."archivo_id", t."botones", t."waba_id", t."nombre_meta", t."plantilla_meta_id", t."estado", t."motivo", t."categoria", t."consultada_en", t."vigente", t."aprobada_en", t."created_at"
FROM public.push_plantillas t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.administra;--> statement-breakpoint
CREATE VIEW mcp_tablas.objetivos WITH (security_barrier = true) AS
SELECT t."id", t."cohort_id", t."area", t."metrica", t."meta", t."aceptable", t."moneda", t."activo", t."created_at"
FROM public.objetivos t
JOIN public.cohorts co ON co.id = t.cohort_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = co.program_id
WHERE al.pauta;--> statement-breakpoint
CREATE VIEW mcp_tablas.plan_inversion WITH (security_barrier = true) AS
SELECT t."id", t."cuenta_id", t."program_id", t."desde", t."hasta", t."monto_diario", t."moneda", t."activo", t."created_at"
FROM public.plan_inversion t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.pauta;--> statement-breakpoint
CREATE VIEW mcp_tablas.recursos WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."titulo", t."url", t."vigente", t."reemplaza_a", t."activo", t."created_at"
FROM public.recursos t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(t.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.deals_propios OR al.estudiantes OR al.pauta OR al.contenido);--> statement-breakpoint
CREATE VIEW mcp_tablas.reportes_whatsapp WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."activo", t."horas", t."hora_cierre", t."metricas", t."destino", t."created_at"
FROM public.reportes_whatsapp t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.administra;--> statement-breakpoint
CREATE VIEW mcp_tablas.reglas_comision WITH (security_barrier = true) AS
SELECT t."id", t."program_id", CASE WHEN (al.ve_equipo OR t.user_id = al.persona) THEN t."user_id" END AS "user_id", t."vigente_desde", t."porcentaje", t."fijo_mensual", t."fijo_moneda", CASE WHEN (al.ve_equipo OR t.user_id = al.persona) THEN t."creado_por" END AS "creado_por", t."created_at"
FROM public.reglas_comision t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE (al.administra OR t.user_id = al.persona);--> statement-breakpoint
CREATE VIEW mcp_tablas.umbrales_alerta WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."metrica", t."aceptable", t."dias_seguidos", t."activo", t."created_at"
FROM public.umbrales_alerta t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.pauta;--> statement-breakpoint
CREATE VIEW mcp_tablas.cohorts WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."codigo", CASE WHEN al.lee_programa THEN t."fecha_inicio_ventas" END AS "fecha_inicio_ventas", CASE WHEN al.lee_programa THEN t."fecha_cierre_ventas" END AS "fecha_cierre_ventas", CASE WHEN al.lee_programa THEN t."notas" END AS "notas"
FROM public.cohorts t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE true;--> statement-breakpoint
CREATE VIEW mcp_tablas.motivos WITH (security_barrier = true) AS
SELECT t."id", t."nombre", t."tipo", t."pide_texto", t."activo", t."created_at"
FROM public.motivos t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE true;--> statement-breakpoint
CREATE VIEW mcp_tablas.cierres_de_ventas_whatsapp WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."activo", t."destino", t."created_at"
FROM public.cierres_de_ventas_whatsapp t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.administra;--> statement-breakpoint
CREATE VIEW mcp_tablas.plataformas_pago WITH (security_barrier = true) AS
SELECT t."id", t."nombre", t."activo", t."created_at"
FROM public.plataformas_pago t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE (al.administra OR EXISTS (SELECT 1 FROM public.plataformas_programa pp
  JOIN mcp_lectura.alcance a2 ON a2.txid = txid_current() AND a2.programa_id = pp.program_id WHERE pp.plataforma_id = t.id));--> statement-breakpoint
CREATE VIEW mcp_tablas.plataformas_programa WITH (security_barrier = true) AS
SELECT t."id", t."plataforma_id", t."program_id", t."created_at"
FROM public.plataformas_programa t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE true;--> statement-breakpoint
CREATE VIEW mcp_tablas.tipos_pieza WITH (security_barrier = true) AS
SELECT t."id", t."nombre", t."parte_utm", t."clase", t."activo", t."created_at"
FROM public.tipos_pieza t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.contenido;--> statement-breakpoint
CREATE VIEW mcp_tablas.eventos_meta WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."deal_id", t."evento", t."estado", t."razon", t."event_id", t."event_time", t."valor", t."moneda", t."intentos", t."proximo_intento_en", t."ultimo_error", t."enviado_en", t."llevo_fbc", t."created_at", t."updated_at"
FROM public.eventos_meta t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.acceso_total;--> statement-breakpoint
CREATE VIEW mcp_tablas.gasto_pauta WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."fecha", t."monto", t."moneda", t."agendas_meta", t."registros_meta", t."impresiones", t."alcance", t."clics_enlace", t."vistas_landing", t."origen", t."pauta_objeto_id", t."area", t."created_at", t."actualizado_en"
FROM public.gasto_pauta t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.pauta;--> statement-breakpoint
CREATE VIEW mcp_tablas.pauta_objetos WITH (security_barrier = true) AS
SELECT t."id", t."cuenta_id", t."program_id", t."id_meta", t."nivel", t."padre_id_meta", t."nombre", t."estado", t."objetivo", t."proposito", t."evento_optimizacion", t."formato", t."url_tags", t."actualizado_en"
FROM public.pauta_objetos t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.pauta;--> statement-breakpoint
CREATE VIEW mcp_tablas.proyecciones_roas WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."dia", t."desde", t."hasta", t."gasto_usd", t."vendido_usd", t."roas_a_hoy", t."roas_proyectado", t."motivo", t."citas_pendientes", t."ultima_cita_en", t."supuestos", t."creada_en"
FROM public.proyecciones_roas t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.pauta;--> statement-breakpoint
CREATE VIEW mcp_tablas.cuentas_publicitarias WITH (security_barrier = true) AS
SELECT t."id", t."id_meta", t."program_id", t."nombre", t."moneda", t."zona_horaria", t."activo", t."sincronizada_ok_en", t."error_de_sincronizacion_en", t."error_de_sincronizacion", t."created_at"
FROM public.cuentas_publicitarias t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.pauta;--> statement-breakpoint
CREATE VIEW mcp_tablas.fotos_pauta WITH (security_barrier = true) AS
SELECT t."id", t."tomada_en", t."fecha", t."program_id", t."campana_id", t."gasto", t."moneda", t."agendas_meta", t."registros_meta"
FROM public.fotos_pauta t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.pauta;--> statement-breakpoint
CREATE VIEW mcp_tablas.pauta_sincronizaciones WITH (security_barrier = true) AS
SELECT t."id", t."inicio", t."fin", t."estado", t."disparada_por", t."desde", t."hasta", t."filas", t."error"
FROM public.pauta_sincronizaciones t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.acceso_total;--> statement-breakpoint
CREATE VIEW mcp_tablas.cuadres_pauta WITH (security_barrier = true) AS
SELECT t."id", t."cuenta_id", t."fecha", t."gasto_meta", t."gasto_crm", t."revisado_en"
FROM public.cuadres_pauta t
JOIN public.cuentas_publicitarias cu ON cu.id = t.cuenta_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = cu.program_id
WHERE al.pauta;--> statement-breakpoint
CREATE VIEW mcp_tablas.tasas_cambio WITH (security_barrier = true) AS
SELECT t."id", t."vigente_desde", t."vigente_hasta", t."pesos_por_dolar", t."fuente", t."leida_en"
FROM public.tasas_cambio t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.pauta;--> statement-breakpoint
CREATE VIEW mcp_tablas.miembros_programa WITH (security_barrier = true) AS
SELECT t."id", t."user_id", t."program_id", t."activo", t."calendly_email", t."calendly_event_type", t."setter_por_defecto", t."created_at"
FROM public.miembros_programa t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.administra;--> statement-breakpoint
CREATE VIEW mcp_tablas.users WITH (security_barrier = true) AS
SELECT t."id", t."email", t."nombre", t."rol", t."closer_id", t."opera_como_closer", t."solo_lectura", t."activo", t."created_at"
FROM public.users t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE (al.usuarios_global OR (al.usuarios_limitado AND t.rol::text <> ALL (ARRAY['developer'])
  AND EXISTS (SELECT m.program_id FROM public.miembros_programa m WHERE m.user_id = t.id AND m.activo
  UNION SELECT x.program_id FROM public.usuarios_programas_alcance x WHERE x.user_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM (SELECT m.program_id FROM public.miembros_programa m WHERE m.user_id = t.id AND m.activo
  UNION SELECT x.program_id FROM public.usuarios_programas_alcance x WHERE x.user_id = t.id) p WHERE NOT EXISTS (
    SELECT 1 FROM mcp_lectura.alcance a2 WHERE a2.txid = txid_current() AND a2.programa_id = p.program_id))));--> statement-breakpoint
CREATE VIEW mcp_tablas.miembros_programa_calendly_extra WITH (security_barrier = true) AS
SELECT t."id", t."membresia_id", t."program_id", t."email", t."created_at"
FROM public.miembros_programa_calendly_extra t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = t.program_id
WHERE al.administra;--> statement-breakpoint
CREATE VIEW mcp_tablas.usuarios_whatsapp WITH (security_barrier = true) AS
SELECT t."id", t."user_id", t."telefono", t."created_at"
FROM public.usuarios_whatsapp t
JOIN public.users u ON u.id = t.user_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE (al.usuarios_global OR (al.usuarios_limitado AND u.rol::text <> ALL (ARRAY['developer'])
  AND EXISTS (SELECT m.program_id FROM public.miembros_programa m WHERE m.user_id = u.id AND m.activo
  UNION SELECT x.program_id FROM public.usuarios_programas_alcance x WHERE x.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM (SELECT m.program_id FROM public.miembros_programa m WHERE m.user_id = u.id AND m.activo
  UNION SELECT x.program_id FROM public.usuarios_programas_alcance x WHERE x.user_id = u.id) p WHERE NOT EXISTS (
    SELECT 1 FROM mcp_lectura.alcance a2 WHERE a2.txid = txid_current() AND a2.programa_id = p.program_id))));--> statement-breakpoint
CREATE VIEW mcp_tablas.usuarios_programas_alcance WITH (security_barrier = true) AS
SELECT t."user_id", t."program_id", t."created_at"
FROM public.usuarios_programas_alcance t
JOIN public.users u ON u.id = t.user_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE (al.usuarios_global OR (al.usuarios_limitado AND u.rol::text <> ALL (ARRAY['developer'])
  AND EXISTS (SELECT m.program_id FROM public.miembros_programa m WHERE m.user_id = u.id AND m.activo
  UNION SELECT x.program_id FROM public.usuarios_programas_alcance x WHERE x.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM (SELECT m.program_id FROM public.miembros_programa m WHERE m.user_id = u.id AND m.activo
  UNION SELECT x.program_id FROM public.usuarios_programas_alcance x WHERE x.user_id = u.id) p WHERE NOT EXISTS (
    SELECT 1 FROM mcp_lectura.alcance a2 WHERE a2.txid = txid_current() AND a2.programa_id = p.program_id))));--> statement-breakpoint
CREATE VIEW mcp_tablas.piezas WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."creador_id", t."tipo_id", t."nombre", t."red", t."cta", t."fecha_publicacion", t."espacio_id", t."permanente", t."codigo", t."publicada_en", t."creada_por", t."anulado_en", t."anulado_por", t."motivo_anulacion", t."created_at", t."guion_id", t."crudo_url", t."crudo_video_id", t."crudo_video_nombre", t."crudo_desde_seg", t."crudo_hasta_seg", t."editor_id", t."enviada_en", t."enviada_por", t."editado_url", t."editada_en", t."editada_por", t."aprobada_en", t."aprobada_por", t."copy", t."orden_en_cola", t."nota_de_correccion"
FROM public.piezas t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(t.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (t.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.pieza_redes WITH (security_barrier = true) AS
SELECT t."id", t."pieza_id", t."red", t."publicada_url", t."created_at"
FROM public.pieza_redes t
LEFT JOIN public.piezas pi ON pi.id = t.pieza_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(pi.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (pi.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.creadores WITH (security_barrier = true) AS
SELECT t."id", t."nombre", t."slug", t."cuentas", t."program_id", t."encargado_id", t."activo", t."created_at"
FROM public.creadores t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(t.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (t.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.change_log WITH (security_barrier = true) AS
SELECT t."id", t."tabla", t."registro_id", t."etiqueta", t."campo", CASE WHEN t.campo IN ('ownerUserId', 'owner_user_id', 'acuerdoPago', 'acuerdo_pago', 'creadoPor', 'creado_por', 'anuladoPor', 'anulado_por', 'motivoAnulacion', 'motivo_anulacion') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_anterior" END) ELSE t."valor_anterior" END AS "valor_anterior", CASE WHEN t.campo IN ('ownerUserId', 'owner_user_id', 'acuerdoPago', 'acuerdo_pago', 'creadoPor', 'creado_por', 'anuladoPor', 'anulado_por', 'motivoAnulacion', 'motivo_anulacion') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_nuevo" END) ELSE t."valor_nuevo" END AS "valor_nuevo", t."detectado_en", t."origen", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."user_id" END AS "user_id", t."reversion_id", t."operacion_id"
FROM public.change_log t
JOIN public.deals d ON d.id = t.registro_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE t.tabla = 'deals' AND (al.deals_todos OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)))
UNION ALL
SELECT t."id", t."tabla", t."registro_id", t."etiqueta", t."campo", CASE WHEN t.campo IN ('setterUserId', 'setter_user_id', 'closerUserId', 'closer_user_id', 'linkCalendly', 'link_calendly', 'linkGrain', 'link_grain', 'calendlyHostEmail', 'calendly_host_email', 'notas', 'anuladoPor', 'anulado_por', 'motivoAnulacion', 'motivo_anulacion') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_anterior" END) WHEN t.campo IN ('raw') THEN (CASE WHEN ((al.ve_equipo AND al.deals_propios) OR d.owner_user_id = al.persona) THEN t."valor_anterior" END) ELSE t."valor_anterior" END AS "valor_anterior", CASE WHEN t.campo IN ('setterUserId', 'setter_user_id', 'closerUserId', 'closer_user_id', 'linkCalendly', 'link_calendly', 'linkGrain', 'link_grain', 'calendlyHostEmail', 'calendly_host_email', 'notas', 'anuladoPor', 'anulado_por', 'motivoAnulacion', 'motivo_anulacion') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_nuevo" END) WHEN t.campo IN ('raw') THEN (CASE WHEN ((al.ve_equipo AND al.deals_propios) OR d.owner_user_id = al.persona) THEN t."valor_nuevo" END) ELSE t."valor_nuevo" END AS "valor_nuevo", t."detectado_en", t."origen", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."user_id" END AS "user_id", t."reversion_id", t."operacion_id"
FROM public.change_log t
JOIN public.calls x ON x.id = t.registro_id
JOIN public.deals d ON d.id = x.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE t.tabla = 'calls' AND (al.deals_todos OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)))
UNION ALL
SELECT t."id", t."tabla", t."registro_id", t."etiqueta", t."campo", CASE WHEN t.campo IN ('comprobanteUrl', 'comprobante_url', 'comprobanteArchivoId', 'comprobante_archivo_id') THEN (CASE WHEN ((al.ve_equipo AND al.deals_propios) OR d.owner_user_id = al.persona) THEN t."valor_anterior" END) WHEN t.campo IN ('registradoPorUserId', 'registrado_por_user_id', 'closerId', 'closer_id', 'nota', 'anuladoPor', 'anulado_por', 'motivoAnulacion', 'motivo_anulacion') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_anterior" END) ELSE t."valor_anterior" END AS "valor_anterior", CASE WHEN t.campo IN ('comprobanteUrl', 'comprobante_url', 'comprobanteArchivoId', 'comprobante_archivo_id') THEN (CASE WHEN ((al.ve_equipo AND al.deals_propios) OR d.owner_user_id = al.persona) THEN t."valor_nuevo" END) WHEN t.campo IN ('registradoPorUserId', 'registrado_por_user_id', 'closerId', 'closer_id', 'nota', 'anuladoPor', 'anulado_por', 'motivoAnulacion', 'motivo_anulacion') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_nuevo" END) ELSE t."valor_nuevo" END AS "valor_nuevo", t."detectado_en", t."origen", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."user_id" END AS "user_id", t."reversion_id", t."operacion_id"
FROM public.change_log t
JOIN public.abonos x ON x.id = t.registro_id
JOIN public.deals d ON d.id = x.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE t.tabla = 'abonos' AND (al.deals_todos OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)))
UNION ALL
SELECT t."id", t."tabla", t."registro_id", t."etiqueta", t."campo", CASE WHEN t.campo IN ('motivo', 'registradoPorUserId', 'registrado_por_user_id', 'anuladoPor', 'anulado_por', 'motivoAnulacion', 'motivo_anulacion') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_anterior" END) WHEN t.campo IN ('comprobanteUrl', 'comprobante_url', 'comprobanteArchivoId', 'comprobante_archivo_id') THEN (CASE WHEN ((al.ve_equipo AND al.deals_propios) OR d.owner_user_id = al.persona) THEN t."valor_anterior" END) ELSE t."valor_anterior" END AS "valor_anterior", CASE WHEN t.campo IN ('motivo', 'registradoPorUserId', 'registrado_por_user_id', 'anuladoPor', 'anulado_por', 'motivoAnulacion', 'motivo_anulacion') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_nuevo" END) WHEN t.campo IN ('comprobanteUrl', 'comprobante_url', 'comprobanteArchivoId', 'comprobante_archivo_id') THEN (CASE WHEN ((al.ve_equipo AND al.deals_propios) OR d.owner_user_id = al.persona) THEN t."valor_nuevo" END) ELSE t."valor_nuevo" END AS "valor_nuevo", t."detectado_en", t."origen", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."user_id" END AS "user_id", t."reversion_id", t."operacion_id"
FROM public.change_log t
JOIN public.devoluciones x ON x.id = t.registro_id
JOIN public.deals d ON d.id = x.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE t.tabla = 'devoluciones' AND (al.deals_todos OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)))
UNION ALL
SELECT t."id", t."tabla", t."registro_id", t."etiqueta", t."campo", CASE WHEN t.campo IN ('userId', 'user_id', 'nota', 'anuladoPor', 'anulado_por', 'motivoAnulacion', 'motivo_anulacion') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_anterior" END) ELSE t."valor_anterior" END AS "valor_anterior", CASE WHEN t.campo IN ('userId', 'user_id', 'nota', 'anuladoPor', 'anulado_por', 'motivoAnulacion', 'motivo_anulacion') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_nuevo" END) ELSE t."valor_nuevo" END AS "valor_nuevo", t."detectado_en", t."origen", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."user_id" END AS "user_id", t."reversion_id", t."operacion_id"
FROM public.change_log t
JOIN public.deal_actividades x ON x.id = t.registro_id
JOIN public.deals d ON d.id = x.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE t.tabla = 'deal_actividades' AND (al.deals_todos OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)))
UNION ALL
SELECT t."id", t."tabla", t."registro_id", t."etiqueta", t."campo", CASE WHEN t.campo IN ('userId', 'user_id') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_anterior" END) ELSE t."valor_anterior" END AS "valor_anterior", CASE WHEN t.campo IN ('userId', 'user_id') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_nuevo" END) ELSE t."valor_nuevo" END AS "valor_nuevo", t."detectado_en", t."origen", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."user_id" END AS "user_id", t."reversion_id", t."operacion_id"
FROM public.change_log t
JOIN public.deal_etapa_historial x ON x.id = t.registro_id
JOIN public.deals d ON d.id = x.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE t.tabla = 'deal_etapa_historial' AND (al.deals_todos OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)))
UNION ALL
SELECT t."id", t."tabla", t."registro_id", t."etiqueta", t."campo", CASE WHEN t.campo IN ('asignadaPor', 'asignada_por', 'anuladaPor', 'anulada_por') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_anterior" END) ELSE t."valor_anterior" END AS "valor_anterior", CASE WHEN t.campo IN ('asignadaPor', 'asignada_por', 'anuladaPor', 'anulada_por') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_nuevo" END) ELSE t."valor_nuevo" END AS "valor_nuevo", t."detectado_en", t."origen", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."user_id" END AS "user_id", t."reversion_id", t."operacion_id"
FROM public.change_log t
JOIN public.deal_lineas x ON x.id = t.registro_id
JOIN public.deals d ON d.id = x.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE t.tabla = 'deal_lineas' AND (al.deals_todos OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)))
UNION ALL
SELECT t."id", t."tabla", t."registro_id", t."etiqueta", t."campo", t."valor_anterior", t."valor_nuevo", t."detectado_en", t."origen", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."user_id" END AS "user_id", t."reversion_id", t."operacion_id"
FROM public.change_log t
JOIN public.cuotas_pactadas x ON x.id = t.registro_id
JOIN public.deals d ON d.id = x.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE t.tabla = 'cuotas_pactadas' AND (al.deals_todos OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)))
UNION ALL
SELECT t."id", t."tabla", t."registro_id", t."etiqueta", t."campo", CASE WHEN t.campo IN ('motivo', 'userId', 'user_id') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_anterior" END) ELSE t."valor_anterior" END AS "valor_anterior", CASE WHEN t.campo IN ('motivo', 'userId', 'user_id') THEN (CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."valor_nuevo" END) ELSE t."valor_nuevo" END AS "valor_nuevo", t."detectado_en", t."origen", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."user_id" END AS "user_id", t."reversion_id", t."operacion_id"
FROM public.change_log t
JOIN public.reversiones x ON x.id = t.registro_id
JOIN public.deals d ON d.id = x.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE t.tabla = 'reversiones' AND (al.deals_todos OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)))
UNION ALL
SELECT t."id", t."tabla", t."registro_id", t."etiqueta", t."campo", t."valor_anterior", t."valor_nuevo", t."detectado_en", t."origen", CASE WHEN al.ve_equipo THEN t."user_id" END AS "user_id", t."reversion_id", t."operacion_id"
FROM public.change_log t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.acceso_total AND NOT EXISTS (SELECT 1 FROM public.deals d WHERE d.id = CASE t.tabla WHEN 'deals' THEN t.registro_id WHEN 'calls' THEN (SELECT x.deal_id FROM public.calls x WHERE x.id = t.registro_id) WHEN 'abonos' THEN (SELECT x.deal_id FROM public.abonos x WHERE x.id = t.registro_id) WHEN 'devoluciones' THEN (SELECT x.deal_id FROM public.devoluciones x WHERE x.id = t.registro_id) WHEN 'deal_actividades' THEN (SELECT x.deal_id FROM public.deal_actividades x WHERE x.id = t.registro_id) WHEN 'deal_etapa_historial' THEN (SELECT x.deal_id FROM public.deal_etapa_historial x WHERE x.id = t.registro_id) WHEN 'deal_lineas' THEN (SELECT x.deal_id FROM public.deal_lineas x WHERE x.id = t.registro_id) WHEN 'cuotas_pactadas' THEN (SELECT x.deal_id FROM public.cuotas_pactadas x WHERE x.id = t.registro_id) WHEN 'reversiones' THEN (SELECT x.deal_id FROM public.reversiones x WHERE x.id = t.registro_id) END);--> statement-breakpoint
CREATE VIEW mcp_tablas.reversiones WITH (security_barrier = true) AS
SELECT t."id", t."deal_id", t."evento_tipo", t."evento_id", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."motivo" END AS "motivo", CASE WHEN (al.ve_equipo OR d.owner_user_id = al.persona) THEN t."user_id" END AS "user_id", t."fecha"
FROM public.reversiones t
JOIN public.deals d ON d.id = t.deal_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = d.program_id
WHERE (al.deals_todos OR (al.deals_propios AND (d.owner_user_id = al.persona OR d.owner_user_id IS NULL)));--> statement-breakpoint
CREATE VIEW mcp_tablas.mcp_llamadas WITH (security_barrier = true) AS
SELECT t."id", t."token_id", t."user_id", t."user_id_vista", t."herramienta", t."program_id", t."resultado", t."codigo_error", t."duracion_ms", t."bytes_respuesta", t."consultas", t."cliente", t."creado_en"
FROM public.mcp_llamadas t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.acceso_total;--> statement-breakpoint
CREATE VIEW mcp_tablas.mcp_vistas_previas WITH (security_barrier = true) AS
SELECT t."id", t."token_id", t."user_id", t."program_id", t."accion", t."argumentos", t."huellas", t."vista_previa", t."creado_en", t."vence_en", t."confirmada_en", t."resultado"
FROM public.mcp_vistas_previas t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.acceso_total;--> statement-breakpoint
CREATE VIEW mcp_tablas.rarezas_migracion WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."huella", t."tipo", t."detalle", t."lead_id", t."deal_id", t."abono_id", t."call_id", t."created_at"
FROM public.rarezas_migracion t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.acceso_total;--> statement-breakpoint
CREATE VIEW mcp_tablas.entregas_webhook WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."source_id", t."sobre_id", t."lead_id", t."codigo_http", t."motivo", t."recibido_en"
FROM public.entregas_webhook t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(t.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE al.usuarios_global;--> statement-breakpoint
CREATE VIEW mcp_tablas.sobres_crudos WITH (security_barrier = true) AS
SELECT t."id", t."source_id", t."program_id", t."origen", CASE WHEN al.acceso_total THEN t."cuerpo" END AS "cuerpo", t."evento_id", t."prueba", t."error", t."recibido_en", t."reprocesado_en"
FROM public.sobres_crudos t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(t.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE al.usuarios_global;--> statement-breakpoint
CREATE VIEW mcp_tablas.avisos_pendientes_closer_envios WITH (security_barrier = true) AS
SELECT t."id", t."user_id", t."dia", t."ventana", t."telefono", t."enviado_en"
FROM public.avisos_pendientes_closer_envios t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.acceso_total;--> statement-breakpoint
CREATE VIEW mcp_tablas.traslado_cockpit WITH (security_barrier = true) AS
SELECT t."id", t."tabla", t."fila_id", t."ref_cockpit", t."created_at"
FROM public.traslado_cockpit t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.acceso_total;--> statement-breakpoint
CREATE VIEW mcp_tablas.avisos_estudiante_nuevo WITH (security_barrier = true) AS
SELECT t."id", t."program_id", t."deal_id", t."creado_en"
FROM public.avisos_estudiante_nuevo t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.acceso_total;--> statement-breakpoint
CREATE VIEW mcp_tablas.avisos_estudiante_nuevo_envios WITH (security_barrier = true) AS
SELECT t."id", t."aviso_id", t."telefono", t."enviado_en"
FROM public.avisos_estudiante_nuevo_envios t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.acceso_total;--> statement-breakpoint
CREATE VIEW mcp_tablas.candidatos WITH (security_barrier = true) AS
SELECT t."id", t."creador_id", t."tematica_id", t."external_id", t."titulo", t."guion", t."idioma", t."miniatura_url", t."referente", t."url_referente", t."vistas", t."me_gusta", t."seguidores", t."engagement", t."heat_score", t."prescore_metrico", t."relevancia_score", t."relevancia_razon", t."viral_por_tamano", t."calificacion", t."estado", t."calificado_en", t."notas_equipo", t."huella_guion", t."duracion_seg", t."cobertura_seg", t."origen", t."fuente_transcript", t."publicado_en", t."corrida_externa", t."created_at"
FROM public.candidatos t
LEFT JOIN public.creadores cr ON cr.id = t.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.calificaciones WITH (security_barrier = true) AS
SELECT t."id", t."creador_id", t."tematica_id", t."external_id", t."titulo", t."guion", t."resultado", t."calificacion", t."referente", t."url_referente", t."idioma", t."vistas", t."me_gusta", t."seguidores", t."engagement", t."heat_score", t."relevancia_score", t."relevancia_razon", t."viral_por_tamano", t."notas_equipo", t."calificada_en", t."created_at"
FROM public.calificaciones t
LEFT JOIN public.creadores cr ON cr.id = t.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.transcripciones WITH (security_barrier = true) AS
SELECT t."id", t."red", t."external_id", t."url", t."estado", t."guion", t."idioma", t."sin_traducir", t."error", t."origen", t."modo", t."cobertura_seg", t."duracion_seg", t."tanda_id", t."created_at", t."reclamada_en", t."intentos", t."trabajo_externo", t."procesada_en"
FROM public.transcripciones t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.contenido;--> statement-breakpoint
CREATE VIEW mcp_tablas.descartes WITH (security_barrier = true) AS
SELECT t."id", t."tematica_id", t."external_id", t."titulo", t."guion", t."referente", t."url_referente", t."relevancia_score", t."relevancia_razon", t."miniatura_url", t."veredicto", t."origen", t."created_at"
FROM public.descartes t
LEFT JOIN public.tematicas te ON te.id = t.tematica_id
LEFT JOIN public.creadores cr ON cr.id = te.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.tematicas WITH (security_barrier = true) AS
SELECT t."id", t."creador_id", t."nombre", t."descripcion", t."criterios_relevancia", t."criterios_aprendidos", t."advertencia_criterios", t."redes", t."meta_entrega", t."perfil_limpieza", t."activo", t."created_at", t."updated_at"
FROM public.tematicas t
LEFT JOIN public.creadores cr ON cr.id = t.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.videos_referentes WITH (security_barrier = true) AS
SELECT t."id", t."red", t."external_id", t."titulo", t."referente", t."miniatura_url", t."vistas", t."me_gusta", t."seguidores", t."duracion_seg", t."fuente", t."traido_en"
FROM public.videos_referentes t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.contenido;--> statement-breakpoint
CREATE VIEW mcp_tablas.referentes_sugeridos WITH (security_barrier = true) AS
SELECT t."id", t."handle", t."red", t."afinidad", t."razon", t."seguidores", t."bio", t."url", t."semillas", t."estado", t."created_at"
FROM public.referentes_sugeridos t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE (al.contenido AND al.sin_limite);--> statement-breakpoint
CREATE VIEW mcp_tablas.parrilla_espacios WITH (security_barrier = true) AS
SELECT t."id", t."creador_id", t."created_at"
FROM public.parrilla_espacios t
LEFT JOIN public.creadores cr ON cr.id = t.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.parrilla_normas WITH (security_barrier = true) AS
SELECT t."id", t."creador_id", t."desde", t."hasta", t."creada_por", t."created_at"
FROM public.parrilla_normas t
LEFT JOIN public.creadores cr ON cr.id = t.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.parrilla_norma_espacios WITH (security_barrier = true) AS
SELECT t."id", t."creador_id", t."norma_id", t."espacio_id", t."nombre", t."hora"
FROM public.parrilla_norma_espacios t
LEFT JOIN public.creadores cr ON cr.id = t.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.parrilla_norma_tipos WITH (security_barrier = true) AS
SELECT t."id", t."creador_id", t."norma_id", t."espacio_id", t."dia_semana", t."tipo_id"
FROM public.parrilla_norma_tipos t
LEFT JOIN public.creadores cr ON cr.id = t.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.parrilla_cambios_de_un_dia WITH (security_barrier = true) AS
SELECT t."id", t."creador_id", t."espacio_id", t."fecha", t."nombre", t."hora", t."tipo_id", t."creado_por", t."created_at"
FROM public.parrilla_cambios_de_un_dia t
LEFT JOIN public.creadores cr ON cr.id = t.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.parrilla_reglas WITH (security_barrier = true) AS
SELECT t."id", t."dias_para_el_crudo", t."dias_para_publicar", t."si_falta_tipo"
FROM public.parrilla_reglas t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.contenido;--> statement-breakpoint
CREATE VIEW mcp_tablas.grabaciones WITH (security_barrier = true) AS
SELECT t."id", t."creador_id", t."fecha", t."audiovisual_id", t."creada_por", t."anulado_en", t."anulado_por", t."motivo_anulacion", t."created_at"
FROM public.grabaciones t
LEFT JOIN public.creadores cr ON cr.id = t.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.crudos WITH (security_barrier = true) AS
SELECT t."id", t."grabacion_id", t."url", t."subido_por", t."created_at"
FROM public.crudos t
LEFT JOIN public.grabaciones gr ON gr.id = t.grabacion_id
LEFT JOIN public.creadores cr ON cr.id = gr.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.guiones WITH (security_barrier = true) AS
SELECT t."id", t."creador_id", t."titulo", t."texto", t."origen", t."video_red", t."video_external_id", t."video_url", t."grabacion_id", t."motivo_no_grabado", t."volver_a_proponer", t."clase", t."puesto", t."notas_del_crudo", t."creado_por", t."created_at"
FROM public.guiones t
LEFT JOIN public.creadores cr ON cr.id = t.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.capacidades_de_edicion WITH (security_barrier = true) AS
SELECT t."id", t."editor_id", t."creador_id", t."videos_por_dia", t."dias_que_edita", t."rige_desde", t."creada_por", t."created_at"
FROM public.capacidades_de_edicion t
LEFT JOIN public.creadores cr ON cr.id = t.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.guiones_limpios WITH (security_barrier = true) AS
SELECT t."id", t."red", t."external_id", t."creador_id", t."texto", t."modelo", t."criterios_hash", t."updated_at"
FROM public.guiones_limpios t
LEFT JOIN public.creadores cr ON cr.id = t.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.referentes WITH (security_barrier = true) AS
SELECT t."id", t."handle", t."red", t."notas", t."activo", t."created_at", t."updated_at"
FROM public.referentes t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE (al.contenido AND al.sin_limite);--> statement-breakpoint
CREATE VIEW mcp_tablas.colecciones WITH (security_barrier = true) AS
SELECT t."id", t."creador_id", t."nombre", t."activo", t."created_at", t."updated_at"
FROM public.colecciones t
LEFT JOIN public.creadores cr ON cr.id = t.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.colecciones_videos WITH (security_barrier = true) AS
SELECT t."coleccion_id", t."red", t."external_id", t."url", t."agregado_en"
FROM public.colecciones_videos t
LEFT JOIN public.colecciones col ON col.id = t.coleccion_id
LEFT JOIN public.creadores cr ON cr.id = col.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.videos_grabados WITH (security_barrier = true) AS
SELECT t."id", t."red", t."external_id", t."url", t."grabado_en"
FROM public.videos_grabados t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.contenido;--> statement-breakpoint
CREATE VIEW mcp_tablas.tandas WITH (security_barrier = true) AS
SELECT t."id", t."titulo", t."creada_por", t."created_at"
FROM public.tandas t
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = '00000000-0000-0000-0000-000000000000'::uuid
WHERE al.contenido;--> statement-breakpoint
CREATE VIEW mcp_tablas.referentes_sugeridos_tematicas WITH (security_barrier = true) AS
SELECT t."sugerido_id", t."tematica_id"
FROM public.referentes_sugeridos_tematicas t
LEFT JOIN public.tematicas te ON te.id = t.tematica_id
LEFT JOIN public.creadores cr ON cr.id = te.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
CREATE VIEW mcp_tablas.referentes_tematicas WITH (security_barrier = true) AS
SELECT t."referente_id", t."tematica_id"
FROM public.referentes_tematicas t
LEFT JOIN public.tematicas te ON te.id = t.tematica_id
LEFT JOIN public.creadores cr ON cr.id = te.creador_id
JOIN mcp_lectura.alcance al ON al.txid = txid_current() AND al.programa_id = coalesce(cr.program_id, '00000000-0000-0000-0000-000000000000'::uuid)
WHERE (al.contenido AND (cr.program_id IS NOT NULL OR al.sin_limite));--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA mcp_tablas TO mcp_lectura_login;
